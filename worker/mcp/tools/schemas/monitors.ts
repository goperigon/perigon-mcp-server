import { z } from "zod";
import {
  MonitorArrayElementSchemaProperty,
  MonitorClassificationType,
  MonitorDataSchema,
  MonitorDataSchemaProperty,
  MonitorPrimitiveSchemaProperty,
  MonitorQuery,
  MonitorSocialQueries
} from "../../../types/monitors";
import { SocialSource } from "../../../types/types";

const PRIMITIVE_PROPERTY_TYPES = [
  "BOOLEAN",
  "DATE",
  "DATETIME",
  "ENUM",
  "INTEGER",
  "NUMBER",
  "STRING",
  "URL"
] as const;

// Returns a fresh object each call so JSON Schema conversion never sees the
// same Zod instance twice. Reused instances collapse into $ref pointers,
// which strict-mode MCP clients (e.g. OpenAI function calling) reject.
const basePropertyFields = () => ({
  description: z
    .string()
    .optional()
    .describe("Instructions describing the value to extract for this field."),
  nullable: z
    .boolean()
    .default(true)
    .describe("Whether the extracted value may be null."),
  required: z
    .boolean()
    .default(true)
    .describe("Whether the field must appear in extracted event data.")
});

interface PrimitiveConstraintFields {
  type: string;
  values?: string[];
  min?: number;
  max?: number;
}

function checkPrimitiveConstraints(
  value: PrimitiveConstraintFields,
  ctx: z.RefinementCtx
): void {
  if (value.type === "ENUM" && (!value.values || value.values.length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["values"],
      message: "values must contain at least one entry when type is ENUM."
    });
  }
  if (value.type === "INTEGER") {
    if (value.min !== undefined && !Number.isInteger(value.min)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["min"],
        message: "min must be an integer when type is INTEGER."
      });
    }
    if (value.max !== undefined && !Number.isInteger(value.max)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["max"],
        message: "max must be an integer when type is INTEGER."
      });
    }
  }
}

interface PrimitivePropertyFields {
  type: (typeof PRIMITIVE_PROPERTY_TYPES)[number];
  description?: string;
  nullable: boolean;
  required: boolean;
  values?: string[];
  min?: number;
  max?: number;
}

function toPrimitiveProperty(
  value: PrimitivePropertyFields
): MonitorPrimitiveSchemaProperty {
  const base = {
    description: value.description,
    nullable: value.nullable,
    required: value.required
  };
  switch (value.type) {
    case "ENUM":
      return { type: "ENUM", ...base, values: value.values! };
    case "INTEGER":
      return { type: "INTEGER", ...base, min: value.min, max: value.max };
    case "NUMBER":
      return { type: "NUMBER", ...base, min: value.min, max: value.max };
    default:
      return { type: value.type, ...base };
  }
}

// A single flat shape (rather than a discriminated union of ten near-identical
// object types) so the generated JSON Schema has no $ref pointers. Fields
// irrelevant to `type` are accepted but dropped by the transform below, so
// the value sent to the API always matches the shape for its declared type.
const primitiveSchemaPropertyArgs = () =>
  z
    .object({
      type: z
        .enum(PRIMITIVE_PROPERTY_TYPES)
        .describe(
          "Value type. ENUM requires values; INTEGER and NUMBER may set min/max."
        ),
      ...basePropertyFields(),
      values: z
        .array(z.string())
        .optional()
        .describe("Allowed string values. Required when type is ENUM."),
      min: z
        .number()
        .optional()
        .describe("Minimum value. Only used when type is INTEGER or NUMBER."),
      max: z
        .number()
        .optional()
        .describe("Maximum value. Only used when type is INTEGER or NUMBER.")
    })
    .superRefine(checkPrimitiveConstraints)
    .transform(toPrimitiveProperty);

interface ArrayElementPropertyFields {
  type: (typeof PRIMITIVE_PROPERTY_TYPES)[number] | "OBJECT";
  description?: string;
  nullable: boolean;
  required: boolean;
  values?: string[];
  min?: number;
  max?: number;
  allowExtra?: boolean;
  shape?: Record<string, MonitorPrimitiveSchemaProperty>;
}

function toArrayElementProperty(
  value: ArrayElementPropertyFields
): MonitorArrayElementSchemaProperty {
  if (value.type === "OBJECT") {
    return {
      type: "OBJECT",
      description: value.description,
      nullable: value.nullable,
      required: value.required,
      allowExtra: value.allowExtra ?? false,
      shape: value.shape ?? {}
    };
  }
  // `value.type` is confirmed not "OBJECT" above; TS cannot narrow the whole
  // object across this function-call boundary from a single property check.
  return toPrimitiveProperty(value as PrimitivePropertyFields);
}

const arrayElementSchemaPropertyArgs = () =>
  z
    .object({
      type: z
        .enum([...PRIMITIVE_PROPERTY_TYPES, "OBJECT"])
        .describe(
          "Value type for each array element. OBJECT requires shape; ENUM requires values; INTEGER and NUMBER may set min/max."
        ),
      ...basePropertyFields(),
      values: z
        .array(z.string())
        .optional()
        .describe("Allowed string values. Required when type is ENUM."),
      min: z
        .number()
        .optional()
        .describe("Minimum value. Only used when type is INTEGER or NUMBER."),
      max: z
        .number()
        .optional()
        .describe("Maximum value. Only used when type is INTEGER or NUMBER."),
      allowExtra: z
        .boolean()
        .optional()
        .describe(
          "Whether the object may contain fields not defined in shape. Only used when type is OBJECT."
        ),
      shape: z
        .record(primitiveSchemaPropertyArgs())
        .optional()
        .describe(
          "Primitive field definitions keyed by object field name. Required when type is OBJECT."
        )
    })
    .superRefine((value, ctx) => {
      checkPrimitiveConstraints(value, ctx);
      if (value.type === "OBJECT" && !value.shape) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["shape"],
          message: "shape is required when type is OBJECT."
        });
      }
    })
    .transform(toArrayElementProperty);

export const monitorDataSchemaArgs = z.object({
  version: z.literal("V1").default("V1"),
  allowExtra: z
    .boolean()
    .default(false)
    .describe(
      "Whether event data may contain fields not defined in this schema."
    ),
  schema: z
    .record(
      z
        .object({
          type: z
            .enum([...PRIMITIVE_PROPERTY_TYPES, "OBJECT", "ARRAY"])
            .describe(
              "Value type. ARRAY requires element; OBJECT requires shape; ENUM requires values; INTEGER and NUMBER may set min/max."
            ),
          ...basePropertyFields(),
          values: z
            .array(z.string())
            .optional()
            .describe("Allowed string values. Required when type is ENUM."),
          min: z
            .number()
            .optional()
            .describe(
              "Minimum value. Only used when type is INTEGER or NUMBER."
            ),
          max: z
            .number()
            .optional()
            .describe(
              "Maximum value. Only used when type is INTEGER or NUMBER."
            ),
          allowExtra: z
            .boolean()
            .optional()
            .describe(
              "Whether the object may contain fields not defined in shape. Only used when type is OBJECT."
            ),
          shape: z
            .record(primitiveSchemaPropertyArgs())
            .optional()
            .describe(
              "Primitive field definitions keyed by object field name. Required when type is OBJECT."
            ),
          element: arrayElementSchemaPropertyArgs()
            .optional()
            .describe(
              "Schema applied to each value in the array. Required when type is ARRAY."
            )
        })
        .superRefine((value, ctx) => {
          checkPrimitiveConstraints(value, ctx);
          if (value.type === "OBJECT" && !value.shape) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["shape"],
              message: "shape is required when type is OBJECT."
            });
          }
          if (value.type === "ARRAY" && !value.element) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["element"],
              message: "element is required when type is ARRAY."
            });
          }
        })
        .transform((value): MonitorDataSchemaProperty => {
          if (value.type === "ARRAY") {
            return {
              type: "ARRAY",
              description: value.description,
              nullable: value.nullable,
              required: value.required,
              element: value.element!
            };
          }
          // `value.type` is confirmed not "ARRAY" above; TS cannot narrow the
          // whole object across this function-call boundary from a single
          // property check.
          return toArrayElementProperty(value as ArrayElementPropertyFields);
        })
    )
    .describe(
      "Structured event field definitions keyed by output field name. EVENT and MENTIONS monitors require an eventType field (STRING or ENUM, required, not nullable) naming the event category; it is added automatically if omitted."
    )
});

const EVENT_TYPE_FIELD = "eventType";

export type EnsureEventTypeResult =
  | { ok: true; dataSchema: MonitorDataSchema }
  | { ok: false; error: string };

/**
 * The Perigon API rejects EVENT and MENTIONS data schemas unless `eventType`
 * is present, required, non-nullable, and typed STRING or ENUM. Adds the
 * field when missing and forces required/non-nullable when present; a
 * different type is reported rather than coerced.
 */
export function ensureEventTypeField(
  dataSchema: MonitorDataSchema,
  classificationType: MonitorClassificationType | undefined
): EnsureEventTypeResult {
  if (classificationType !== "EVENT" && classificationType !== "MENTIONS") {
    return { ok: true, dataSchema };
  }
  const existing = dataSchema.schema[EVENT_TYPE_FIELD];
  if (existing && existing.type !== "STRING" && existing.type !== "ENUM") {
    return {
      ok: false,
      error: `Error: ${classificationType} monitors require dataSchema field '${EVENT_TYPE_FIELD}' to be STRING or ENUM, but it is ${existing.type}.`
    };
  }
  const eventType: MonitorDataSchemaProperty = existing
    ? { ...existing, required: true, nullable: false }
    : {
        type: "STRING",
        description:
          "Short snake_case category for this event, e.g. funding_round.",
        required: true,
        nullable: false
      };
  return {
    ok: true,
    dataSchema: {
      ...dataSchema,
      schema: { ...dataSchema.schema, [EVENT_TYPE_FIELD]: eventType }
    }
  };
}

export const monitorNewsletterConfigArgs = z.object({
  citations: z
    .boolean()
    .default(true)
    .describe("Whether generated newsletters include citations."),
  storyCitationResolvingType: z
    .enum(["STORY", "TOP_ARTICLE"])
    .describe("Whether citations resolve to a story or its top article.")
});

export const monitorEntityGroupArgs = z.object({
  groupReference: z
    .string()
    .min(1)
    .describe("Stable name used to identify this entity group in output."),
  description: z
    .string()
    .optional()
    .describe("Instructions describing which entities belong in the group.")
});

const dayOfWeek = z.enum([
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY"
]);

const scheduleIntervalArgs = z
  .object({
    hour: z
      .number()
      .int()
      .min(0)
      .max(23)
      .describe("Wall-clock hour in timezoneId, from 0 through 23."),
    minute: z
      .number()
      .int()
      .min(0)
      .max(59)
      .describe("Wall-clock minute in timezoneId, from 0 through 59."),
    days: z
      .array(dayOfWeek)
      .min(1)
      .max(7)
      .optional()
      .describe("Days for a WEEKLY schedule."),
    daysOfMonth: z
      .array(z.number().int().min(1).max(31))
      .min(1)
      .max(31)
      .optional()
      .describe("Days of the month for a MONTHLY schedule."),
    scheduleType: z.enum(["WEEKLY", "MONTHLY"]).default("WEEKLY")
  })
  .superRefine((interval, context) => {
    if (interval.scheduleType === "WEEKLY" && !interval.days?.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "days is required for a WEEKLY schedule",
        path: ["days"]
      });
    }
    if (interval.scheduleType === "MONTHLY" && !interval.daysOfMonth?.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "daysOfMonth is required for a MONTHLY schedule",
        path: ["daysOfMonth"]
      });
    }
  });

export const monitorSchedulePolicyArgs = z.object({
  intervals: z
    .array(scheduleIntervalArgs)
    .min(1)
    .max(24)
    .describe("One to 24 times when the monitor runs."),
  timezoneId: z
    .string()
    .default("UTC")
    .describe(
      "IANA time zone for interval hours and days, such as America/Chicago. Defaults to UTC."
    )
});

// Returns a fresh instance per call so JSON Schema conversion inlines each
// occurrence instead of emitting internal $ref pointers.
const sentimentScore = () => z.number().min(0).max(1);

export const monitorQueryArgs = z.object({
  q: z
    .string()
    .optional()
    .describe(
      "Search article title, description, and content using keywords or Boolean syntax."
    ),
  title: z.string().optional().describe("Search within article titles."),
  content: z.string().optional().describe("Search within article bodies."),
  source: z
    .array(z.string())
    .optional()
    .describe("Include publisher domains. Supports * and ? wildcards."),
  excludeSource: z
    .array(z.string())
    .optional()
    .describe("Exclude publisher domains. Supports * and ? wildcards."),
  sourceGroup: z
    .array(z.string())
    .optional()
    .describe("Include Perigon source groups."),
  country: z
    .array(z.string().length(2))
    .optional()
    .describe("Include two-letter article country codes."),
  language: z
    .array(z.string().length(2))
    .optional()
    .describe("Include ISO 639 two-letter language codes."),
  category: z
    .array(z.string())
    .optional()
    .describe("Include article categories."),
  topic: z.array(z.string()).optional().describe("Include article topics."),
  label: z.array(z.string()).optional().describe("Include editorial labels."),
  excludeLabel: z
    .array(z.string())
    .optional()
    .describe("Exclude editorial labels."),
  watchlist: z
    .array(z.string())
    .optional()
    .describe("Include articles mentioning entities from these watchlists."),
  companyDomain: z
    .array(z.string())
    .optional()
    .describe("Include articles mentioning companies with these domains."),
  personName: z
    .array(z.string())
    .optional()
    .describe("Include articles mentioning these exact person names."),
  journalistId: z
    .array(z.string().length(32))
    .optional()
    .describe("Include articles written by these Perigon journalist IDs."),
  medium: z
    .array(z.string())
    .optional()
    .describe("Include content types such as Article or Video."),
  positiveSentimentFrom: sentimentScore().optional(),
  positiveSentimentTo: sentimentScore().optional(),
  negativeSentimentFrom: sentimentScore().optional(),
  negativeSentimentTo: sentimentScore().optional(),
  neutralSentimentFrom: sentimentScore().optional(),
  neutralSentimentTo: sentimentScore().optional(),
  paywall: z
    .boolean()
    .optional()
    .describe("Filter by whether the publisher has a paywall."),
  type: z
    .enum(["all", "local", "world"])
    .optional()
    .describe("Filter by geographic content scope."),
  searchTranslation: z
    .boolean()
    .optional()
    .describe("Search translated text for non-English articles."),
  queryAdvanced: z
    .record(z.unknown())
    .optional()
    .describe(
      "Advanced ComplexAllEndpointQuery fields not exposed above, including AND, OR, and NOT arrays. Common typed fields override duplicate keys."
    )
});

export function buildMonitorQuery(
  input: z.output<typeof monitorQueryArgs>
): MonitorQuery {
  const { queryAdvanced, ...commonFields } = input;
  return {
    ...(queryAdvanced ?? {}),
    ...commonFields
  } as MonitorQuery;
}

// Must match business-api-server's SocialQueryValidationUtils caps.
const X_QUERY_MAX_LENGTH = 468;
const REDDIT_QUERY_MAX_LENGTH = 512;
const YOUTUBE_QUERY_MAX_LENGTH = 200;
const ORIANE_STORED_MAX_KEYWORDS = 200;
const SIGNAL_SOCIAL_MAX_QUERIES = 10;

// Fresh Zod instances per call keep zodToJsonSchema free of internal $ref pointers.
const singleSocialQueryString = (maxLength?: number) => {
  const base = z.string().trim().min(1);
  return maxLength !== undefined ? base.max(maxLength) : base;
};

const socialQueryStringOrArray = (maxLength?: number) =>
  z.union([
    singleSocialQueryString(maxLength),
    z
      .array(singleSocialQueryString(maxLength))
      .min(1)
      .max(SIGNAL_SOCIAL_MAX_QUERIES)
  ]);

export const monitorXQueryArgs = () =>
  z.object({
    query: socialQueryStringOrArray(X_QUERY_MAX_LENGTH).describe(
      'X query or array of up to 10 queries (max 468 chars each), e.g. ("OpenAI" OR ChatGPT) lang:en -is:retweet. Accounts: from:handle. Omit since:/until:/since_time:/until_time:.'
    ),
    searchType: z
      .enum(["TOP", "LATEST", "MEDIA"])
      .default("LATEST")
      .describe("LATEST: newest; TOP: top engagement; MEDIA: images or video.")
  });

export const monitorRedditQueryArgs = () =>
  z
    .object({
      query: socialQueryStringOrArray(REDDIT_QUERY_MAX_LENGTH).describe(
        "Reddit query or array of up to 10 queries (max 512 chars each, including subreddit: prefix). No X operators."
      ),
      subreddit: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("Optional subreddit without r/.")
    })
    .superRefine((q, ctx) => {
      const sub = q.subreddit?.trim().replace(/^r\//i, "");
      if (!sub) return;
      const entries = Array.isArray(q.query) ? q.query : [q.query];
      const prefixLen = `subreddit:${sub} `.length;
      for (const entry of entries) {
        if (prefixLen + entry.length > REDDIT_QUERY_MAX_LENGTH) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["query"],
            message: `Reddit query including "subreddit:${sub} " prefix must be at most ${REDDIT_QUERY_MAX_LENGTH} characters.`
          });
          return;
        }
      }
    });

const linkedInNumericIds = (description: string) =>
  z.array(z.number().int().positive()).min(1).optional().describe(description);

const linkedInMemberIds = (description: string) =>
  z.array(z.string().trim().min(1)).min(1).optional().describe(description);

export const monitorLinkedInQueryArgs = () =>
  z
    .object({
      keyword: socialQueryStringOrArray()
        .optional()
        .describe(
          'LinkedIn keyword or array of up to 10 queries (max 5 uppercase AND/OR/NOT ops each). Optional when author or ID filters are set.'
        ),
      contentType: z
        .enum(["PHOTOS", "VIDEOS", "JOBS", "LIVE_VIDEOS", "DOCUMENTS"])
        .optional()
        .describe(
          "Only posts with this content type. Omit for all posts. Does not count as a filter on its own."
        ),
      authorTitle: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe(
          'Only posts by authors whose job title matches, e.g. "CEO". Only set when the user asks.'
        ),
      mentionsOrganization: linkedInNumericIds(
        "Only posts mentioning these numeric LinkedIn organization IDs."
      ),
      fromMember: linkedInMemberIds(
        "Only posts by these members: LinkedIn profile IDs (ACoAA...) or profile URLs containing one."
      ),
      fromCompany: linkedInNumericIds(
        "Only posts by these numeric LinkedIn company page IDs."
      ),
      mentionsMember: linkedInMemberIds(
        "Only posts tagging these members: profile IDs (ACoAA...) or profile URLs containing one."
      ),
      authorCompany: linkedInNumericIds(
        "Only posts by people currently at these numeric LinkedIn company IDs."
      ),
      authorIndustry: linkedInNumericIds(
        "Only posts by authors in these numeric LinkedIn industry IDs."
      )
    })
    .refine(hasLinkedInSearchScope, {
      message:
        "linkedInQuery needs a keyword or at least one of authorTitle, mentionsOrganization, fromMember, fromCompany, mentionsMember, authorCompany, authorIndustry."
    });

function hasLinkedInSearchScope(query: {
  keyword?: string | string[];
  authorTitle?: string;
  mentionsOrganization?: number[];
  fromMember?: string[];
  fromCompany?: number[];
  mentionsMember?: string[];
  authorCompany?: number[];
  authorIndustry?: number[];
}): boolean {
  const hasKeyword = Array.isArray(query.keyword)
    ? query.keyword.length > 0
    : Boolean(query.keyword);
  return Boolean(
    hasKeyword ||
      query.authorTitle ||
      query.mentionsOrganization?.length ||
      query.fromMember?.length ||
      query.fromCompany?.length ||
      query.mentionsMember?.length ||
      query.authorCompany?.length ||
      query.authorIndustry?.length
  );
}

const monitorKeywordQueryArgs = (platform: string) =>
  z
    .object({
      keywords: z
        .array(z.string().trim().min(1).max(100))
        .max(ORIANE_STORED_MAX_KEYWORDS)
        .optional()
        .describe(
          `Up to ${ORIANE_STORED_MAX_KEYWORDS} ${platform} keywords (OR across entries, chunked in batches of 20); matches captions, transcripts, on-screen text, and hashtags. Optional when handles is provided.`
        ),
      matchMode: z
        .enum(["ALL_WORDS", "EXACT_PHRASE"])
        .default("ALL_WORDS")
        .describe(
          "ALL_WORDS (default): all words in a keyword entry must appear. EXACT_PHRASE: words in order."
        ),
      handles: z
        .array(z.string().trim().min(1))
        .max(250)
        .optional()
        .describe(
          `${platform} account handles to include (with or without leading @). Can be used alone or with keywords.`
        ),
      excludeHandles: z
        .array(z.string().trim().min(1))
        .max(250)
        .optional()
        .describe(`${platform} account handles to exclude.`),
      language: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/, "language must be a two-letter ISO 639-1 code")
        .optional()
        .describe("Two-letter ISO 639-1 language code (e.g. en, ko, ja)."),
      country: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/, "country must be a two-letter ISO 3166-1 code")
        .optional()
        .describe("Two-letter ISO 3166-1 country code (e.g. US, KR, JP)."),
      searchFields: z
        .array(z.enum(["CAPTION", "TRANSCRIPT", "ON_SCREEN_TEXT", "HASHTAGS"]))
        .optional()
        .describe("Fields to search; omit to search all fields."),
      excludeKeywords: z
        .array(z.string().trim().min(1).max(100))
        .max(20)
        .optional()
        .describe("Keywords or phrases to exclude across the enabled search fields."),
      excludeLinkOnlyMatches: z
        .boolean()
        .optional()
        .describe("Drop posts where keywords only appear inside caption URLs.")
    })
    .refine(
      (q) => (q.keywords?.length ?? 0) > 0 || (q.handles?.length ?? 0) > 0,
      {
        message: `${platform} query needs at least one keyword or handle.`
      }
    );

export const monitorInstagramQueryArgs = () =>
  monitorKeywordQueryArgs("Instagram");

export const monitorTikTokQueryArgs = () => monitorKeywordQueryArgs("TikTok");

export const monitorPodcastQueryArgs = () =>
  z.object({
    query: socialQueryStringOrArray().describe(
      'Podcast transcript/title/description query or array of up to 10 queries (max 50 terms each; supports AND, OR, NOT, quotes, proximity "a b"~5, wildcards energ*).'
    ),
    language: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "language must be a two-letter ISO 639-1 code")
      .optional()
      .describe("Two-letter ISO 639-1 language code (e.g. en). Omit for all languages."),
    searchFields: z
      .array(z.enum(["TRANSCRIPTION", "TITLE", "DESCRIPTION"]))
      .optional()
      .describe("Fields to search (`TRANSCRIPTION`, `TITLE`, `DESCRIPTION`). Omit for all fields."),
    hasGuests: z
      .boolean()
      .optional()
      .describe("Filter for episodes with (true) or without (false) guests."),
    hasSponsors: z
      .boolean()
      .optional()
      .describe("Filter for sponsored (true) or unsponsored (false) episodes.")
  });

export const monitorYoutubeQueryArgs = () =>
  z
    .object({
      query: socialQueryStringOrArray(YOUTUBE_QUERY_MAX_LENGTH)
        .optional()
        .describe(
          "YouTube search query or array of up to 10 queries (max 200 chars / 16 terms each): terms, phrases, OR, -term, intitle:. No AND or parentheses. Optional when channelHandles is provided."
        ),
      channelHandles: z
        .array(z.string().trim().min(1))
        .max(250)
        .optional()
        .describe("YouTube channel handles (with or without @) to monitor chronologically."),
      language: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/, "language must be a two-letter ISO 639-1 code")
        .optional()
        .describe("Two-letter ISO 639-1 language code (e.g. en). Omit for all languages."),
      region: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/, "region must be a two-letter ISO 3166-1 code")
        .optional()
        .describe("Two-letter ISO 3166-1 country code (e.g. US, KR, JP)."),
      duration: z
        .enum(["UNDER_3_MIN", "BETWEEN_3_AND_20_MIN", "OVER_20_MIN"])
        .optional()
        .describe("Video length filter (regular videos only)."),
      includeShorts: z
        .boolean()
        .default(false)
        .describe("Also monitor YouTube Shorts (separate search per run).")
    })
    .refine(
      (q) => {
        const hasQuery = Array.isArray(q.query)
          ? q.query.some((item) => item.trim().length > 0)
          : Boolean(q.query?.trim());
        return hasQuery || (q.channelHandles?.length ?? 0) > 0;
      },
      {
        message: "youtubeQuery needs a query or at least one channelHandle."
      }
    );

type MonitorSocialQueryField =
  | "xQuery"
  | "redditQuery"
  | "linkedInQuery"
  | "instagramQuery"
  | "tiktokQuery"
  | "podcastQuery"
  | "youtubeQuery";

const SOCIAL_QUERY_FIELDS: Record<SocialSource, MonitorSocialQueryField> = {
  [SocialSource.X]: "xQuery",
  [SocialSource.REDDIT]: "redditQuery",
  [SocialSource.LINKEDIN]: "linkedInQuery",
  [SocialSource.INSTAGRAM]: "instagramQuery",
  [SocialSource.TIKTOK]: "tiktokQuery",
  [SocialSource.PODCAST]: "podcastQuery",
  [SocialSource.YOUTUBE]: "youtubeQuery"
};

/** Social query fields absent from `socialSources`, as a Zod `.omit()` mask. */
export function unavailableSocialQueryFields(
  socialSources: readonly SocialSource[]
): Partial<Record<MonitorSocialQueryField, true>> {
  const mask: Partial<Record<MonitorSocialQueryField, true>> = {};
  for (const [source, field] of Object.entries(SOCIAL_QUERY_FIELDS)) {
    if (!socialSources.includes(source as SocialSource)) mask[field] = true;
  }
  return mask;
}

/** Monitor social query fields for `socialSources`, in a stable order. */
export function monitorSocialQueryFieldNames(
  socialSources: readonly SocialSource[]
): MonitorSocialQueryField[] {
  return (Object.keys(SOCIAL_QUERY_FIELDS) as SocialSource[])
    .filter((source) => socialSources.includes(source))
    .map((source) => SOCIAL_QUERY_FIELDS[source]);
}

export interface MonitorSocialQueryInput<Removal extends null = never> {
  xQuery?: z.output<ReturnType<typeof monitorXQueryArgs>> | Removal;
  redditQuery?: z.output<ReturnType<typeof monitorRedditQueryArgs>> | Removal;
  linkedInQuery?: z.output<ReturnType<typeof monitorLinkedInQueryArgs>> | Removal;
  instagramQuery?:
    | z.output<ReturnType<typeof monitorInstagramQueryArgs>>
    | Removal;
  tiktokQuery?: z.output<ReturnType<typeof monitorTikTokQueryArgs>> | Removal;
  podcastQuery?: z.output<ReturnType<typeof monitorPodcastQueryArgs>> | Removal;
  youtubeQuery?: z.output<ReturnType<typeof monitorYoutubeQueryArgs>> | Removal;
}

/**
 * Converts tool input into API social queries. `undefined` leaves a channel
 * out of the request; `null` removes it.
 */
export function buildSocialQueries<Removal extends null = never>(
  input: MonitorSocialQueryInput<Removal>
): MonitorSocialQueries<Removal> {
  const result: MonitorSocialQueries<Removal> = {};
  if (input.xQuery !== undefined) {
    result.xQuery = input.xQuery && { version: "V1", ...input.xQuery };
  }
  if (input.redditQuery !== undefined) {
    result.redditQuery = input.redditQuery && {
      version: "V1",
      ...input.redditQuery
    };
  }
  if (input.linkedInQuery !== undefined) {
    result.linkedInQuery = input.linkedInQuery && {
      version: "V1",
      ...input.linkedInQuery
    };
  }
  if (input.instagramQuery !== undefined) {
    result.instagramQuery = input.instagramQuery && {
      version: 1,
      ...input.instagramQuery
    };
  }
  if (input.tiktokQuery !== undefined) {
    result.tiktokQuery = input.tiktokQuery && {
      version: 1,
      ...input.tiktokQuery
    };
  }
  if (input.podcastQuery !== undefined) {
    result.podcastQuery = input.podcastQuery && {
      version: "V1",
      ...input.podcastQuery
    };
  }
  if (input.youtubeQuery !== undefined) {
    result.youtubeQuery = input.youtubeQuery && {
      version: "V1",
      ...input.youtubeQuery
    };
  }
  return result;
}

export const monitorStatus = z.enum(["DRAFT", "ACTIVE", "STOPPED", "ARCHIVED"]);

export const monitorClassificationType = z.enum(["EVENT", "MENTIONS", "TOPIC"]);

export const monitorPaginationArgs = z.object({
  page: z.number().int().min(0).default(0).describe("Zero-based page number."),
  size: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10)
    .describe("Number of results to return."),
  sortOrder: z
    .enum(["asc", "desc"])
    .default("desc")
    .describe("Sort direction."),
  nulls: z
    .enum(["first", "last"])
    .optional()
    .describe("Placement of null values in sorted results.")
});

export const monitorDateParam = () =>
  z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Use an ISO 8601 timestamp or yyyy-mm-dd date"
  });
