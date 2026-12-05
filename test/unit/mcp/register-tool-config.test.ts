import { describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import {
  buildNewsToolRegisterConfig,
  buildSignalToolRegisterConfig,
} from "../../../worker/mcp/register-tool-config";
import { articleCountsTool } from "../../../worker/mcp/tools/search/stats-article-counts";
import { searchSignalsTool } from "../../../worker/mcp/tools/signals/search-signals";
import { TOOL_DEFINITIONS } from "../../../worker/mcp/tools/index";
import { SOCIAL_TOOL_DEFINITIONS } from "../../../worker/mcp/tools/social/index";
import { SIGNAL_TOOL_DEFINITIONS } from "../../../worker/mcp/tools/signals/index";

const noopToolResult = {
  content: [{ type: "text" as const, text: "ok" }],
};

async function listToolFromServer(server: McpServer, name: string) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" });

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  const { tools } = await client.listTools();
  const tool = tools.find((entry) => entry.name === name);
  expect(tool, `tools/list missing ${name}`).toBeDefined();
  await client.close();
  return tool!;
}

describe("buildNewsToolRegisterConfig", () => {
  test("copies title into annotations for MCP host directories", () => {
    const config = buildNewsToolRegisterConfig(
      articleCountsTool,
      articleCountsTool.description,
    );
    expect(config.title).toBe("Article volume");
    expect(config.annotations?.title).toBe("Article volume");
    expect(config.annotations?.readOnlyHint).toBe(true);
    expect(config.annotations?.openWorldHint).toBe(true);
  });
});

describe("buildSignalToolRegisterConfig", () => {
  test("uses annotations.title as top-level title", () => {
    const config = buildSignalToolRegisterConfig(searchSignalsTool);
    expect(config.title).toBe("Search monitors");
    expect(config.annotations?.title).toBe("Search monitors");
    expect(config.annotations?.readOnlyHint).toBe(true);
  });
});

describe("tools/list registration metadata", () => {
  test("every advertised tool preserves explicit safety hints through the MCP SDK", async () => {
    const server = new McpServer({ name: "perigon-test", version: "1.0.0" });
    for (const definition of Object.values(TOOL_DEFINITIONS)) {
      server.registerTool(
        definition.name,
        buildNewsToolRegisterConfig(definition, definition.description),
        async () => noopToolResult,
      );
    }
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-client", version: "1.0.0" });
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const { tools } = await client.listTools();
      expect(tools).toHaveLength(Object.keys(TOOL_DEFINITIONS).length);
      for (const tool of tools) {
        for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"] as const) {
          expect(typeof tool.annotations?.[hint], `${tool.name}.${hint}`).toBe("boolean");
        }
      }
      const createMonitor = tools.find((tool) => tool.name === "create_monitor");
      expect(createMonitor?.annotations?.readOnlyHint).toBe(false);
      expect(createMonitor?.annotations?.destructiveHint).toBe(true);
      expect(createMonitor?.annotations?.openWorldHint).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  });
  test("news tool list entry includes title, annotations.title, and hints", async () => {
    const server = new McpServer({ name: "perigon-test", version: "1.0.0" });
    const config = buildNewsToolRegisterConfig(
      articleCountsTool,
      articleCountsTool.description,
    );
    server.registerTool(
      articleCountsTool.name,
      config,
      async () => noopToolResult,
    );

    const tool = await listToolFromServer(server, articleCountsTool.name);
    expect(tool.title).toBe("Article volume");
    expect(tool.annotations?.title).toBe("Article volume");
    expect(tool.annotations?.readOnlyHint).toBe(true);
    expect(tool.annotations?.openWorldHint).toBe(true);
  });

  test("signal tool list entry includes title, annotations.title, and hints", async () => {
    const server = new McpServer({ name: "perigon-test", version: "1.0.0" });
    const config = buildSignalToolRegisterConfig(searchSignalsTool);
    server.registerTool(
      searchSignalsTool.name,
      config,
      async () => noopToolResult,
    );

    const tool = await listToolFromServer(server, searchSignalsTool.name);
    expect(tool.title).toBe("Search monitors");
    expect(tool.annotations?.title).toBe("Search monitors");
    expect(tool.annotations?.readOnlyHint).toBe(true);
    expect(tool.annotations?.destructiveHint).toBe(false);
  });

  test("enforces strict schemas across all news, social, and signal tools to reject unknown parameters", () => {
    const expectUnknownKeyRejection = (
      toolName: string,
      schema: ReturnType<typeof buildNewsToolRegisterConfig>["inputSchema"],
    ) => {
      const parsed = schema.safeParse({ __unexpectedParam__: "bad" });
      expect(parsed.success, `${toolName} should reject unknown keys`).toBe(false);
      if (parsed.success) return;
      const hasUnrecognizedKey = parsed.error.issues.some(
        (issue) =>
          issue.code === "unrecognized_keys" &&
          issue.keys.includes("__unexpectedParam__"),
      );
      expect(
        hasUnrecognizedKey,
        `${toolName} should report unrecognized_keys for __unexpectedParam__`,
      ).toBe(true);
    };

    for (const def of [
      ...Object.values(TOOL_DEFINITIONS),
      ...Object.values(SOCIAL_TOOL_DEFINITIONS),
    ]) {
      const config = buildNewsToolRegisterConfig(def, def.description);
      expectUnknownKeyRejection(def.name, config.inputSchema);
    }

    for (const def of Object.values(SIGNAL_TOOL_DEFINITIONS)) {
      const config = buildSignalToolRegisterConfig(def);
      expectUnknownKeyRejection(def.name, config.inputSchema);
    }
  });
});
