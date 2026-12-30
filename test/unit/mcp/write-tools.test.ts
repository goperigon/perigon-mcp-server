import { describe, expect, test } from "bun:test";
import { ALL_TOOL_NAMES } from "../../../src/lib/mcp-tools";
import { buildSystemPrompt } from "../../../worker/lib/system-prompt";
import { createAISDKTools } from "../../../worker/mcp/ai-sdk-adapter";
import { buildInstructions } from "../../../worker/mcp/instructions";
import { CHANNELS_REFERENCE } from "../../../worker/mcp/reference-resources";
import { resolveAdvertisedNewsToolsForRequest } from "../../../worker/mcp/request-tool-surface";
import { resolveNewsToolsForSession } from "../../../worker/mcp/tool-registration";
import { TOOL_DEFINITIONS } from "../../../worker/mcp/tools";
import {
  SIGNAL_TOOL_NAMES,
  TOOL_PROFILES,
} from "../../../worker/mcp/tools/selection";
import {
  canUseWriteTools,
  WRITE_TOOL_NAMES,
} from "../../../worker/mcp/tools/write-tools";
import { Scopes, SocialSource } from "../../../worker/types/types";

const ALL_SCOPES = Object.values(Scopes);
const WRITE_TOOLS: string[] = [...WRITE_TOOL_NAMES].sort();
const ENDPOINT = "https://mcp.perigon.io/v1/mcp";

function missingFrom(all: string[], some: string[]): string[] {
  return all.filter((name) => !some.includes(name)).sort();
}

function expectNoWriteTools(text: string): void {
  for (const name of WRITE_TOOL_NAMES) expect(text).not.toContain(name);
}

describe("WRITE_TOOL_NAMES", () => {
  test("lists every Perigon API tool that is not annotated read-only", () => {
    const signalTools = new Set<string>(SIGNAL_TOOL_NAMES);
    const notReadOnly = Object.values(TOOL_DEFINITIONS)
      .filter((def) => !def.annotations.readOnlyHint)
      .map((def) => def.name)
      .filter((name) => !signalTools.has(name));
    expect(notReadOnly.sort()).toEqual(WRITE_TOOLS);
    expect(WRITE_TOOLS).toHaveLength(7);
  });

  test("each description says what access the tool needs", () => {
    for (const name of WRITE_TOOL_NAMES) {
      expect(TOOL_DEFINITIONS[name].description, name).toContain(
        "Needs an OAuth sign-in or an API key with write access.",
      );
    }
  });
});

describe("canUseWriteTools", () => {
  test("only READ is refused; a missing role keeps the write tools", () => {
    expect(canUseWriteTools("READ")).toBe(false);
    expect(canUseWriteTools("WRITE")).toBe(true);
    expect(canUseWriteTools(undefined)).toBe(true);
  });
});

describe("MCP tool list by role", () => {
  const fullList = resolveNewsToolsForSession(ALL_SCOPES, null, true);

  test("READ hides exactly the seven write tools", () => {
    const readOnly = resolveNewsToolsForSession(
      ALL_SCOPES,
      null,
      true,
      canUseWriteTools("READ"),
    );
    expect(missingFrom(fullList, readOnly)).toEqual(WRITE_TOOLS);
  });

  test.each(["WRITE", undefined] as const)("role %s shows them", (role) => {
    expect(
      resolveNewsToolsForSession(
        ALL_SCOPES,
        null,
        true,
        canUseWriteTools(role),
      ),
    ).toEqual(fullList);
  });

  test("a read-only session cannot request them by name or profile", () => {
    const advertised = (tools: string) =>
      resolveAdvertisedNewsToolsForRequest(
        `${ENDPOINT}?tools=${tools}`,
        ALL_SCOPES,
        false,
      );

    expect(advertised("create_monitor")).toEqual([]);
    expect(advertised("create_monitor,list_monitors")).toEqual([
      "list_monitors",
    ]);
    for (const profile of ["monitoring", "platform"]) {
      expectNoWriteTools(advertised(profile).join(" "));
      expect(advertised(profile).length).toBeGreaterThan(0);
    }
  });
});

describe("read-only guidance", () => {
  const readOnlyTools = resolveNewsToolsForSession(
    ALL_SCOPES,
    null,
    true,
    false,
  );

  test("server instructions leave out the write tools and say why", () => {
    const text = buildInstructions(
      new Set<string>([...readOnlyTools, "search_x_posts"]),
      { allowedSocialSources: [SocialSource.X], readOnly: true },
    );
    expectNoWriteTools(text);
    expect(text).not.toContain("create/update tools");
    expect(text).not.toContain("Create, configure");
    expect(text).toContain("this connection is read-only");
    expect(text).toContain("`list_monitors`");
  });

  test("no visible tool or channel guidance points at a write tool", () => {
    for (const name of readOnlyTools) {
      expectNoWriteTools(TOOL_DEFINITIONS[name].description);
    }
    expectNoWriteTools(CHANNELS_REFERENCE);
  });
});

describe("chat tools by role", () => {
  test("read-only chat leaves out exactly the write tools", () => {
    const all = Object.keys(createAISDKTools("key"));
    const readOnly = Object.keys(createAISDKTools("key", null, [], false));
    expect(missingFrom(all, readOnly)).toEqual(WRITE_TOOLS);
  });

  test("requesting only write tools does not fall back to every tool", () => {
    expect(createAISDKTools("key", ["create_monitor"], [], false)).toEqual({});
    expect(
      Object.keys(
        createAISDKTools("key", TOOL_PROFILES.platform, [], false),
      ).some((name) => WRITE_TOOLS.includes(name)),
    ).toBe(false);
  });

  test("the read-only system prompt does not mention them", () => {
    const prompt = buildSystemPrompt(new Date(), [], false);
    expectNoWriteTools(prompt);
    expect(prompt).toContain("This chat is read-only");
    expect(prompt).not.toContain("{{");
  });

  test("the playground's tool picker does not offer them", () => {
    expect(missingFrom(Object.keys(TOOL_DEFINITIONS), ALL_TOOL_NAMES)).toEqual(
      WRITE_TOOLS,
    );
  });
});
