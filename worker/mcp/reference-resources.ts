/**
 * Long-form guidance moved out of `MCP_INSTRUCTIONS` and into on-demand MCP
 * resources. `MCP_INSTRUCTIONS` is a router — the behavior-changing
 * rules plus a tool map and pointers here; anything occasional lives in one
 * of these four resources instead, fetched by URI only when needed.
 *
 * `FIELDS_REFERENCE`, `CHAINING_REFERENCE`, and the HTTP error decision tree
 * come from the shared `@goperigon/agent-knowledge` single source of truth so
 * MCP and Insights chat never drift.
 *
 * `perigon://reference/entitlements` is generated per session from
 * `capabilities.ts` so it reflects the calling key's actual scopes.
 */
import {
  GENERATED_CHAINING_REFERENCE,
  GENERATED_ERROR_DECISION_TREE,
  GENERATED_FIELDS_REFERENCE,
} from "./generated-knowledge";
import type { CapabilityReport } from "./capabilities";

export const FIELDS_RESOURCE_URI = "perigon://reference/fields";
export const CHAINING_RESOURCE_URI = "perigon://reference/chaining";
export const CHANNELS_RESOURCE_URI = "perigon://reference/channels";
export const ENTITLEMENTS_RESOURCE_URI = "perigon://reference/entitlements";
export const CHARTS_RESOURCE_URI = "perigon://reference/charts";

export const FIELDS_REFERENCE = GENERATED_FIELDS_REFERENCE;

export const CHAINING_REFERENCE = GENERATED_CHAINING_REFERENCE;

export const CHANNELS_REFERENCE = `\
# Channel Selection & Podcast Intelligence Playbook

Match channels to the user's objective, audience, and monitor type instead of querying every channel or defaulting everything to News.

## Channel fit matrix
- **News & web** — Authoritative reporting, official announcements, filings, regulatory/legal facts, volume & sentiment baselines. Default for verified events and quantitative stats.
- **X** — Fastest real-time breaking signal, rumors, live reaction, and commentary from journalists, politicians, tech, finance, and sports. High velocity/noise; weak for nuanced depth.
- **LinkedIn** — B2B & enterprise signal: executive commentary, GTM/product launches, partnerships, hiring/layoff sentiment, and role-specific personas (\`authorTitle\`). ~30-day search window; treat company/employee posts as affiliated.
- **Reddit** — Candid practitioner, developer, and consumer feedback: product pain points, bugs/outages, competitor comparisons, and niche communities (\`r/...\`). High authenticity; slower than X for breaking news.
- **Instagram & TikTok** — Consumer/DTC/retail/beauty/food/travel/entertainment/culture: creator adoption, visual product reviews, viral trends. Matches captions, hashtags, spoken transcripts, and on-screen text; ~6+ hr index lag (trends/mentions, not breaking alerts).
- **Podcasts** — Long-form unscripted spoken commentary (30–120m interviews): executive/founder/investor theses, candid practitioner product comparisons, PR/earned-media audio attribution, and early industry/policy narratives before mainstream press. Production/transcription lag (not breaking alerts); unavailable on watchlist monitors.
- **YouTube** — Product reviews/teardowns, earnings/market explainers, creator deep-dives, and keynotes. Searches titles, descriptions, and tags (no spoken transcripts).

## Choosing channels for monitors (\`create_monitor\` / \`update_monitor\`)
1. **User-specified channels win:** If the user names which channels they want (e.g. "news and LinkedIn", "only on podcasts", "news only"), enable strictly those channels. Never auto-enable unrequested social/podcast/YouTube channels.
2. **When channels are unspecified (pick 1–2 highest-fit complements alongside News from the session's enabled sources):**
   - *Regulatory, legal, compliance, filings, M&A/financial-risk EVENTs* → **News only**.
   - *B2B, enterprise, SaaS, executive, GTM, hiring/layoff MENTIONS or TOPIC briefings* → **News + LinkedIn** (recommend Podcasts or X as follow-up).
   - *Consumer, DTC, retail, beauty, food, entertainment, creator MENTIONS or TOPIC briefings* → **News + X + Reddit** (or **Instagram/TikTok** when creator/visual/short-video trends are central).
   - *Developer, technical, product feedback, bugs/outages, competitor comparisons* → **News + Reddit** (+ **X** for real-time outages).
   - *Executive/founder/investor commentary, macro/policy discourse, or industry TOPIC briefings (no watchlist)* → **News + Podcasts** (or News + X for breaking narratives).
   - *General brand/person reputation or breaking public reaction* → **News + X** (+ **Reddit** for community depth).

## Podcast deep-dive & sizing
- **High-value use cases:** (1) Executive/founder/VC guest appearances & strategic theses; (2) niche B2B/vertical practitioner product comparisons (DevTools, fintech, healthcare, defense, SaaS, CPG); (3) PR/comms earned-media audio mentions; (4) early narrative detection for weekly/monthly TOPIC briefings.
- **Audience reach (\`minAudienceSize\` / \`maxAudienceSize\`):** Set a floor (e.g. 10,000–25,000) for mainstream PR/reach or to trim low-reach noise; **omit** on B2B/niche vertical topics where small practitioner shows carry the highest signal.
- **Transcript query craft:** Include speech-to-text phonetic variants (\`("OpenAI" OR "Open AI")\`) and pair entities with event terms via proximity (\`"Acme acquisition"~15\`) in long transcripts.
- **Constraints:** Not for minute-by-minute breaking alerts; does not run on monitors with a watchlist attached (explain this tradeoff if the user asks for both).
`;

export const CHARTS_REFERENCE = `\
# Signal Insights chart rules (CRITICAL)

Charts rendered via \`signal_insights_preview_chart\` are automatically parsed into interactive widgets in the chat UI. The parser only supports: line, scatter, bar, pie, box_and_whisker.

To ensure charts render interactively:
- Always use \`signal_insights_preview_chart\` (not \`signal_insights_execute_code\`) for any chart you want the user to see.
- Use ONLY simple matplotlib calls: plt.plot() (line), plt.scatter(), plt.bar()/plt.barh(), plt.pie(), plt.boxplot().
- Call plt.show() at the end of EACH chart. One chart per plt.show() call.
- Do NOT combine multiple chart types in one figure (no fill_between + plot, no twin axes).
- Do NOT use plt.subplots() with multiple axes — create separate \`signal_insights_preview_chart\` calls instead, each with its own plt.figure() and plt.show().
- Do NOT use plt.annotate(), plt.fill_between(), plt.axhline(), or other decorative overlays — they prevent interactive parsing.
- Use plt.title(), plt.xlabel(), plt.ylabel() — these are parsed correctly.
- ALWAYS pass a meaningful label= to every plot/bar/scatter call (e.g. plt.plot(x, y, label="Revenue")). Without label=, matplotlib auto-names series "Line 0", "Group 0", etc.
- Call plt.legend() only when there are 2 or more series. For a single series, omit plt.legend() — it adds noise without value.
- Before charting grouped counts or top-N rankings, drop rows with missing category values (e.g. df.dropna(subset=["investor"]) or df[df["investor"].notna()]). Never plot null/NaN/empty categories — they often dominate the chart and mislead users.
- Use seaborn's simple wrappers (sns.lineplot, sns.barplot, sns.scatterplot, sns.boxplot) — they produce parseable output.
- NEVER use plotly, bokeh, altair, or write charts to HTML files.
- NEVER call plt.savefig() for charts you want displayed inline.
- If a complex visualization is truly needed (annotations, dual axes, heatmaps, etc.), you can render it and it will display correctly as a PNG. But **always** prefer interactive simpler charts.
- **Always** render charts on a light background.
`;

const ERROR_DECISION_TREE = GENERATED_ERROR_DECISION_TREE;

/** Renders the per-session entitlements resource from an already-derived capability report. */
export function renderEntitlementsReference(report: CapabilityReport): string {
  const stripped =
    report.strippedArticleFields.length > 0
      ? report.strippedArticleFields.join(", ")
      : "none — this key sees all article fields";
  const blocked =
    report.blockedFilterParams.length > 0
      ? report.blockedFilterParams.join(", ")
      : "none";
  const pagination = Object.entries(report.paginationAllowed)
    .map(([family, allowed]) => `${family}: ${allowed ? "allowed" : "page > 0 will 403"}`)
    .join("; ");
  const historicalNote = report.dateWindowLimits.historicalFloor
    ? `clamped to on/after ${report.dateWindowLimits.historicalFloor.toISOString()} (no HISTORICAL_NEWS)`
    : "no clamp (HISTORICAL_NEWS present)";
  const realTimeNote = report.dateWindowLimits.realTimeCeiling
    ? `capped to before ${report.dateWindowLimits.realTimeCeiling.toISOString()} (no REAL_TIME_NEWS)`
    : "no clamp (REAL_TIME_NEWS present)";

  return `\
# This key's entitlements

This resource is generated for the current session's API key. Re-read it after a 403 or an unexpectedly null/empty field.

## Article response fields always null for this key
${stripped}

## Article filter params that will 403 for this key
${blocked}

## Pagination (page > 0)
${pagination}

## Silent date-window clamps (HTTP 200, not an error)
- \`from\` on article search: ${historicalNote}
- \`to\` on article search: ${realTimeNote}

## Journalist email
${report.hasJournalistEmail ? "Visible for this key." : "Not visible for this key (JOURNALISTS_EMAIL scope missing)."}

${ERROR_DECISION_TREE}
`;
}
