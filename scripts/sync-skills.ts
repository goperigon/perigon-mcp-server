#!/usr/bin/env bun
/**
 * Generates `worker/mcp/generated-knowledge.ts` and all 8 MCP skill documents
 * from a local checkout of `perigon-agent-knowledge` so `worker/mcp/`,
 * `skills/`, `marketplace/perigon/skills/`, `raycast/skills/`, and
 * `antigravity/perigon/skills/` stay in sync
 * without requiring private-repo SSH access during Docker, Cloudflare Workers,
 * or fork-PR builds.
 *
 * Usage:
 *   bun run scripts/sync-skills.ts          # write files (requires local perigon-agent-knowledge)
 *   bun run scripts/sync-skills.ts --check  # verify files match source (or parity across copies in CI)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dir, "..");
const checkOnly = process.argv.includes("--check");
const requireSource = process.argv.includes("--require-source");
const GENERATED_KNOWLEDGE_REL_PATH = "worker/mcp/generated-knowledge.ts";

export const GENERATED_SKILL_TARGETS: ReadonlyArray<{
  relPath: string;
  kind: "news-research" | "monitor-insights";
}> = [
  { relPath: "skills/news-research/SKILL.md", kind: "news-research" },
  {
    relPath: "marketplace/perigon/skills/perigon-news-research/SKILL.md",
    kind: "news-research",
  },
  {
    relPath: "raycast/skills/perigon-news-research/SKILL.md",
    kind: "news-research",
  },
  {
    relPath: "antigravity/perigon/skills/perigon-news-research/SKILL.md",
    kind: "news-research",
  },
  { relPath: "skills/monitor-insights/SKILL.md", kind: "monitor-insights" },
  {
    relPath: "marketplace/perigon/skills/perigon-monitor-insights/SKILL.md",
    kind: "monitor-insights",
  },
  {
    relPath: "raycast/skills/perigon-monitor-insights/SKILL.md",
    kind: "monitor-insights",
  },
  {
    relPath: "antigravity/perigon/skills/perigon-monitor-insights/SKILL.md",
    kind: "monitor-insights",
  },
];

interface AgentKnowledgeModule {
  renderApiErrorDecisionTree: (surfaceId: "mcp") => string;
  renderMcpChainingReference: () => string;
  renderMcpSkillDocument: (kind: "news-research" | "monitor-insights") => string;
  renderRouterCues: (
    surfaceId: "mcp",
    options?: { chainingResourceUri?: string },
  ) => { playbookCue: string; filterTransparencyCue: string };
  renderSemantics: (surfaceId: "mcp") => string;
}

function renderGeneratedKnowledgeModule(mod: AgentKnowledgeModule): string {
  const fieldsReference = mod.renderSemantics("mcp");
  const chainingReference = mod.renderMcpChainingReference();
  const errorDecisionTree = mod.renderApiErrorDecisionTree("mcp");
  const routerCues = mod.renderRouterCues("mcp", {
    chainingResourceUri: "perigon://reference/chaining",
  });

  return `// Generated from @goperigon/agent-knowledge. Do not edit by hand; run \`bun run sync:skills\`.

export const GENERATED_FIELDS_REFERENCE = ${JSON.stringify(fieldsReference)};

export const GENERATED_CHAINING_REFERENCE = ${JSON.stringify(chainingReference)};

export const GENERATED_ERROR_DECISION_TREE = ${JSON.stringify(errorDecisionTree)};

export const GENERATED_ROUTER_CUES = {
  playbookCue: ${JSON.stringify(routerCues.playbookCue)},
  filterTransparencyCue: ${JSON.stringify(routerCues.filterTransparencyCue)},
} as const;
`;
}

function checkCopyParityOnly(): void {
  const generatedKnowledgePath = join(ROOT, GENERATED_KNOWLEDGE_REL_PATH);
  if (!existsSync(generatedKnowledgePath)) {
    console.error(`MISSING: ${GENERATED_KNOWLEDGE_REL_PATH}`);
    process.exit(1);
  }

  let drifted = 0;
  for (const kind of ["news-research", "monitor-insights"] as const) {
    const group = GENERATED_SKILL_TARGETS.filter((t) => t.kind === kind);
    const [canonical, ...copies] = group;
    const expected = readFileSync(join(ROOT, canonical.relPath), "utf8");
    for (const copy of copies) {
      const actual = readFileSync(join(ROOT, copy.relPath), "utf8");
      if (actual !== expected) {
        console.error(
          `DRIFT: ${copy.relPath} does not match ${canonical.relPath}`,
        );
        drifted += 1;
      }
    }
  }

  if (drifted > 0) {
    console.error(
      `${drifted} skill copy(ies) out of sync. Run \`bun run sync:skills\` to regenerate.`,
    );
    process.exit(1);
  }

  console.log(
    `All ${GENERATED_SKILL_TARGETS.length} skill copies are in sync (checked without local perigon-agent-knowledge checkout).`,
  );
}

const knowledgeEntry = resolve(
  ROOT,
  process.env.AGENT_KNOWLEDGE_PATH ?? "../perigon-agent-knowledge/src/index.ts",
);

if (!existsSync(knowledgeEntry)) {
  if (checkOnly && !requireSource) {
    checkCopyParityOnly();
    process.exit(0);
  }
  console.error(
    `Cannot find perigon-agent-knowledge at ${knowledgeEntry}. Set AGENT_KNOWLEDGE_PATH or clone goperigon/perigon-agent-knowledge alongside this repo.`,
  );
  process.exit(1);
}

const knowledge = (await import(
  pathToFileURL(knowledgeEntry).href
)) as AgentKnowledgeModule;

const outputs: Array<{ relPath: string; expected: string }> = [
  {
    relPath: GENERATED_KNOWLEDGE_REL_PATH,
    expected: renderGeneratedKnowledgeModule(knowledge),
  },
  ...GENERATED_SKILL_TARGETS.map((target) => ({
    relPath: target.relPath,
    expected: knowledge.renderMcpSkillDocument(target.kind),
  })),
];

let drifted = 0;

for (const { relPath, expected } of outputs) {
  const fullPath = join(ROOT, relPath);
  const current = existsSync(fullPath) ? readFileSync(fullPath, "utf8") : "";

  if (current === expected) continue;

  if (checkOnly) {
    console.error(
      `DRIFT: ${relPath} is out of sync with @goperigon/agent-knowledge`,
    );
    drifted += 1;
  } else {
    writeFileSync(fullPath, expected, "utf8");
    console.log(`Updated ${relPath}`);
  }
}

if (checkOnly && drifted > 0) {
  console.error(
    `${drifted} file(s) out of sync. Run \`bun run sync:skills\` to regenerate.`,
  );
  process.exit(1);
}

if (checkOnly) {
  console.log(
    `All ${outputs.length} generated knowledge and skill files are in sync.`,
  );
}
