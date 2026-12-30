import { registerWidgets } from "./apps/register-widgets";
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Scopes, SocialSource, type ApiKeyRole } from "../types/types";
import {
  TOOL_DEFINITIONS,
  createMonitorToolForSources,
  updateMonitorToolForSources,
  type ToolDefinition,
  type ToolName,
} from "./tools";
import { Perigon } from "../lib/perigon";
import { buildMcpTelemetryHeaders } from "../lib/telemetry-headers";
import { SIGNAL_TOOL_NAMES } from "./tools/selection";
import { canUseWriteTools } from "./tools/write-tools";
import {
  resolveNewsToolsForSession,
  resolveSocialToolsForSession,
} from "./tool-registration";
import { SOCIAL_TOOL_DEFINITIONS } from "./tools/social";
import { InsightsApiClient } from "../lib/insights-api-client";
import { PokeyInsightsClient } from "../lib/pokey-insights-client";
import { SIGNAL_TOOL_DEFINITIONS } from "./tools/signals";
import * as instructions from "./instructions";
import { SignalToolDefinition } from "./tools/signals/types";
import { deriveCapabilities, entitlementNoteForTool } from "./capabilities";
import {
  FIELDS_RESOURCE_URI,
  CHAINING_RESOURCE_URI,
  CHANNELS_RESOURCE_URI,
  ENTITLEMENTS_RESOURCE_URI,
  CHARTS_RESOURCE_URI,
  FIELDS_REFERENCE,
  CHAINING_REFERENCE,
  CHANNELS_REFERENCE,
  CHARTS_REFERENCE,
  renderEntitlementsReference,
} from "./reference-resources";
import { registerResearchPrompts } from "./prompts";
import {
  buildNewsToolRegisterConfig,
  withStructuredFallback,
  buildSignalToolRegisterConfig,
  type ToolInputSchema,
} from "./register-tool-config";

export type Props = {
  apiKey: string;
  /** Resolved Perigon API base URL (may differ from env when prod host has dev vars). */
  perigonApiUrl: string;
  scopes: Scopes[];
  /** Social sources the organization can use; gates the social tools. */
  socialSources: SocialSource[];
  /** The credential's role; `READ` hides the write tools. Absent when the API doesn't report one. */
  role?: ApiKeyRole;
  requestedTools: string[] | null;
  /** When true, `?tools=all` — default scope tools plus opt-in catalogue tools. */
  explicitAllTools: boolean;
  organizationId: number;
};

const SERVER_INFO = { name: "Perigon", version: "1.0.0" };

export class PerigonMCP extends McpAgent<Env, unknown, Props> {
  // Type assertion needed: agents bundles its own @modelcontextprotocol/sdk copy
  server = new McpServer(SERVER_INFO, {
    instructions: instructions.MCP_INSTRUCTIONS,
  });

  // registerTool() throws if the same name is registered twice. Tracked
  // separately so one misconfigured entry skips a duplicate instead of
  // aborting init() and leaving the session with no tools at all.
  private readonly registeredToolNames = new Set<string>();

  async init() {
    const { scopes, socialSources, role, requestedTools, explicitAllTools } =
      this.props!;
    const canWrite = canUseWriteTools(role);

    const activeNewsTools = resolveNewsToolsForSession(
      scopes,
      requestedTools,
      explicitAllTools,
      canWrite,
    );
    // `socialSources` is absent on props persisted before it existed.
    const activeSocialTools = resolveSocialToolsForSession(
      socialSources ?? [],
      requestedTools,
    );
    const activeSignalTools = requestedTools
      ? SIGNAL_TOOL_NAMES.filter((n) => requestedTools.includes(n))
      : [...SIGNAL_TOOL_NAMES];

    // `onStart` runs `init()` before connecting `this.server`, so the server
    // can be rebuilt with instructions that list only this session's tools.
    this.server = new McpServer(SERVER_INFO, {
      instructions: instructions.buildInstructions(
        new Set<string>([
          ...activeNewsTools,
          ...activeSocialTools,
          ...activeSignalTools,
        ]),
        {
          allowedSocialSources: socialSources ?? [],
          scopes,
          filteredByToolSelection: Boolean(
            requestedTools && requestedTools.length > 0 && !explicitAllTools,
          ),
          readOnly: !canWrite,
        },
      ),
    });
    this.registeredToolNames.clear();

    // ── News tools (existing) ──────────────────────────────────────────────
    // Computed once per session from the already-known scopes (no extra
    // network call) and used to append session-specific entitlement notes
    // to tool descriptions below.
    const capabilityReport = deriveCapabilities(scopes);

    for (const toolName of activeNewsTools) {
      this.registerNewsTool(toolName, capabilityReport);
    }

    // ── Social tools (only for organizations with the social source) ──────
    for (const toolName of activeSocialTools) {
      const definition = SOCIAL_TOOL_DEFINITIONS[toolName];
      this.registerPerigonTool(definition, definition.description);
    }

    this.registerReferenceResources(capabilityReport);
    registerResearchPrompts(this.server);

    registerWidgets(this.server, this.registeredToolNames, activeSignalTools.length > 0);
    if (activeSignalTools.length === 0) return;

    const pokeyClient = new PokeyInsightsClient(
      this.env.POKEY_SIGNAL_INSIGHTS_BASE_URL,
      this.props!.apiKey,
    );

    for (const toolName of activeSignalTools) {
      const def: SignalToolDefinition<any> = SIGNAL_TOOL_DEFINITIONS[toolName];
      const insightsApi = new InsightsApiClient(
        this.props!.apiKey,
        undefined,
        this.props!.perigonApiUrl,
        () =>
          buildMcpTelemetryHeaders({
            toolName,
            clientInfo: this.server.server.getClientVersion(),
          }),
      );
      const config = buildSignalToolRegisterConfig(def);
      this.server.registerTool(
        def.name,
        config,
        withStructuredFallback(config, def.createHandler(insightsApi, pokeyClient)),
      );
    }
  }

  /**
   * Registers the four on-demand reference resources. `entitlements` is
   * rendered per session from the already-derived capability report so it
   * reflects this key's actual scopes; the other three are static content
   * moved out of `MCP_INSTRUCTIONS` to keep the always-on router small.
   */
  private registerReferenceResources(
    capabilityReport: ReturnType<typeof deriveCapabilities>,
  ): void {
    const registerText = (name: string, uri: string, text: string) => {
      this.server.registerResource(
        name,
        uri,
        { mimeType: "text/markdown" },
        () => ({
          contents: [{ uri, mimeType: "text/markdown", text }],
        }),
      );
    };

    registerText(
      "perigon-reference-fields",
      FIELDS_RESOURCE_URI,
      FIELDS_REFERENCE,
    );
    registerText(
      "perigon-reference-chaining",
      CHAINING_RESOURCE_URI,
      CHAINING_REFERENCE,
    );
    registerText(
      "perigon-reference-channels",
      CHANNELS_RESOURCE_URI,
      CHANNELS_REFERENCE,
    );
    registerText(
      "perigon-reference-charts",
      CHARTS_RESOURCE_URI,
      CHARTS_REFERENCE,
    );
    registerText(
      "perigon-reference-entitlements",
      ENTITLEMENTS_RESOURCE_URI,
      renderEntitlementsReference(capabilityReport),
    );
  }

  private registerNewsTool(
    toolName: ToolName,
    capabilityReport: ReturnType<typeof deriveCapabilities>,
  ): void {
    // `socialSources` is absent on props persisted before it existed.
    const socialSources = this.props!.socialSources ?? [];
    const definition =
      toolName === "create_monitor"
        ? createMonitorToolForSources(socialSources)
        : toolName === "update_monitor"
          ? updateMonitorToolForSources(socialSources)
          : TOOL_DEFINITIONS[toolName];
    const entitlementNote = entitlementNoteForTool(toolName, capabilityReport);
    const description = entitlementNote
      ? `${definition.description} ${entitlementNote}`
      : definition.description;
    this.registerPerigonTool(definition, description);
  }

  /** Registers a tool backed by the Perigon REST API client. */
  private registerPerigonTool<T extends ToolInputSchema>(
    definition: ToolDefinition<T>,
    description: string,
  ): void {
    const toolName = definition.name;
    if (this.registeredToolNames.has(toolName)) return;
    this.registeredToolNames.add(toolName);

    const perigon = new Perigon(
      this.props!.apiKey,
      this.props!.perigonApiUrl,
      () =>
        buildMcpTelemetryHeaders({
          toolName,
          clientInfo: this.server.server.getClientVersion(),
        }),
    );

    const config = buildNewsToolRegisterConfig(definition, description);
    this.server.registerTool(
      definition.name,
      config,
      withStructuredFallback(config, definition.createHandler(perigon)),
    );
  }
}
