import { afterEach, describe, expect, test } from "bun:test";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Perigon } from "../../../../worker/lib/perigon";
import { emptyMcpTelemetryHeaders } from "../../../../worker/lib/telemetry-headers";
import {
  MonitorDto,
  MonitorEventDto,
  MonitorNewsletterDto
} from "../../../../worker/types/monitors";
import { SocialSource } from "../../../../worker/types/types";
import {
  buildCreateMonitorArgs,
  createMonitor,
  createMonitorArgs,
  createMonitorTool,
  createMonitorToolForSources
} from "../../../../worker/mcp/tools/monitors/create-monitor";
import {
  buildUpdateMonitorArgs,
  updateMonitor,
  updateMonitorArgs,
  updateMonitorToolForSources
} from "../../../../worker/mcp/tools/monitors/update-monitor";
import {
  setMonitorStatus,
  setMonitorStatusArgs
} from "../../../../worker/mcp/tools/monitors/set-monitor-status";
import {
  getMonitorEvents,
  getMonitorEventsArgs
} from "../../../../worker/mcp/tools/monitors/get-monitor-events";
import {
  getMonitorNewsletters,
  getMonitorNewslettersArgs
} from "../../../../worker/mcp/tools/monitors/get-monitor-newsletters";
import {
  listMonitors,
  listMonitorsArgs,
} from "../../../../worker/mcp/tools/monitors/list-monitors";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf
} from "../../../helpers/mock-fetch";

const MONITORS_URL = "https://api.perigon.io/v1/api/monitors";
const MONITOR_UUID = "8f14e45f-ceea-4e7a-9c1b-2f3d4a5b6c7d";

const monitorDto: MonitorDto = {
  uuid: MONITOR_UUID,
  name: "Acquisitions",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  status: "DRAFT",
  classificationType: "EVENT",
  monitoringObjective: "Track acquisitions",
  prompt: null,
  dataSchema: null,
  newsletterConfig: null,
  entityGroups: [],
  query: null,
  schedulePolicy: null,
  watchlistId: null,
  contactPointIds: []
};

interface CapturedRequest {
  url: string;
  method?: string;
  body?: unknown;
}

function captureRequests(responseBody: unknown): CapturedRequest[] {
  const requests: CapturedRequest[] = [];
  installFetchMock((input, init) => {
    requests.push({
      url: urlOf(input),
      method: init?.method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body
    });
    return jsonResponse(responseBody);
  });
  return requests;
}

const text = (r: CallToolResult) => (r.content[0] as { text: string }).text;

const baseCreateInput = {
  name: "Acquisitions",
  classificationType: "EVENT",
  monitoringObjective: "Track acquisitions",
  dataSchema: { schema: { acquirer: { type: "STRING" } } },
  query: { q: "acquisition" }
};

const topicSchedule = {
  intervals: [{ hour: 9, minute: 0, days: ["MONDAY"] }],
  timezoneId: "UTC"
};

afterEach(() => {
  restoreFetch();
});

describe("listMonitors", () => {
  test("hydrates active cards with the latest output and preserves metadata on partial failure", async () => {
    const updatedAt = "2026-01-02T00:00:00Z";
    const createdAt = "2026-01-03T00:00:00Z";
    const active = { ...monitorDto, status: "ACTIVE", updatedAt };
    const topic = { ...active, uuid: "topic", classificationType: "TOPIC" };
    const mentions = { ...active, uuid: "mentions", classificationType: "MENTIONS" };
    installFetchMock((input) => {
      const url = new URL(urlOf(input));
      if (url.pathname === "/v1/api/monitors") {
        expect(url.searchParams.get("status")).toBe("ACTIVE");
        return jsonResponse({ total: 3, data: [active, topic, mentions] });
      }
      expect(url.searchParams.get("size")).toBe("1");
      expect(url.searchParams.get("sortBy")).toBe("createdAt");
      expect(url.searchParams.get("sortOrder")).toBe("desc");
      if (url.pathname.endsWith(`/${MONITOR_UUID}/events`))
        return jsonResponse({ data: [{ createdAt, summary: "Latest match" }] });
      if (url.pathname.endsWith("/topic/newsletters"))
        return jsonResponse({ data: [{ createdAt, title: "Latest digest" }] });
      if (url.pathname.endsWith("/mentions/events"))
        return jsonResponse({ data: [] });
      expect(url.pathname).toEndWith("/mentions/summary");
      throw new Error("Output unavailable");
    });
    const result = await listMonitors(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      listMonitorsArgs.parse({ status: ["ACTIVE"] }),
    );
    expect(result.structuredContent).toMatchObject({
      view: "monitors",
      rows: [
        {
          imageUrl: `https://images.perigon.io/${MONITOR_UUID}`,
          url: `https://perigon.io/monitors/${MONITOR_UUID}`,
          activity: "Latest event",
          detail: "Latest match",
          date: createdAt,
          updatedAt,
        },
        { activity: "Latest briefing", detail: "Latest digest", date: createdAt, updatedAt },
        { detail: "Latest activity unavailable.", updatedAt },
      ],
    });
    expect(text(result)).toContain("Latest digest");
  });

  test("preserves ordinary listings and returns a renderable empty active page", async () => {
    const perigon = new Perigon("test-key", undefined, emptyMcpTelemetryHeaders);
    const requests = captureRequests({ total: 1, data: [monitorDto] });
    const ordinary = await listMonitors(perigon)(listMonitorsArgs.parse({}));
    expect(ordinary.structuredContent).toBeUndefined();
    expect(text(ordinary)).toContain("Status: DRAFT");
    expect(requests).toHaveLength(1);

    captureRequests({ total: 0, data: [] });
    const empty = await listMonitors(perigon)(listMonitorsArgs.parse({ status: ["ACTIVE"] }));
    expect(empty.structuredContent).toMatchObject({ view: "monitors", rows: [] });
  });
});

describe("createMonitor", () => {
  test("defaults status to DRAFT and POSTs the built query", async () => {
    const requests = captureRequests({ data: monitorDto });
    const result = await createMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      createMonitorArgs.parse(baseCreateInput)
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(MONITORS_URL);
    expect(requests[0].method).toBe("POST");
    expect(requests[0].body).toMatchObject({
      name: "Acquisitions",
      status: "DRAFT",
      classificationType: "EVENT",
      query: { q: "acquisition" }
    });
    expect(text(result)).toContain("Monitor created successfully.");
  });

  test("rejects an ACTIVE TOPIC monitor without a schedule or newsletter config", async () => {
    const requests = captureRequests({ data: monitorDto });
    const handler = createMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders));

    const missingBoth = await handler(
      createMonitorArgs.parse({
        ...baseCreateInput,
        classificationType: "TOPIC",
        status: "ACTIVE"
      })
    );
    const missingNewsletter = await handler(
      createMonitorArgs.parse({
        ...baseCreateInput,
        classificationType: "TOPIC",
        status: "ACTIVE",
        schedulePolicy: topicSchedule
      })
    );
    const missingSchedule = await handler(
      createMonitorArgs.parse({
        ...baseCreateInput,
        classificationType: "TOPIC",
        status: "ACTIVE",
        newsletterConfig: { storyCitationResolvingType: "STORY" }
      })
    );

    for (const result of [missingBoth, missingNewsletter, missingSchedule]) {
      expect(text(result)).toBe(
        "Error: An ACTIVE TOPIC monitor requires both schedulePolicy and newsletterConfig."
      );
    }
    expect(requests).toHaveLength(0);
  });

  test("allows a DRAFT TOPIC monitor without a schedule or newsletter config", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      createMonitorArgs.parse({ ...baseCreateInput, classificationType: "TOPIC" })
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].body).toMatchObject({
      status: "DRAFT",
      classificationType: "TOPIC"
    });
  });

  test("sends schedulePolicy and newsletterConfig for an ACTIVE TOPIC monitor", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      createMonitorArgs.parse({
        ...baseCreateInput,
        classificationType: "TOPIC",
        status: "ACTIVE",
        schedulePolicy: topicSchedule,
        newsletterConfig: { storyCitationResolvingType: "STORY" }
      })
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].body).toMatchObject({
      status: "ACTIVE",
      classificationType: "TOPIC",
      schedulePolicy: {
        intervals: [
          { hour: 9, minute: 0, days: ["MONDAY"], scheduleType: "WEEKLY" }
        ],
        timezoneId: "UTC"
      },
      newsletterConfig: {
        citations: true,
        storyCitationResolvingType: "STORY"
      }
    });
  });
});

describe("updateMonitor", () => {
  test("sends only provided fields and leaves omitted fields out of the PATCH body", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      updateMonitorArgs.parse({ uuid: MONITOR_UUID, name: "Renamed" })
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(`${MONITORS_URL}/${MONITOR_UUID}`);
    expect(requests[0].method).toBe("PATCH");
    expect(requests[0].body).toEqual({ name: "Renamed" });
  });

  test("sends null and empty arrays when fields are explicitly cleared", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      updateMonitorArgs.parse({
        uuid: MONITOR_UUID,
        prompt: null,
        newsletterConfig: null,
        schedulePolicy: null,
        watchlistId: null,
        entityGroups: [],
        contactPointIds: []
      })
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].body).toEqual({
      prompt: null,
      newsletterConfig: null,
      schedulePolicy: null,
      watchlistId: null,
      entityGroups: [],
      contactPointIds: []
    });
  });

  test("rejects an update with no fields without sending a request", async () => {
    const requests = captureRequests({ data: monitorDto });
    const result = await updateMonitor(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
      updateMonitorArgs.parse({ uuid: MONITOR_UUID })
    );

    expect(text(result)).toBe(
      "Error: At least one monitor field must be provided to update."
    );
    expect(requests).toHaveLength(0);
  });
});

describe("monitor eventType field", () => {
  const perigon = () => new Perigon("test-key", undefined, emptyMcpTelemetryHeaders);
  const sentSchema = (request: CapturedRequest) =>
    (request.body as { dataSchema: { schema: Record<string, unknown> } })
      .dataSchema.schema;

  test("adds a required, non-nullable STRING eventType to a MENTIONS schema", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      createMonitorArgs.parse({ ...baseCreateInput, classificationType: "MENTIONS" })
    );

    expect(requests).toHaveLength(1);
    expect(sentSchema(requests[0])).toMatchObject({
      acquirer: { type: "STRING" },
      eventType: { type: "STRING", required: true, nullable: false }
    });
  });

  test("forces a nullable or optional eventType to required and non-nullable", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      createMonitorArgs.parse({
        ...baseCreateInput,
        dataSchema: {
          schema: {
            eventType: {
              type: "ENUM",
              values: ["acquisition", "merger"],
              required: false
            }
          }
        }
      })
    );

    expect(sentSchema(requests[0]).eventType).toEqual({
      type: "ENUM",
      values: ["acquisition", "merger"],
      description: undefined,
      required: true,
      nullable: false
    });
  });

  test("rejects a non-STRING, non-ENUM eventType without sending a request", async () => {
    const requests = captureRequests({ data: monitorDto });
    const result = await createMonitor(perigon())(
      createMonitorArgs.parse({
        ...baseCreateInput,
        dataSchema: { schema: { eventType: { type: "NUMBER" } } }
      })
    );

    expect(text(result)).toBe(
      "Error: EVENT monitors require dataSchema field 'eventType' to be STRING or ENUM, but it is NUMBER."
    );
    expect(requests).toHaveLength(0);
  });

  test("leaves TOPIC schemas unchanged", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      createMonitorArgs.parse({ ...baseCreateInput, classificationType: "TOPIC" })
    );

    expect(sentSchema(requests[0])).not.toHaveProperty("eventType");
  });

  test("update uses the passed classificationType without fetching the monitor", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(perigon())(
      updateMonitorArgs.parse({
        uuid: MONITOR_UUID,
        classificationType: "MENTIONS",
        dataSchema: { schema: { acquirer: { type: "STRING" } } }
      })
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("PATCH");
    expect(sentSchema(requests[0])).toHaveProperty("eventType");
  });

  test("update reads the existing classification when only dataSchema is passed", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(perigon())(
      updateMonitorArgs.parse({
        uuid: MONITOR_UUID,
        dataSchema: { schema: { acquirer: { type: "STRING" } } }
      })
    );

    expect(requests).toHaveLength(2);
    expect(requests[0].url).toBe(`${MONITORS_URL}/${MONITOR_UUID}`);
    expect(requests[0].method ?? "GET").toBe("GET");
    expect(requests[1].method).toBe("PATCH");
    expect(sentSchema(requests[1]).eventType).toMatchObject({
      type: "STRING",
      required: true,
      nullable: false
    });
  });

  test("update leaves an existing TOPIC monitor's schema unchanged", async () => {
    const requests = captureRequests({
      data: { ...monitorDto, classificationType: "TOPIC" }
    });
    await updateMonitor(perigon())(
      updateMonitorArgs.parse({
        uuid: MONITOR_UUID,
        dataSchema: { schema: { acquirer: { type: "STRING" } } }
      })
    );

    expect(requests).toHaveLength(2);
    expect(sentSchema(requests[1])).not.toHaveProperty("eventType");
  });

  test("documents the eventType requirement in the tool and schema", () => {
    expect(createMonitorTool.description).toContain("eventType");
    expect(JSON.stringify(zodToJsonSchema(updateMonitorArgs))).toContain(
      "require an eventType field"
    );
  });
});

describe("monitor social channels", () => {
  const ALL_SOURCES = Object.values(SocialSource);
  const { query: _query, ...socialOnlyBase } = baseCreateInput;
  const perigon = () => new Perigon("test-key", undefined, emptyMcpTelemetryHeaders);

  test("creates an X-only monitor without a news query", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      buildCreateMonitorArgs([SocialSource.X]).parse({
        ...socialOnlyBase,
        xQuery: { query: "from:nasa" }
      })
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].body).not.toHaveProperty("query");
    expect(requests[0].body).toMatchObject({
      xQuery: { version: "V1", query: "from:nasa", searchType: "LATEST" }
    });
  });

  test("creates a monitor that mixes news with every social channel", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      buildCreateMonitorArgs(ALL_SOURCES).parse({
        ...baseCreateInput,
        xQuery: { query: "from:nasa", searchType: "TOP" },
        redditQuery: { query: "artemis", subreddit: "space" },
        linkedInQuery: { keyword: "NASA AND Artemis", contentType: "VIDEOS" }
      })
    );

    expect(requests[0].body).toMatchObject({
      query: { q: "acquisition" },
      xQuery: { version: "V1", query: "from:nasa", searchType: "TOP" },
      redditQuery: { version: "V1", query: "artemis", subreddit: "space" },
      linkedInQuery: {
        version: "V1",
        keyword: "NASA AND Artemis",
        contentType: "VIDEOS"
      }
    });
  });

  test("creates a LinkedIn monitor from filters without a keyword", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      buildCreateMonitorArgs([SocialSource.LINKEDIN]).parse({
        ...socialOnlyBase,
        linkedInQuery: {
          fromCompany: [1441],
          fromMember: ["ACoAAA123"],
          contentType: "VIDEOS"
        }
      })
    );

    expect(requests[0].body).toMatchObject({
      linkedInQuery: {
        version: "V1",
        fromCompany: [1441],
        fromMember: ["ACoAAA123"],
        contentType: "VIDEOS"
      }
    });
    expect(requests[0].body).not.toHaveProperty("linkedInQuery.keyword");
  });

  test("rejects a LinkedIn query with only a content type", () => {
    const args = buildCreateMonitorArgs([SocialSource.LINKEDIN]);
    const result = args.safeParse({
      ...socialOnlyBase,
      linkedInQuery: { contentType: "VIDEOS" }
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain("needs a keyword or at least one of");
    expect(
      args.safeParse({ ...socialOnlyBase, linkedInQuery: { fromCompany: [] } }).success
    ).toBe(false);
  });

  test("emits the LinkedIn filters without $ref pointers", () => {
    const schema = JSON.stringify(
      zodToJsonSchema(buildUpdateMonitorArgs(ALL_SOURCES))
    );
    expect(schema).toContain("authorIndustry");
    expect(schema).not.toContain("$ref");
  });

  test("accepts string arrays (up to 10 queries) for X, Reddit, LinkedIn, Podcast, and YouTube, and up to 200 Oriane keywords", async () => {
    const requests = captureRequests({ data: monitorDto });
    const fiftyKeywords = Array.from({ length: 50 }, (_, i) => `kw-${i}`);
    await createMonitor(perigon())(
      buildCreateMonitorArgs(ALL_SOURCES).parse({
        ...socialOnlyBase,
        xQuery: { query: ["from:nasa", "from:spacex"], searchType: "LATEST" },
        redditQuery: { query: ["artemis", "starship"], subreddit: "space" },
        linkedInQuery: { keyword: ["NASA AND Artemis", "SpaceX AND Starship"] },
        podcastQuery: { query: ['"custom silicon"', '"AI chips"'], language: "en" },
        youtubeQuery: { query: ['"earnings call"', '"product launch"'] },
        instagramQuery: { keywords: fiftyKeywords },
        tiktokQuery: { keywords: fiftyKeywords }
      })
    );

    expect(requests[0].body).toMatchObject({
      xQuery: {
        version: "V1",
        query: ["from:nasa", "from:spacex"],
        searchType: "LATEST"
      },
      redditQuery: {
        version: "V1",
        query: ["artemis", "starship"],
        subreddit: "space"
      },
      linkedInQuery: {
        version: "V1",
        keyword: ["NASA AND Artemis", "SpaceX AND Starship"]
      },
      podcastQuery: {
        version: "V1",
        query: ['"custom silicon"', '"AI chips"'],
        language: "en"
      },
      youtubeQuery: {
        version: "V1",
        query: ['"earnings call"', '"product launch"']
      },
      instagramQuery: {
        version: 1,
        keywords: fiftyKeywords
      },
      tiktokQuery: {
        version: 1,
        keywords: fiftyKeywords
      }
    });

    const args = buildCreateMonitorArgs(ALL_SOURCES);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        xQuery: { query: Array.from({ length: 11 }, (_, i) => `q${i}`) }
      }).success
    ).toBe(false);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        redditQuery: { query: [] }
      }).success
    ).toBe(false);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        redditQuery: { query: "a".repeat(500), subreddit: "technology" }
      }).success
    ).toBe(false);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        linkedInQuery: { keyword: ["   "] }
      }).success
    ).toBe(false);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        podcastQuery: { query: Array.from({ length: 11 }, (_, i) => `p${i}`) }
      }).success
    ).toBe(false);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        youtubeQuery: { query: ["a".repeat(201)] }
      }).success
    ).toBe(false);
    expect(
      args.safeParse({
        ...socialOnlyBase,
        instagramQuery: { keywords: Array.from({ length: 201 }, (_, i) => `k${i}`) }
      }).success
    ).toBe(false);
  });

  test("rejects a create with no news or social query without sending a request", async () => {
    const requests = captureRequests({ data: monitorDto });
    const result = await createMonitor(perigon())(
      buildCreateMonitorArgs([SocialSource.X]).parse(socialOnlyBase)
    );

    expect(text(result)).toBe(
      "Error: Provide query and/or at least one social query (xQuery, redditQuery, linkedInQuery, instagramQuery, tiktokQuery, podcastQuery, youtubeQuery)."
    );
    expect(requests).toHaveLength(0);
  });

  test("sends query null to stop monitoring news", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(perigon())(
      buildUpdateMonitorArgs([SocialSource.X]).parse({
        uuid: MONITOR_UUID,
        query: null
      })
    );

    expect(requests[0].body).toEqual({ query: null });
  });

  test("sends null to remove social channels and leaves omitted ones out", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(perigon())(
      buildUpdateMonitorArgs(ALL_SOURCES).parse({
        uuid: MONITOR_UUID,
        xQuery: null,
        linkedInQuery: null
      })
    );

    expect(requests[0].body).toEqual({ xQuery: null, linkedInQuery: null });
  });

  test("adds a social channel on update", async () => {
    const requests = captureRequests({ data: monitorDto });
    await updateMonitor(perigon())(
      buildUpdateMonitorArgs([SocialSource.REDDIT]).parse({
        uuid: MONITOR_UUID,
        redditQuery: { query: "artemis" }
      })
    );

    expect(requests[0].body).toEqual({
      redditQuery: { version: "V1", query: "artemis" }
    });
  });

  test("creates a monitor with Instagram, TikTok, Podcast, and YouTube queries", async () => {
    const requests = captureRequests({ data: monitorDto });
    await createMonitor(perigon())(
      buildCreateMonitorArgs(ALL_SOURCES).parse({
        ...socialOnlyBase,
        instagramQuery: { keywords: ["AI glasses"], matchMode: "EXACT_PHRASE" },
        tiktokQuery: { keywords: ["Rivian charging"] },
        podcastQuery: { query: '"custom silicon" AND inference', language: "en" },
        youtubeQuery: { query: '"earnings call" OR guidance', includeShorts: true }
      })
    );

    expect(requests[0].body).toMatchObject({
      instagramQuery: {
        version: 1,
        keywords: ["AI glasses"],
        matchMode: "EXACT_PHRASE"
      },
      tiktokQuery: {
        version: 1,
        keywords: ["Rivian charging"],
        matchMode: "ALL_WORDS"
      },
      podcastQuery: {
        version: "V1",
        query: '"custom silicon" AND inference',
        language: "en"
      },
      youtubeQuery: {
        version: "V1",
        query: '"earnings call" OR guidance',
        includeShorts: true
      }
    });
  });

  test("exposes only the organization's social channels", () => {
    const createShape = buildCreateMonitorArgs([SocialSource.X]).shape;
    const updateShape = buildUpdateMonitorArgs([SocialSource.X]).shape;

    for (const shape of [createShape, updateShape]) {
      expect(shape).toHaveProperty("xQuery");
      expect(shape).not.toHaveProperty("redditQuery");
      expect(shape).not.toHaveProperty("linkedInQuery");
    }
    expect(createShape.query.isOptional()).toBe(true);
  });

  test("keeps the news-only schema when the organization has no social channels", () => {
    expect(buildCreateMonitorArgs([])).toBe(createMonitorArgs);
    expect(buildUpdateMonitorArgs([])).toBe(updateMonitorArgs);
    expect(createMonitorToolForSources([])).toBe(createMonitorTool);
    expect(createMonitorArgs.shape).not.toHaveProperty("xQuery");
    expect(createMonitorArgs.shape.query.isOptional()).toBe(false);
  });

  test("describes the available social channels in the session tool", () => {
    const create = createMonitorToolForSources([SocialSource.X, SocialSource.LINKEDIN]);
    const update = updateMonitorToolForSources([SocialSource.REDDIT]);

    expect(create.description).toContain("xQuery / linkedInQuery");
    expect(create.description).not.toContain("redditQuery");
    expect(create.description).toContain("Defaults to DRAFT");
    expect(create.description).toContain("ACTIVE only on explicit request");
    expect(create.description).toContain("notifications cannot be recalled");
    expect(create.description).toContain("Omit query for a social-only monitor.");
    expect(update.description).toContain("redditQuery");
    expect(update.description).not.toContain("xQuery");
    expect(update.description).toContain("query: null");
    expect(update.description).toContain("At least one channel must remain");
    expect(update.description).toContain("Omitted fields remain unchanged");
    expect(update.description).toContain("notification recipients");
    for (const tool of [create, update]) {
      expect(tool.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true
      });
    }
  });

  test("shows social queries in monitor detail output", async () => {
    captureRequests({
      data: {
        ...monitorDto,
        xQuery: { version: "V1", query: "from:nasa", searchType: "LATEST" }
      }
    });
    const result = await createMonitor(perigon())(
      buildCreateMonitorArgs([SocialSource.X]).parse({
        ...socialOnlyBase,
        xQuery: { query: "from:nasa" }
      })
    );

    expect(text(result)).toContain('"xQuery": {');
    expect(text(result)).toContain('"query": "from:nasa"');
    expect(text(result)).toContain('"redditQuery": null');
  });
});

describe("setMonitorStatus", () => {
  const cases = [
    { status: "ACTIVE", method: "POST", url: `${MONITORS_URL}/${MONITOR_UUID}/activate` },
    { status: "STOPPED", method: "POST", url: `${MONITORS_URL}/${MONITOR_UUID}/pause` },
    { status: "ARCHIVED", method: "DELETE", url: `${MONITORS_URL}/${MONITOR_UUID}` }
  ] as const;

  for (const { status, method, url } of cases) {
    test(`${status} sends ${method} ${url.replace(MONITORS_URL, "")}`, async () => {
      const requests = captureRequests({ data: { ...monitorDto, status } });
      const result = await setMonitorStatus(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
        setMonitorStatusArgs.parse({ uuid: MONITOR_UUID, status })
      );

      expect(requests).toHaveLength(1);
      expect(requests[0]).toEqual({ url, method, body: undefined });
      expect(text(result)).toContain(`Monitor status changed to ${status}.`);
    });
  }
});

describe("getMonitorNewsletters", () => {
  test("renders a bounded list of story references", async () => {
    const stories: MonitorNewsletterDto["stories"] = {};
    for (let i = 1; i <= 7; i++) {
      stories[`story-${i}`] = {
        slug: `story-${i}`,
        url: `https://perigon.io/stories/${i}`,
        title: `Story ${i}`,
        sourceFavicon: null,
        updatedAt: null,
        createdAt: null
      };
    }
    const newsletter: MonitorNewsletterDto = {
      uuid: "newsletter-1",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      title: "Weekly briefing",
      content: "Briefing content",
      articles: {},
      stories
    };
    captureRequests({ total: 1, data: [newsletter] });

    const output = text(
      await getMonitorNewsletters(new Perigon("test-key", undefined, emptyMcpTelemetryHeaders))(
        getMonitorNewslettersArgs.parse({ uuid: MONITOR_UUID })
      )
    );

    expect(output).toContain(
      '<story id="story-1" url="https://perigon.io/stories/1">Story 1</story>'
    );
    expect(output).toContain(
      '<story id="story-5" url="https://perigon.io/stories/5">Story 5</story>'
    );
    expect(output).not.toContain('id="story-6"');
    expect(output).toContain(
      "<truncated>2 additional stories omitted.</truncated>"
    );
    expect(output).not.toContain("<socialSources>");
  });

  test("renders cited social sources across all 7 channels on newsletters", async () => {
    const newsletter: MonitorNewsletterDto = {
      uuid: "newsletter-social",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      title: "Cross-channel briefing",
      content: "Briefing content",
      articles: {},
      stories: {},
      xPosts: {
        "x-1": {
          xPostId: "12345",
          screenName: "perigon",
          text: "Launching new channels",
          createdAt: "2026-01-01T01:00:00Z"
        }
      },
      linkedInPosts: {
        "li-1": {
          urn: "urn:li:activity:1",
          url: "https://www.linkedin.com/feed/update/urn:li:activity:1",
          text: "Enterprise AI update",
          postedAt: "2026-01-01T02:00:00Z",
          author: { fullName: "Jane Doe" }
        }
      },
      redditPosts: {
        "rd-1": {
          id: "abc123",
          title: "Reddit discussion",
          author: "redditor",
          subreddit: "technology",
          subredditPrefixed: "r/technology",
          url: "https://www.reddit.com/r/technology/comments/abc123",
          createdAt: "2026-01-01T03:00:00Z"
        }
      },
      instagramPosts: {
        "ig-1": {
          id: "ig-post-1",
          url: "https://www.instagram.com/reel/CODE1/",
          profileHandle: "brand_ig",
          caption: "Reel caption",
          publishedAt: "2026-01-01T04:00:00Z"
        }
      },
      tiktokPosts: {
        "tt-1": {
          id: "tt-post-1",
          url: "https://www.tiktok.com/@creator/video/999",
          profileHandle: "creator",
          caption: null,
          transcript: "Spoken TikTok transcript",
          publishedAt: "2026-01-01T05:00:00Z"
        }
      },
      podcastEpisodes: {
        "pod-1": {
          id: "ep_1",
          podcastName: "Tech Talk",
          title: "AI Media Monitoring",
          url: "https://podscan.fm/episodes/ep_1",
          postedAt: "2026-01-01T06:00:00Z"
        }
      },
      youtubeVideos: {
        "yt-1": {
          id: "vid123",
          url: "https://www.youtube.com/watch?v=vid123",
          title: "Quarterly Recap",
          channel: { name: "Tech Channel" },
          publishedAt: "2026-01-01T07:00:00Z"
        }
      }
    };
    captureRequests({ total: 1, data: [newsletter] });

    const output = text(
      await getMonitorNewsletters(
        new Perigon("test-key", undefined, emptyMcpTelemetryHeaders)
      )(getMonitorNewslettersArgs.parse({ uuid: MONITOR_UUID }))
    );

    expect(output).toContain("<socialSources>");
    expect(output).toContain(
      '<source channel="X" id="x-1" url="https://x.com/perigon/status/12345" author="@perigon" date="2026-01-01T01:00:00Z">Launching new channels</source>'
    );
    expect(output).toContain(
      '<source channel="LINKEDIN" id="li-1" url="https://www.linkedin.com/feed/update/urn:li:activity:1" author="Jane Doe" date="2026-01-01T02:00:00Z">Enterprise AI update</source>'
    );
    expect(output).toContain(
      '<source channel="REDDIT" id="rd-1" url="https://www.reddit.com/r/technology/comments/abc123" author="u/redditor in r/technology" date="2026-01-01T03:00:00Z">Reddit discussion</source>'
    );
    expect(output).toContain(
      '<source channel="INSTAGRAM" id="ig-1" url="https://www.instagram.com/reel/CODE1/" author="@brand_ig" date="2026-01-01T04:00:00Z">Reel caption</source>'
    );
    expect(output).toContain(
      '<source channel="TIKTOK" id="tt-1" url="https://www.tiktok.com/@creator/video/999" author="@creator" date="2026-01-01T05:00:00Z">Spoken TikTok transcript</source>'
    );
    expect(output).toContain(
      '<source channel="PODCAST" id="pod-1" url="https://podscan.fm/episodes/ep_1" author="Tech Talk" date="2026-01-01T06:00:00Z">AI Media Monitoring</source>'
    );
    expect(output).toContain(
      '<source channel="YOUTUBE" id="yt-1" url="https://www.youtube.com/watch?v=vid123" author="Tech Channel" date="2026-01-01T07:00:00Z">Quarterly Recap</source>'
    );
  });
});

describe("getMonitorEvents", () => {
  test("omits socialSources for news-only events and bounds socialSources across all 7 channels", async () => {
    const newsEvent: MonitorEventDto = {
      uuid: "event-news",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      eventType: "FUNDING",
      data: { amount: "10M" },
      relatedArticleIds: [],
      articles: {},
      entities: [],
      summary: "News-only event"
    };
    const socialEvent: MonitorEventDto = {
      uuid: "event-social",
      createdAt: "2026-01-02T00:00:00Z",
      updatedAt: "2026-01-02T00:00:00Z",
      eventType: "MENTION",
      data: {},
      relatedArticleIds: [],
      articles: {},
      entities: [],
      summary: "Multi-channel mention",
      xPosts: Array.from({ length: 5 }, (_, index) => ({
        xPostId: `x-${index + 1}`,
        screenName: "acct",
        text: `Tweet ${index + 1}`
      })),
      linkedInPosts: [
        {
          urn: "urn:li:activity:2",
          url: "https://www.linkedin.com/feed/update/urn:li:activity:2",
          text: "LinkedIn mention",
          author: { fullName: "Alex" }
        }
      ],
      redditPosts: [
        {
          id: "rd-2",
          title: "Reddit mention",
          author: "user2",
          subreddit: "startups",
          url: "https://www.reddit.com/r/startups/comments/rd-2"
        }
      ],
      instagramPosts: [
        {
          id: "ig-2",
          url: "https://www.instagram.com/p/CODE2/",
          profileHandle: "ig_user",
          onScreenText: ["On-screen text"]
        }
      ],
      tiktokPosts: [
        {
          id: "tt-2",
          url: "https://www.tiktok.com/@tt_user/video/2",
          profileHandle: "tt_user",
          caption: "TikTok mention"
        }
      ],
      podcastEpisodes: [
        {
          id: "ep-2",
          podcastName: "Daily Pod",
          title: "Podcast mention",
          url: "https://podscan.fm/episodes/ep-2"
        }
      ],
      youtubeVideos: [
        {
          id: "yt-2",
          url: "https://www.youtube.com/watch?v=yt-2",
          title: "YouTube mention",
          channel: { handle: "yt_handle" }
        }
      ]
    };
    captureRequests({ total: 2, data: [newsEvent, socialEvent] });

    const output = text(
      await getMonitorEvents(
        new Perigon("test-key", undefined, emptyMcpTelemetryHeaders)
      )(getMonitorEventsArgs.parse({ uuid: MONITOR_UUID }))
    );

    const [newsBlock, socialBlock] = output.split('<event uuid="event-social">');
    expect(newsBlock).not.toContain("<socialSources>");
    expect(socialBlock).toContain("<socialSources>");
    expect(socialBlock).toContain('channel="X" id="x-1"');
    expect(socialBlock).toContain('channel="LINKEDIN" id="urn:li:activity:2"');
    expect(socialBlock).toContain('channel="REDDIT" id="rd-2"');
    expect(socialBlock).toContain('channel="INSTAGRAM" id="ig-2"');
    expect(socialBlock).toContain('channel="TIKTOK" id="tt-2"');
    expect(socialBlock).toContain('channel="PODCAST" id="ep-2"');
    expect(socialBlock).toContain(
      "<truncated>1 additional social sources omitted.</truncated>"
    );
  });
});
