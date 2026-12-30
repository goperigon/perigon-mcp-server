import { zodToJsonSchema } from "zod-to-json-schema";
import {
  type ApiKeyRole,
  type AuthIntrospectionResponse,
  HttpError,
  type SocialSource,
} from "../types/types";
import { Perigon } from "../lib/perigon";
import { handleError } from "../lib/handle-error";
import { getCachedIntrospection } from "../lib/introspection-cache";
import { DEFAULT_PERIGON_API_URL } from "../lib/mcp-env";
import { resolvePerigonApiKey } from "../lib/resolve-perigon-api-key";
import { TOOL_DEFINITIONS } from "../mcp/tools";
import {
  SOCIAL_TOOL_DEFINITIONS,
  SOCIAL_TOOL_NAMES,
  SOCIAL_TOOL_SOURCES,
  type SocialToolName,
} from "../mcp/tools/social";
import type { ToolDefinition } from "../mcp/tools/types";
import { canUseWriteTools, isWriteTool } from "../mcp/tools/write-tools";
import { convertMCPResult } from "../mcp/ai-sdk-adapter";
import {
  buildMcpTelemetryHeaders,
  PLAYGROUND_MCP_CLIENT,
} from "../lib/telemetry-headers";

interface ToolInvocationBody {
  tool: string;
  args: unknown;
}

/**
 * GET — list every available tool with its name, description, and JSON-schema
 * arguments. Social tools carry the `socialSource` they need; when the request
 * sends `X-Perigon-API-Key`, `socialSources` reports that key's sources (`null`
 * when unknown) so the playground can lock tools the key cannot use, and the
 * write tools are left out unless the key can use them.
 * POST — execute a tool by name with the given args.
 */
export async function handleTools(
  request: Request,
  _env: Env
): Promise<Response> {
  if (request.method === "GET") {
    return listTools(request);
  }

  if (request.method === "POST") {
    return executeTool(request);
  }

  return new Response("Method not allowed", { status: 405 });
}

async function listTools(request: Request): Promise<Response> {
  const { socialSources, canWrite } = await resolveListAccess(request);

  const newsTools = Object.entries(TOOL_DEFINITIONS)
    .filter(([name]) => canWrite || !isWriteTool(name))
    .map(([name, def]) => ({
      name,
      description: def.description,
      args: zodToJsonSchema(def.parameters),
    }));
  const socialTools = SOCIAL_TOOL_NAMES.map((name) => {
    const def = SOCIAL_TOOL_DEFINITIONS[name];
    return {
      name,
      description: def.description,
      args: zodToJsonSchema(def.parameters),
      socialSource: SOCIAL_TOOL_SOURCES[name],
    };
  });

  return Response.json({
    tools: [...newsTools, ...socialTools],
    socialSources,
  });
}

function introspect(apiKey: string): Promise<AuthIntrospectionResponse> {
  return getCachedIntrospection(
    new Perigon(apiKey, DEFAULT_PERIGON_API_URL, () =>
      buildMcpTelemetryHeaders({ clientInfo: PLAYGROUND_MCP_CLIENT }),
    ),
    apiKey,
    DEFAULT_PERIGON_API_URL,
  );
}

interface ToolListAccess {
  /** `null` without a key or when introspection fails. */
  socialSources: SocialSource[] | null;
  canWrite: boolean;
}

async function resolveListAccess(request: Request): Promise<ToolListAccess> {
  const apiKey = resolvePerigonApiKey(request);
  // Signed-out visitors browse the full catalogue.
  if (!apiKey) return { socialSources: null, canWrite: true };

  try {
    const { socialSources, role } = await introspect(apiKey);
    return {
      socialSources: socialSources ?? [],
      canWrite: canUseWriteTools(role),
    };
  } catch (error) {
    console.error("Error introspecting API key for tool list:", error);
    return { socialSources: null, canWrite: false };
  }
}

/**
 * The key's role, or `undefined` when unknown. Tool handlers turn upstream
 * errors into text, so a rejected key is thrown from here instead: the 401
 * tells the client to replace an expired access token.
 */
async function resolveRole(apiKey: string): Promise<ApiKeyRole | undefined> {
  try {
    return (await introspect(apiKey)).role;
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 401) throw error;
    console.error("Error introspecting API key for tool execution:", error);
    return undefined;
  }
}

function isSocialToolName(name: string): name is SocialToolName {
  return (SOCIAL_TOOL_NAMES as string[]).includes(name);
}

function findToolDefinition(toolName: string): ToolDefinition | undefined {
  if (isSocialToolName(toolName)) return SOCIAL_TOOL_DEFINITIONS[toolName];
  return TOOL_DEFINITIONS[toolName];
}

async function executeTool(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as ToolInvocationBody;
    const { tool: toolName, args } = body;

    if (!toolName || !args) {
      return new Response("Invalid request", { status: 400 });
    }

    const toolDef = findToolDefinition(toolName);
    if (!toolDef) {
      return new Response("Tool not found", { status: 404 });
    }

    const perigonApiKey = resolvePerigonApiKey(request);
    if (!perigonApiKey) {
      return handleError(
        "Authentication required. Sign in with Perigon, or send an API key.",
        401,
        "Authentication required"
      );
    }

    let validatedArgs: unknown;
    try {
      validatedArgs = toolDef.parameters.parse(args);
    } catch (error) {
      console.error("Validation error for tool", toolName, ":", error);
      return handleError(
        "Invalid Arguments",
        400,
        error instanceof Error ? error.message : String(error)
      );
    }

    const role = await resolveRole(perigonApiKey);
    if (isWriteTool(toolName) && !canUseWriteTools(role)) {
      return handleError(
        "This tool changes data, and your access here is read-only. Use an MCP client with an OAuth sign-in or an API key with write access.",
        403,
        "Write access required"
      );
    }

    const result = await toolDef.createHandler(
      new Perigon(perigonApiKey, DEFAULT_PERIGON_API_URL, () =>
        buildMcpTelemetryHeaders({
          toolName,
          clientInfo: PLAYGROUND_MCP_CLIENT,
        }),
      ),
    )(validatedArgs as never);

    return Response.json({ result: convertMCPResult(result) });
  } catch (error) {
    if (error instanceof HttpError) {
      return handleError(error.responseBody, error.statusCode, error.message);
    }
    console.error("Error executing tool:", error);
    return handleError(
      "Failed to execute tool",
      500,
      error instanceof Error ? error.message : String(error)
    );
  }
}
