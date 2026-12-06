import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  Perigon,
  TopEntitiesDto,
  TopEntityItem,
  TopEntityType,
} from "../../../lib/perigon";
import { ToolCallback, ToolDefinition } from "../types";
import { statsFilterArgs, statsFilters } from "../schemas/stats";
import { toolResult, noResults } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import {
  formatCompactNumber,
  googleFaviconUrl,
  resultsViewContent,
  sanitizeImageUrl,
  type ResultsImageShape,
  type ResultsViewItem,
} from "../utils/results-view";

const ENTITY_TYPES = [
  "topics",
  "people",
  "companies",
  "cities",
  "journalists",
  "sources",
] as const;
type EntityType = (typeof ENTITY_TYPES)[number];

export const topEntitiesArgs = statsFilterArgs.extend({
  entity: z
    .array(z.enum(ENTITY_TYPES))
    .optional()
    .default(["topics", "people", "companies"])
    .describe(
      "Entity types to return.",
    ),
  size: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .default(10)
    .describe(
      "Entries to return per entity type.",
    ),
  clusterId: z
    .array(z.string())
    .optional()
    .describe(
      "Only count articles in these stories (IDs from search_news_stories), to break down who and what a story covers.",
    ),
});

/** API bucket per tool entity type; journalists are ranked by ID so name variants of one journalist merge. */
const API_ENTITY: Record<EntityType, TopEntityType> = {
  topics: "topics",
  people: "people",
  companies: "companies",
  cities: "cities",
  journalists: "journalistsById",
  sources: "sources",
};

/** Entity types whose keys are IDs, expanded by the API so names can be shown. */
const EXPANDED: ReadonlySet<TopEntityType> = new Set<TopEntityType>([
  "people",
  "companies",
  "journalistsById",
]);

const BUCKET: Record<
  EntityType,
  { items: keyof TopEntitiesDto; total: keyof TopEntitiesDto; keyAttr: string }
> = {
  topics: { items: "topics", total: "totalTopics", keyAttr: "name" },
  people: { items: "people", total: "totalPeople", keyAttr: "wikidata_id" },
  companies: { items: "companies", total: "totalCompanies", keyAttr: "id" },
  cities: { items: "cities", total: "totalCities", keyAttr: "name" },
  journalists: {
    items: "journalistsById",
    total: "totalJournalistsById",
    keyAttr: "id",
  },
  sources: { items: "sources", total: "totalSources", keyAttr: "domain" },
};

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

interface ExpandedEntityMeta {
  name?: string;
  imageUrl?: string;
  subtitle?: string;
  url?: string;
}

/** Metadata of expanded records, keyed by the bucket key they were looked up by. */
function expandedMetaByKey(
  result: TopEntitiesDto,
  entityType: EntityType,
): Map<string, ExpandedEntityMeta> {
  const meta = new Map<string, ExpandedEntityMeta>();
  if (entityType === "people") {
    for (const p of result.topPeople ?? []) {
      meta.set(p.wikidataId, {
        name: p.name ?? undefined,
        imageUrl: sanitizeImageUrl(p.image?.url),
        subtitle: p.description ?? undefined,
        url: `https://www.wikidata.org/wiki/${p.wikidataId}`,
      });
    }
  } else if (entityType === "companies") {
    for (const c of result.topCompanies ?? []) {
      const domain = c.domains?.[0];
      meta.set(c.id, {
        name: c.name ?? undefined,
        imageUrl: sanitizeImageUrl(c.logo) ?? sanitizeImageUrl(c.favicon),
        subtitle: c.industry ?? domain ?? undefined,
        url: domain ? `https://${domain}` : undefined,
      });
    }
  } else if (entityType === "journalists") {
    for (const j of result.topJournalists ?? []) {
      meta.set(j.id, {
        name: (j.fullName || j.name) ?? undefined,
        imageUrl: sanitizeImageUrl(j.imageUrl),
        subtitle: j.title ?? undefined,
      });
    }
  }
  return meta;
}

function shapeForEntityType(entityType: EntityType): ResultsImageShape {
  if (entityType === "companies" || entityType === "sources") return "logo";
  return "avatar";
}

async function fetchSourceMetaByDomain(
  perigon: Perigon,
  domains: string[],
): Promise<Map<string, ExpandedEntityMeta>> {
  const meta = new Map<string, ExpandedEntityMeta>();
  if (domains.length === 0) return meta;

  if (typeof perigon.searchSources === "function") {
    try {
      const response = await perigon.searchSources({
        domain: domains,
        size: domains.length,
      });
      for (const source of response.results ?? []) {
        const domain = source.domain?.trim();
        if (!domain) continue;
        const key = domain.toLowerCase();
        const imageUrl =
          sanitizeImageUrl(source.logoFavIcon?.url) ??
          sanitizeImageUrl(source.logoSquare?.url) ??
          sanitizeImageUrl(source.logoLarge?.url) ??
          googleFaviconUrl(domain);
        meta.set(key, {
          name: source.name ?? undefined,
          imageUrl,
          subtitle: source.name ? domain : undefined,
          url: `https://${domain}`,
        });
      }
    } catch {
      // Fall back to Google favicon URLs per domain below.
    }
  }

  for (const domain of domains) {
    const key = domain.toLowerCase();
    if (!meta.has(key)) {
      meta.set(key, {
        imageUrl: googleFaviconUrl(domain),
        url: `https://${domain}`,
      });
    }
  }

  return meta;
}

export function getTopEntities(
  perigon: Perigon,
): ToolCallback<typeof topEntitiesArgs> {
  return async (
    args: z.infer<typeof topEntitiesArgs>,
  ): Promise<CallToolResult> => {
    try {
      const requested = args.entity ?? ["topics", "people", "companies"];
      const apiEntities = requested.map((t) => API_ENTITY[t]);

      const result: TopEntitiesDto = await perigon.getTopEntities({
        ...statsFilters(args),
        entity: apiEntities,
        expandEntities: apiEntities.filter((t) => EXPANDED.has(t)),
        size: args.size,
        clusterId: args.clusterId,
      });

      const itemsOf = (t: EntityType) =>
        result[BUCKET[t].items] as TopEntityItem[] | undefined;
      const hasResults = requested.some((t) => (itemsOf(t)?.length ?? 0) > 0);
      if (!hasResults) return noResults;

      const sourceDomains = requested.includes("sources")
        ? (itemsOf("sources") ?? []).map((item) => item.key).filter(Boolean)
        : [];
      const sourceMeta = await fetchSourceMetaByDomain(perigon, sourceDomains);

      let output = `<top_entities total_articles="${result.totalArticles ?? 0}">\n`;
      const viewItems: ResultsViewItem[] = [];

      for (const entityType of requested) {
        const items = itemsOf(entityType);
        if (!items || items.length === 0) continue;
        const { total: totalKey, keyAttr } = BUCKET[entityType];
        const total = result[totalKey] as number | undefined;
        const expanded =
          entityType === "sources"
            ? sourceMeta
            : expandedMetaByKey(result, entityType);
        const shape = shapeForEntityType(entityType);
        output += `\n<${entityType} total="${total ?? items.length}">\n`;
        output += items
          .map((it, i) => {
            const info =
              entityType === "sources"
                ? expanded.get(it.key.toLowerCase())
                : expanded.get(it.key);
            const name = info?.name;
            const nameAttr =
              keyAttr !== "name" && name ? ` name="${escapeAttr(name)}"` : "";
            const imageAttr = info?.imageUrl
              ? ` image_url="${escapeAttr(info.imageUrl)}"`
              : "";
            viewItems.push({
              id: it.key,
              rank: i + 1,
              title: name ?? it.key,
              subtitle: info?.subtitle,
              url:
                info?.url ??
                (entityType === "sources" ? `https://${it.key}` : undefined),
              imageUrl: info?.imageUrl,
              imageShape: shape,
              badge: entityType,
              metrics: [
                { label: "mentions", value: formatCompactNumber(it.count) },
              ],
            });
            return `  <item rank="${i + 1}" ${keyAttr}="${escapeAttr(it.key)}"${nameAttr}${imageAttr} count="${it.count}" />`;
          })
          .join("\n");
        output += `\n</${entityType}>\n`;
      }

      output += `</top_entities>`;

      return toolResult(
        output,
        resultsViewContent({
          kind: "leaderboard",
          title: "Top Mentioned Entities",
          total: result.totalArticles,
          items: viewItems,
        }),
      );
    } catch (error) {
      console.error("Error in get_top_entities:", error);
      return toolResult(
        `Error: Failed to retrieve top entities: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const topEntitiesTool = {
  name: "get_top_entities",
  title: "Top entities",
  description:
    "Most-mentioned entities in articles matching the filters, ranked by raw mention count in one window — for 'what/who is most covered in X news?'. No baseline: for trending or spiking entities use get_top_people / get_top_companies. Counts include passing mentions, so famous figures often top topical queries; call results 'most mentioned', not 'trending'. People, companies, and journalists come with name and ID (wikidata_id → personWikidataId, id → companyId / journalistId); topics and cities by name; sources by domain.",
  parameters: topEntitiesArgs,
  annotations: {
    readOnlyHint: true,
    openWorldHint: true,
    destructiveHint: false,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => getTopEntities(perigon),
} satisfies ToolDefinition<typeof topEntitiesArgs>;
