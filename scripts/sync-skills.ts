#!/usr/bin/env bun
/**
 * Generates all 6 MCP skill documents from `@goperigon/agent-knowledge` so
 * `skills/`, `marketplace/perigon/skills/`, and `raycast/skills/` never drift.
 *
 * Usage:
 *   bun run scripts/sync-skills.ts          # write files
 *   bun run scripts/sync-skills.ts --check  # exit 1 if any file is out of date
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderMcpSkillDocument } from "@goperigon/agent-knowledge";

const ROOT = join(import.meta.dir, "..");
const checkOnly = process.argv.includes("--check");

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
  { relPath: "skills/monitor-insights/SKILL.md", kind: "monitor-insights" },
  {
    relPath: "marketplace/perigon/skills/perigon-monitor-insights/SKILL.md",
    kind: "monitor-insights",
  },
  {
    relPath: "raycast/skills/perigon-monitor-insights/SKILL.md",
    kind: "monitor-insights",
  },
];

let drifted = 0;

for (const target of GENERATED_SKILL_TARGETS) {
  const fullPath = join(ROOT, target.relPath);
  const expected = renderMcpSkillDocument(target.kind);
  const current = readFileSync(fullPath, "utf8");

  if (current === expected) continue;

  if (checkOnly) {
    console.error(`DRIFT: ${target.relPath} is out of sync with @goperigon/agent-knowledge`);
    drifted += 1;
  } else {
    writeFileSync(fullPath, expected, "utf8");
    console.log(`Updated ${target.relPath}`);
  }
}

if (checkOnly && drifted > 0) {
  console.error(
    `${drifted} skill file(s) out of sync. Run \`bun run sync:skills\` to regenerate.`,
  );
  process.exit(1);
}

if (checkOnly) {
  console.log(`All ${GENERATED_SKILL_TARGETS.length} skill files are in sync.`);
}
