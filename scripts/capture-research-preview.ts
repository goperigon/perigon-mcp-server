/** Capture public research fields, with private monitor data only on explicit opt-in. */
import { mkdir } from "node:fs/promises";
import { Perigon } from "../worker/lib/perigon";
import { emptyMcpTelemetryHeaders } from "../worker/lib/telemetry-headers";
import {
  listMonitors,
  listMonitorsArgs,
} from "../worker/mcp/tools/monitors/list-monitors";
const envText = await Bun.file(new URL("../.dev.vars", import.meta.url))
  .text()
  .catch(() => "");
const localKey = envText
  .match(/^PERIGON_API_KEY\s*=\s*(.+)$/m)?.[1]
  ?.trim()
  .replace(/^(["'])(.*)\1$/, "$2");
const key = process.env.PERIGON_API_KEY || localKey;
if (!key)
  throw new Error(
    "Set PERIGON_API_KEY in .dev.vars before capturing real data.",
  );
type RecordValue = Record<string, unknown>;
const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
const record = (value: unknown): RecordValue =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : {};
const names = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map((item) => text(record(item).name))
        .filter((name): name is string => !!name)
    : [];
const https = (value: unknown) => {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
};
async function get(path: string, params: Record<string, string> = {}) {
  const url = new URL("https://api.perigon.io/v1/" + path);
  for (const [name, value] of Object.entries(params))
    url.searchParams.set(name, value);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return record(await response.json());
}
async function articleCounts(params: Record<string, string>) {
  const { results } = await get("stats/intervalArticleCounts", params);
  if (!Array.isArray(results)) throw new Error("Missing article-count buckets.");
  return results.map((item) => {
    const bucket = record(item);
    if (
      typeof bucket.numResults !== "number" ||
      !Number.isSafeInteger(bucket.numResults) ||
      bucket.numResults < 0
    )
      throw new Error("Invalid article count.");
    return { date: text(bucket.date), count: bucket.numResults };
  });
}
await get("auth/introspect");
console.log("Perigon access checked.");
const capturedAt = new Date().toISOString();
const from = new Date(Date.now() - 7 * 86400000).toISOString();
const views: Record<string, unknown> = {};
for (const [view, path, params] of [
  [
    "timeline",
    "articles/all",
    {
      q: "technology",
      from,
      to: capturedAt,
      language: "en",
      size: "12",
      sortBy: "date",
    },
  ],
  ["journalists", "journalists/all", { size: "8" }],
  [
    "stories",
    "stories/all",
    { q: "technology", from, to: capturedAt, size: "8" },
  ],
] as const) {
  try {
    const response = await get(path, params);
    const results = response.results ?? response.articles;
    if (!Array.isArray(results) || !results.length)
      throw new Error("No results or unexpected response shape");
    const rows = results.map(record).map((item) =>
      view === "journalists"
        ? {
            label:
              text(item.fullName) || text(item.name) || "Unnamed journalist",
            group: names(item.topSources).slice(0, 2).join(" · "),
            detail: text(item.headline),
            imageUrl: https(item.imageUrl),
            url: https(item.linkedinUrl),
          }
        : view === "stories"
          ? {
              label: text(item.name) || "Untitled story",
              detail: text(item.shortSummary) || text(item.summary),
              group: names(item.topCategories).slice(0, 2).join(" · "),
              date: text(item.updatedAt) || text(item.createdAt),
              value:
                typeof item.totalCount === "number"
                  ? item.totalCount
                  : undefined,
              imageUrl: https(item.imageUrl),
            }
          : {
              label: text(item.title) || "Untitled article",
              group:
                text(record(item.source).name) ||
                text(record(item.source).domain),
              date: text(item.pubDate),
              detail: text(item.description),
              url: https(item.url),
              imageUrl: https(item.imageUrl),
            },
    );
    views[view] = {
      view,
      title:
        view === "journalists"
          ? "Journalist profiles"
          : view === "stories"
            ? "Technology story clusters"
            : "Recent technology coverage",
      metric: "articles",
      context: `Real Perigon snapshot captured ${capturedAt}. Endpoint: ${path}. Filters: ${JSON.stringify(params)}. ${rows.length} returned results; paginated sample, not total coverage. Journalist profiles are not a ranked or topic-matched shortlist.`,
      rows,
    };
    console.log(
      `${view}: ${rows.length} rows, ${rows.filter((row) => row.imageUrl).length} image URLs`,
    );
  } catch (error) {
    console.log(
      `${view}: ${error instanceof Error ? error.message : "request failed"}`,
    );
  }
}
const statsFilters = {
  q: "technology",
  language: "en",
  showReprints: "false",
  from,
  to: capturedAt,
};
const statsScope = `English-language articles matching “technology” from ${from} to ${capturedAt}, excluding syndicated reprints.`;
const countries = [
  ["us", "United States"],
  ["gb", "United Kingdom"],
  ["de", "Germany"],
  ["in", "India"],
  ["jp", "Japan"],
] as const;
const daily = { ...statsFilters, splitBy: "day" };
const half = "0.5";
const majority = "0.500001";
const [publisherStats, totals, positive, neutral, negative, countryRows] =
  await Promise.all([
    get("stats/topEntities", { ...statsFilters, entity: "sources", size: "8" }),
    articleCounts(daily),
    articleCounts({
      ...daily,
      positiveSentimentFrom: majority,
      neutralSentimentTo: half,
      negativeSentimentTo: half,
    }),
    articleCounts({
      ...daily,
      neutralSentimentFrom: majority,
      positiveSentimentTo: half,
      negativeSentimentTo: half,
    }),
    articleCounts({
      ...daily,
      negativeSentimentFrom: majority,
      positiveSentimentTo: half,
      neutralSentimentTo: half,
    }),
    Promise.all(
      countries.map(async ([country, label]) => {
        const [bucket] = await articleCounts({
          ...statsFilters,
          country,
          splitBy: "none",
        });
        if (!bucket) throw new Error(`Missing article total for ${country}.`);
        return { label, value: bucket.count };
      }),
    ),
  ]);
if (!Array.isArray(publisherStats.sources))
  throw new Error("Missing publisher counts.");
const publisherRows = publisherStats.sources.slice(0, 8).map((item) => {
  const { key: label, count: value } = record(item);
  if (
    typeof label !== "string" ||
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  )
    throw new Error("Invalid publisher count.");
  return { label, value };
});

const byDate = (buckets: typeof totals) =>
  new Map(buckets.map(({ date, count }) => [date, count]));
const positiveCounts = byDate(positive);
const neutralCounts = byDate(neutral);
const negativeCounts = byDate(negative);
const trendRows = totals.map(({ date, count }) => {
  if (!date) throw new Error("Missing UTC date for sentiment counts.");
  const positive = positiveCounts.get(date) ?? 0;
  const neutral = neutralCounts.get(date) ?? 0;
  const negative = negativeCounts.get(date) ?? 0;
  const unclassified = count - positive - neutral - negative;
  if (unclassified < 0)
    throw new Error(`Sentiment counts exceed total for ${date}.`);
  return {
    label: "Daily coverage",
    group: "Technology coverage",
    date,
    value: count,
    sentimentCounts: { positive, neutral, negative, unclassified },
  };
});
views.share_of_voice = {
  view: "share_of_voice",
  title: "Technology coverage by publisher",
  metric: "Articles",
  context: `${statsScope} Counts from Perigon top sources. The denominator is the sum for the displayed publishers only, not all media.`,
  rows: publisherRows,
};
views.trends = {
  view: "trends",
  title: "Daily sentiment in technology coverage",
  metric: "Articles",
  context: `${statsScope} Perigon article counts by UTC day; edge days may be partial. A category counts articles scoring at least ${majority} for that category and at most ${half} for each other category. The remaining articles are unclassified; averages were not converted into counts.`,
  rows: trendRows,
};
views.geography = {
  view: "geography",
  title: "Technology coverage by event country",
  metric: "Articles",
  context: `${statsScope} Perigon article totals for five selected event-location countries, not publisher locations or a global ranking. An article can match multiple countries.`,
  rows: countryRows,
};
if (Object.keys(views).length !== 6 || !publisherRows.length || !trendRows.length)
  throw new Error("Incomplete dataset; no snapshot written.");
console.log(`share_of_voice: ${publisherRows.length} rows`);
console.log(`trends: ${trendRows.length} rows`);
console.log(`geography: ${countryRows.length} rows`);
const includeMonitors = process.argv.includes("--include-monitors");
if (includeMonitors) {
  const perigon = new Perigon(key, undefined, emptyMcpTelemetryHeaders);
  const result = await listMonitors(perigon)(
    listMonitorsArgs.parse({ status: ["ACTIVE"], sortBy: "updatedAt", size: 25 }),
  );
  if (!result.structuredContent)
    throw new Error("Could not capture active monitors; no snapshot written.");
  views.monitors = result.structuredContent;
  console.log("Active monitor view captured.");
}
const file = includeMonitors ? "research-preview-private.json" : "research-preview.json";
const output = new URL(`../.local/${file}`, import.meta.url);
await mkdir(new URL("../.local/", import.meta.url), { recursive: true });
await Bun.write(output, JSON.stringify({ capturedAt, views }, null, 2));
console.log(
  `Saved .local/${file}. Import it in the local preview.`,
);
