import { z } from "zod";
import type { ToolDefinition } from "../types";

export const RESEARCH_RESOURCE_URI = "ui://perigon/research/v1.html";
const row = z.object({
  label: z.string().min(1).max(300),
  imageUrl: z
    .string()
    .url()
    .max(2048)
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    }, "Image must be an HTTPS URL without credentials")
    .optional()
    .describe(
      "Story/article thumbnail or journalist profile imageUrl returned by Perigon. Do not guess image URLs; omit when unavailable.",
    ),
  group: z.string().max(200).optional(),
  date: z.string().datetime({ offset: true }).optional(),
  value: z.number().finite().nonnegative().optional(),
  sentimentCounts: z
    .object({
      positive: z.number().int().nonnegative(),
      neutral: z.number().int().nonnegative(),
      negative: z.number().int().nonnegative(),
      unclassified: z.number().int().nonnegative(),
    })
    .optional()
    .describe(
      "Observed article counts for this date bucket. All four counts required when provided; never derive them from average sentiment. Unclassified is separate from neutral. Share uses positive + neutral + negative as denominator; disclose coverage and classification method in context.",
    ),
  sentiment: z.number().min(-1).max(1).optional(),
  detail: z.string().max(2000).optional(),
  url: z
    .string()
    .url()
    .refine(
      (s) => /^https?:\/\//i.test(s),
      "Only HTTP(S) source links are allowed",
    )
    .optional(),
});
export const researchViewArgs = z.object({
  title: z.string().min(1).max(200),
  view: z.enum([
    "timeline",
    "journalists",
    "share_of_voice",
    "trends",
    "stories",
    "geography",
  ]),
  context: z
    .string()
    .min(1)
    .max(2000)
    .describe(
      "Required provenance: source tools, query, date range, geography, metric/units and sampling or completeness limits. For share of voice state denominator, overlap and exclusions; never present paginated samples as total coverage.",
    ),
  metric: z
    .string()
    .min(1)
    .max(80)
    .describe(
      "Label and units for value, e.g. Article count. Sentiment, if present, must use the documented -1 to 1 scale; do not invent or silently normalize scores.",
    ),
  rows: z
    .array(row)
    .max(200)
    .describe(
      "Up to 200 rows grounded in tool results. label required; group for publisher/brand/region, date as ISO timestamp, value as nonnegative count/measure, optional sentiment/detail/source URL. Supply dates for timeline/trends; values for share_of_voice/geography; use detail for journalist profiles or story summaries. No guessed data or email addresses.",
    ),
});
export function renderResearch(args: z.infer<typeof researchViewArgs>) {
  const data = researchViewArgs.parse(args);
  if (
    ["timeline", "trends"].includes(data.view) &&
    data.rows.some((r) => !r.date)
  ) {
    throw new Error("Timeline and trend rows require dates.");
  }
  if (
    ["share_of_voice", "geography"].includes(data.view) &&
    data.rows.some((r) => r.value === undefined)
  ) {
    throw new Error("Share-of-voice and geography rows require values.");
  }
  return {
    structuredContent: data,
    content: [
      {
        type: "text" as const,
        text: `${data.title}\n${data.context}\nMetric: ${data.metric}\n${data.rows.length ? data.rows.map((r) => [r.label, r.group, r.date, r.value === undefined ? undefined : `${data.metric}: ${r.value}`, r.sentiment === undefined ? undefined : `Sentiment: ${r.sentiment}`, r.sentimentCounts ? `Sentiment counts: ${JSON.stringify(r.sentimentCounts)}` : undefined, r.detail, r.url].filter((v) => v !== undefined).join(" | ")).join("\n") : "No results to display."}`,
      },
    ],
  };
}
export const renderResearchTool = {
  name: "render_research_view",
  title: "Explore research",
  description:
    "Render an interactive Perigon research view from data already retrieved: coverage timeline, searchable journalist cards with optional profile photos, share-of-voice bars, coverage/sentiment trends, story cards or geographic map and ranked locations. Fetch evidence first; this tool does not retrieve or verify data. Required: title, view, context (provenance and limits), metric and rows. Keep counts comparable; include the share denominator and overlap caveats. Text fallback is returned for hosts without UI.",
  parameters: researchViewArgs,
  outputSchema: researchViewArgs,
  _meta: { ui: { resourceUri: RESEARCH_RESOURCE_URI } },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
    idempotentHint: true,
  },
  createHandler: () => async (args: z.infer<typeof researchViewArgs>) =>
    renderResearch(args),
} satisfies ToolDefinition<typeof researchViewArgs>;
