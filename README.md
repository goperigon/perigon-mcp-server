<p>
  <img src="https://marketing.perigon.io/_next/image?url=%2Flogos%2FLogo-Perigon-Dark.png&w=256&q=75" width="120" alt="Perigon logo" />
</p>

<h1>Perigon MCP</h1>

<h3>Perigon's hosted MCP server for real-time news, entities, and monitors.</h3>

<p>
  <a href="https://github.com/goperigon/perigon-mcp-server/actions/workflows/deploy.yml"><img src="https://img.shields.io/github/actions/workflow/status/goperigon/perigon-mcp-server/deploy.yml?branch=main&label=deploy" height="18" alt="Deploy status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/goperigon/perigon-mcp-server" height="18" alt="License: Apache-2.0" /></a>
  <a href="#mcp-registry"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.modelcontextprotocol.io%2Fv0%2Fservers%2Fio.github.goperigon%252Fperigon-mcp-server%2Fversions%2Flatest&query=%24.server.version&label=MCP%20Registry&color=227C9D" height="18" alt="MCP Registry version" /></a>
  <a href="https://smithery.ai/server/goperigon/perigon-mcp-server"><img src="https://img.shields.io/badge/Smithery-listed-227C9D" height="18" alt="Listed on Smithery" /></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/transport-Streamable%20HTTP-227C9D" height="18" alt="Transport: Streamable HTTP" /></a>
  <a href="https://perigon.io/docs/api/mcp"><img src="https://img.shields.io/badge/docs-perigon.io-227C9D" height="18" alt="Documentation" /></a>
  <a href="https://mcp.perigon.io"><img src="https://img.shields.io/badge/try%20it-playground%20%E2%86%92-F9C035" height="18" alt="Try it in the playground" /></a>
</p>

- [**🚀 Quick start**](#quick-start)
- [**🔐 Authentication**](#authentication)
- [**🔧 Choosing tools**](#choosing-tools)
- [**🛠️ Tools**](#tools)
- [**📚 Prompts and resources**](#prompts-and-resources)
- [**📊 Monitors, Insights workflow**](#monitors-insights-workflow)
- [**💡 Prompting tips**](#prompting-tips)
- [**📦 MCP Registry**](#mcp-registry)
- [**💻 Local development**](#local-development)
- [**👥 Contributing and maintainers**](#contributing-and-maintainers)
- [**⚖️ License**](#license)

---

### Quick start

Endpoint: `https://mcp.perigon.io/v1/mcp`

The bare URL registers the default tool set: news search, stats, interactive research views, monitor creation and editing, Signal Insights, and the social tools your organization can use. Use `https://mcp.perigon.io/v1/mcp?tools=all` to also register the platform tools (watchlists, source groups, contact points). See [Choosing tools](#choosing-tools).

Try it in the [playground](https://perigon.io/mcp) (requires a signed-in [Perigon dashboard](https://perigon.io) session; read-only, no API key needed). Human-oriented setup: [perigon.io/docs/api/mcp](https://perigon.io/docs/api/mcp). **Install with an agent:** pass [perigon.io/mcp.md](https://perigon.io/mcp.md) to your AI client and follow the steps (OAuth sign-in, no API key in chat).

#### OAuth (recommended)

Add the server URL only. On first connect, the client discovers OAuth metadata and opens [Perigon sign-in](https://www.perigon.io/oauth/authorize). See [Authentication](#authentication).

**Native Streamable HTTP:**

```json
{
  "mcpServers": {
    "perigon": {
      "url": "https://mcp.perigon.io/v1/mcp",
      "type": "http"
    }
  }
}
```

**`mcp-remote` (clients without native HTTP):**

```json
{
  "mcpServers": {
    "perigon": {
      "command": "npx",
      "args": ["-y", "mcp-remote@latest", "https://mcp.perigon.io/v1/mcp"]
    }
  }
}
```

**Claude Code:**

```bash
claude mcp add --transport http perigon https://mcp.perigon.io/v1/mcp
```

Then run `/mcp` in Claude Code and choose **Authenticate** when prompted.

**Codex CLI** — add to `~/.codex/config.toml`:

```toml
[mcp_servers.perigon]
url = "https://mcp.perigon.io/v1/mcp"
```

Then run `codex mcp login perigon`.

**Raycast:** Install the [Perigon extension](raycast/) from the Raycast Store (or run `npm run dev` in `raycast/`). It bundles this MCP server for Raycast AI and adds Search News, Search Stories, and My Monitors commands. See [raycast/README.md](raycast/README.md).

#### API key (scripts and pinned keys)

Use when the client cannot complete OAuth or you need a fixed key in config. Create a key at [perigon.io/dev/keys](https://perigon.io/dev/keys), with write access if you need the [write tools](#write-access).

**Native Streamable HTTP:**

```json
{
  "mcpServers": {
    "perigon": {
      "url": "https://mcp.perigon.io/v1/mcp",
      "type": "http",
      "headers": {
        "Authorization": "Bearer YOUR_PERIGON_API_KEY"
      }
    }
  }
}
```

**`mcp-remote`:**

```json
{
  "mcpServers": {
    "perigon": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote@latest",
        "https://mcp.perigon.io/v1/mcp",
        "--header",
        "Authorization: Bearer ${PERIGON_API_KEY}"
      ],
      "env": {
        "PERIGON_API_KEY": "YOUR_PERIGON_API_KEY"
      }
    }
  }
}
```

**Claude Code:**

```bash
claude mcp add --transport http perigon https://mcp.perigon.io/v1/mcp \
  --header "Authorization: Bearer YOUR_PERIGON_API_KEY"
```

SSE at `/v1/sse` exists for legacy clients. Use Streamable HTTP for new integrations.

---

### Authentication

The MCP endpoint accepts **`Authorization: Bearer`** credentials in two forms:

| Method | Bearer value | Best for |
|--------|----------------|----------|
| **OAuth** | MCP access token from the Perigon authorization flow | Desktop and IDE MCP clients; access follows your org membership |
| **API key** | Perigon API key from the developer dashboard | Scripts, `mcp-remote`, or configs that pin a key |

#### OAuth

Hosted discovery (production):

- Protected resource: `https://mcp.perigon.io/.well-known/oauth-protected-resource` (alias: `https://mcp.perigon.io/.well-known/oauth-protected-resource/v1/mcp`)
- Authorization server metadata: `https://mcp.perigon.io/.well-known/oauth-authorization-server`

Clients discover the authorization, token, and registration endpoints from the authorization server metadata (PKCE required).

The client completes the standard authorization-code flow with PKCE, then sends the resulting access token on every MCP request.

- Sign-in requires a verified Perigon user with at least **User** role in the organization.
- Usage is billed to your organization. No API key is needed in the client.
- Revoking MCP access or removing a member takes effect on the next request.

Unauthenticated requests receive `401` with a `WWW-Authenticate` header pointing at the protected-resource metadata URL.

#### API key

Create a key at [perigon.io/dev/keys](https://perigon.io/dev/keys) and set it in the client’s `Authorization` header (see Quick start examples). Scopes and quotas follow that key.

#### Write access

These tools change data in your organization, so they need an OAuth sign-in or an API key with write access:

- `create_monitor`, `update_monitor`, `set_monitor_status`
- `create_watchlist`, `update_watchlist`
- `create_source_group`, `update_source_group`

With a read-only API key they are not registered, even when requested through `?tools=`. All other tools work the same.

---

### Choosing tools

Append `?tools=` to the MCP URL to limit the session. `?tool=` is an alias and wins if both are present.

```
https://mcp.perigon.io/v1/mcp?tools=search_news_articles,search_news_stories
https://mcp.perigon.io/v1/mcp?tools=research
https://mcp.perigon.io/v1/mcp?tools=research,monitoring
https://mcp.perigon.io/v1/mcp?tools=all
```

- Comma-separated tool names, profile aliases, or a mix.
- A filter replaces the default set rather than adding to it: `?tools=update_monitor` registers only `update_monitor`. Combine profiles and names to keep more, for example `?tools=research,monitoring`.
- The filter intersects with what your credentials allow (API key scopes and [write access](#write-access), or your org’s MCP access for OAuth). It cannot expand access.
- Omit the parameter or pass an empty value → default set. Opt-in tools (such as watchlists) stay off unless requested, which keeps the tool list smaller.
- Pass `all` → scope-allowed default tools plus every opt-in catalogue tool (platform helpers, `get_source_by_id`, `get_top_topics`, `get_story_stats`, and the rest). Scope-gated search tools still require the matching permission.
- Unknown names are dropped. If every name is unknown, the default set is used.

| Profile | Tools |
|---------|-------|
| `research` | `search_news_articles`, `search_news_stories`, `search_story_history`, `search_vector_news`, `summarize_news`, `search_journalists`, `search_sources`, `search_people`, `search_companies`, `search_topics`, the five stats tools, `get_top_topics`, `get_source_by_id`, `get_api_access`. Not Wikipedia, and not the company / person / location shortcuts. |
| `monitoring` | All monitor tools (including `create_monitor` / `update_monitor`) plus every Signal Insights tool. |
| `platform` | `watchlists`, `create_watchlist`, `update_watchlist`, `source_groups`, `create_source_group`, `update_source_group`, `contact_points`, `article_refresh`, `get_api_access`. |
| `minimal` | `search_news_articles`, the five stats tools, `get_api_access`. |
| `social` | The five social tools your organization can use, plus `get_api_access`. |

`get_story_stats` is not in any profile. Request it by name. Requires the `CLUSTERS` scope.

---

### Tools

Availability:

- **Default** — registered when `?tools=` is omitted (and the key has the listed scope, if any).
- **Scope** — registered only when the key has that permission.
- **Opt-in** — omitted from the default set. Request by name, profile, or `?tools=all`. Registration is not the same as API access.
- **Social** — registered by default only when your organization has that social source.

#### Search

| Tool | Availability | Description |
|------|--------------|-------------|
| `search_news_articles` | Default | Keyword and filter search over individual articles, including Boolean queries. |
| `search_news_stories` | Scope: `CLUSTERS` | Clustered headlines that group related articles into one narrative. |
| `search_story_history` | Scope: `CLUSTERS` | Timestamped snapshots of how a story cluster changed. |
| `search_vector_news` | Scope: `VECTOR_SEARCH_NEWS` | Semantic search over recent articles. |
| `summarize_news` | Scope: `SEARCH_SUMMARY` | AI summary of matching articles, with citations. |
| `search_journalists` | Scope: `JOURNALISTS` | Journalist and reporter profiles. |
| `search_sources` | Scope: `SOURCES` | News publications and outlets. |
| `search_people` | Scope: `PEOPLE` | Public-figure profiles. |
| `search_companies` | Scope: `COMPANIES` | Company profiles (domain, ticker, industry). |
| `search_topics` | Scope: `TOPICS` | Perigon topic taxonomy for exact topic filters. |
| `search_wikipedia` | Scope: `WIKIPEDIA` | Keyword search of Wikipedia pages. |
| `search_vector_wikipedia` | Scope: `VECTOR_SEARCH_WIKIPEDIA` | Semantic search of Wikipedia pages. |

#### Shortcuts

Each tool looks up an entity, then searches recent articles about it.

| Tool | Availability | Description |
|------|--------------|-------------|
| `get_company_news` | Scope: `COMPANIES` | Recent articles about a company looked up by name. |
| `get_person_news` | Scope: `PEOPLE` | Recent articles about a person looked up by name. |
| `get_location_news` | Scope: `LOCATIONS` | Recent articles for a city, state, or country. |

#### Social

Registered by default when your organization has access to the listed social source (shown by `get_api_access`). Read-only: these tools cannot publish posts or access private messages.

| Tool | Availability | Description |
|------|--------------|-------------|
| `search_x_posts` | Social: `X` | Public X posts, with X query operators. |
| `search_reddit_posts` | Social: `REDDIT` | Reddit posts, optionally in one subreddit. |
| `search_linkedin_posts` | Social: `LINKEDIN` | LinkedIn keyword search with Boolean operators. |
| `get_linkedin_person_activity` | Social: `LINKEDIN` | Posts, comments, or reactions from a supplied LinkedIn profile URL. |
| `get_linkedin_company_posts` | Social: `LINKEDIN` | Posts from a supplied LinkedIn company page URL. |
| `search_instagram_posts` | Social: `INSTAGRAM` | Public Instagram posts and reels by keyword (captions, transcripts, on-screen text, hashtags). |
| `search_tiktok_posts` | Social: `TIKTOK` | Public TikTok videos and photo posts by keyword (captions, transcripts, on-screen text, hashtags). |
| `search_podcast_episodes` | Social: `PODCAST` | Podcast episodes by transcript, title, or description (summaries and highlights, not full transcripts). |
| `search_youtube_videos` | Social: `YOUTUBE` | YouTube videos or Shorts (no transcripts; Shorts return compact metadata only). |
| `get_youtube_channel_videos` | Social: `YOUTUBE` | Chronological or popular uploads from a specific YouTube channel by handle or channel ID. |

#### Stats

Always on for any valid key. Prefer these over counting search results by hand.

| Tool | Availability | Description |
|------|--------------|-------------|
| `get_avg_sentiment` | Default | Average sentiment (positive / negative / neutral) bucketed over time. |
| `get_article_counts` | Default | Article publication volume bucketed over time. |
| `get_top_entities` | Default | Most-mentioned topics, people, companies, cities, journalists, or sources. |
| `get_top_people` | Default | People whose coverage is spiking versus a baseline. |
| `get_top_companies` | Default | Companies whose coverage is spiking versus a baseline. |

#### Access

| Tool | Availability | Description |
|------|--------------|-------------|
| `render_research_view` | Default | Render retrieved evidence as interactive timelines, journalist cards, share-of-voice bars, trends, story clusters and geographic distributions. Included in the research profile. |
| `get_api_access` | Default | This key's scopes, organization, credit balance or request quota, and entitlement behavior. Does not count against credits or quota. Call once per session, or after a 403. |

#### Monitors

All monitor tools are available by default. `create_monitor`, `update_monitor`, and `set_monitor_status` need [write access](#write-access).

| Tool | Availability | Description |
|------|--------------|-------------|
| `list_monitors` | Default | List and filter monitors by UUID, name, status, or EVENT / MENTIONS / TOPIC. Pass `status: ["ACTIVE"]` for an interactive list with monitor images, latest activity, and update dates. |
| `get_monitor` | Default | Full monitor configuration. |
| `get_monitor_events` | Default | Structured events from EVENT and MENTIONS monitors. |
| `get_monitor_newsletters` | Default | Scheduled briefings, typically from TOPIC monitors. |
| `get_monitor_summaries` | Default | Rolling AI-generated monitor summary history. |
| `set_monitor_status` | Default | Activate, pause, or archive a monitor. Archiving cannot be reversed through the public API. |
| `create_monitor` | Default | Create a DRAFT or ACTIVE monitor. Defaults to DRAFT. Tracks news and, for organizations with social access, X, Reddit, LinkedIn, Instagram, TikTok, Podcasts, or YouTube. |
| `update_monitor` | Default | Partial update; omitted fields are preserved. |

EVENT and MENTIONS monitors need a `dataSchema` field named `eventType` (STRING or ENUM, required, not nullable) that names each event's category. If you omit it, the server adds a required STRING `eventType`. If you include it, the server marks it required and non-nullable. Any other type is rejected before the request is sent.

`schedulePolicy` hours and days are wall-clock times in `timezoneId`, matching Delivery settings in the Perigon product. The public API stores those intervals in UTC; this server converts on read and write. A daily 3:00 AM America/Chicago briefing is returned and accepted as `hour: 3`, not `hour: 8`. `get_monitor` also includes a human-readable `Schedule:` line. Monthly schedules preserve configured `daysOfMonth` (including day 31). Complex monitors with more than 24 intervals fall back to a lossy weekly conversion on read so returned schedules remain updatable through MCP; writes that would exceed 24 intervals after conversion are rejected instead of approximated.

#### Platform

All of these are opt-in. `get_source_by_id` and `get_top_topics` are also in `research`. `get_story_stats` is name-only. The create and update tools need [write access](#write-access).

| Tool | Availability | Description |
|------|--------------|-------------|
| `get_source_by_id` | Opt-in | One news source by exact ID or domain. |
| `get_top_topics` | Opt-in | Topics whose coverage is spiking versus a baseline. |
| `get_story_stats` | Opt-in; Scope: `CLUSTERS` | Story-level publication volume or velocity over time. |
| `watchlists` | Opt-in | List, get, or resolve organization watchlists. |
| `create_watchlist` / `update_watchlist` | Opt-in | Create or partially update a watchlist. |
| `source_groups` | Opt-in | List, get, or resolve custom source-group bundles. |
| `create_source_group` / `update_source_group` | Opt-in | Create or partially update a source group. |
| `contact_points` | Opt-in | List or get monitor notification channels (email / webhook). |
| `article_refresh` | Opt-in | Check a refresh job or peek cached data for up to 100 article IDs. Read-only. |

#### Signal Insights

Registered for every session unless `?tools=` excludes them.

The `monitoring` profile includes this set. There is no Signal Insights-only profile; pass the tool names if you want only these.

| Tool | Availability | Description |
|------|--------------|-------------|
| `signal_insights_create_workspace` | Default | Create a workspace. Call once at the start of a conversation. |
| `signal_insights_search_signals` | Default | Search signals by name or objective. |
| `signal_insights_read_signal` | Default | Signal metadata (classification, schema or newsletter counts). |
| `signal_insights_list_newsletters` | Default | Newsletter titles and excerpts for a TOPIC signal. |
| `signal_insights_read_newsletter` | Default | Full newsletter content as markdown. |
| `signal_insights_export_events` | Default | Export EVENT / MENTIONS events into your workspace. Returns a preview and file path. |
| `signal_insights_execute_code` | Default | Run Python analysis in your workspace (pandas, numpy, matplotlib). |
| `signal_insights_preview_chart` | Default | Render charts in the interactive chart viewer. |
| `signal_insights_shell` | Default | Run shell commands in your workspace. |
| `signal_insights_list_files` | Default | List files in the workspace. |
| `signal_insights_read_file` | Default | Read a workspace file. |
| `signal_insights_write_file` | Default | Write a workspace file. |
| `signal_insights_grep` | Default | Regex search over file contents. |
| `signal_insights_str_replace` | Default | Find and replace a string in a file. |

---

### Prompts and resources

Hosts that support MCP prompts can invoke these playbooks:

- `entity_deep_dive`
- `narrative_trace`
- `coverage_trend`
- `journalist_beat_profile`
- `competitive_landscape`
- `spike_explainer`

On-demand reference resources:

- `perigon://reference/fields` — response field semantics
- `perigon://reference/chaining` — cross-endpoint research playbooks
- `perigon://reference/entitlements` — this session's scope-to-behavior map
- `perigon://reference/charts` — Signal Insights chart formatting rules

MCP Apps viewers use versioned resource URIs. The previous URIs remain readable for clients with cached tool definitions.

- `ui://perigon/results-viewer/v2.html` — search results
- `ui://perigon/research/v2.html` — available with `render_research_view` or `list_monitors`
- `ui://signal-insights/chart-viewer/v2.html` — charts when Signal Insights is active
- `ui://signal-insights/export-viewer/v2.html` — exports when Signal Insights is active

---

### Monitors Insights workflow

1. Call `signal_insights_create_workspace` once at the start of a conversation.
2. Pass the returned workspace ID to every later analysis tool.
3. Durable files live under `artifacts/` (exports and query results go there automatically). Put user-facing deliverables in `artifacts/output/`. File and shell tools can write elsewhere in the workspace, but only `artifacts/` is backed by persistent storage.
4. After a sandbox restart, the workspace ID stays valid. The Jupyter kernel and in-memory Python state reset; files under `artifacts/` remain. Other workspace paths may be empty on a fresh sandbox.

---

### Prompting tips

Give the model the current date (or a date tool). Some models otherwise treat their knowledge cutoff as "today" and fetch stale news.

Examples:

- Top 5 political headlines in the United States from today.
- Latest tech news from California this week.
- Find journalists covering renewable energy, then show their recent articles.
- Search for Tesla, then find recent stories about them.
- List my active event monitors and show the latest events from one of them.
- Create a draft monitor for executive departures in semiconductors.

---

### ChatGPT plugin skills

Workflow instructions for OpenAI’s plugin format live under [`skills/`](./skills/). Each skill is a folder with a **`SKILL.md`** file (YAML `name` + `description`, then procedure)—see [Skills](https://developers.openai.com/plugins/concepts/skills) and [Build skills](https://developers.openai.com/plugins/build/skills).

| Skill | Directory | Trigger |
|-------|-----------|---------|
| News research | [`skills/news-research/`](./skills/news-research/) | Headlines, entities, trends, journalists, cited briefings |
| Monitor Insights | [`skills/monitor-insights/`](./skills/monitor-insights/) | Monitors, events, newsletters, Signal Insights analysis |

Point the plugin manifest at `"skills": "./skills/"`. You can import skills from the deployed MCP server via **Scan Tools** in the submission portal, or ship this directory in the plugin package.

---

### MCP Registry

Registry name: `io.github.goperigon/perigon-mcp-server`.

[`server.json`](./server.json) is the source of truth. A published version is immutable. Bump `version` in `server.json` and republish after any listing change.

---

### Local development

This repo uses [Bun](https://bun.sh/). Copy [`.dev.vars.example`](./.dev.vars.example) to `.dev.vars` (gitignored) and fill in values.

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | Yes | Must be set for the worker to start; any non-empty value works. A real key is only needed for playground chat (`/v1/api/chat`). |
| `PERIGON_API_KEY` | Optional | Used by the smoke tests and `scripts/capture-research-preview.ts`. The playground uses your Perigon sign-in instead. |
| `PERIGON_API_URL` | Optional | Perigon API base URL. Defaults in [`wrangler.jsonc`](./wrangler.jsonc) for local dev. |
| `PERIGON_APP_URL` | Optional | App base URL for the OAuth consent page linked from discovery metadata. |
| `MCP_PUBLIC_URL` | Optional | Public MCP origin used in OAuth metadata (defaults to local dev URL). |

The dev server binds to `local-mcp.perigon.io` (see [`vite.config.ts`](./vite.config.ts)). Add this line to `/etc/hosts` so that hostname resolves on your machine:

```txt
127.0.0.1 local-mcp.perigon.io
```

```zsh
bun i
bun dev
bun test
```

`bun dev` serves the MCP worker and the playground at `https://local-mcp.perigon.io:5173`.

---

### Contributing and maintainers

Open a GitHub issue or pull request for bugs, missing tools, or use cases. Someone at Perigon will review it.

Report security issues privately. See [SECURITY.md](./SECURITY.md). Do not open a public issue.

Maintained by the Perigon team.

---

### License

[Apache-2.0](./LICENSE)

### Interactive research views

`render_research_view` is available by default and in the research profile. Fetch evidence first, then render a timeline, journalist cards, share-of-voice bars, trend series, story clusters or geographic bars. The view filters and sorts up to 200 supplied rows without additional API requests. All results also include a text fallback. PR research, competitive intelligence, market research and media-analysis skills are bundled in the marketplace package.

All four MCP Apps widgets declare `https://mcp.perigon.io` as their app domain. They receive data from the host and request no fetch or XHR connections. The research and results viewers load images only from the dedicated origins in `worker/mcp/apps/widget-policy.ts`. They keep publisher links and use fallback layouts for other images. The chart viewer loads a pinned, integrity-checked ECharts bundle from jsDelivr. The export viewer uses no external assets.

Run `bun test test/unit/mcp/widget-scan.test.ts` to exercise discovery, widget reads and representative tool calls with local fixtures. After deployment, verify the staged OAuth connection on the marketplace URL with `?tools=all`, rescan, and confirm that `render_research_view` can display a chart in ChatGPT before going live.

To preview your active monitors locally, run `bun run scripts/capture-research-preview.ts --include-monitors`, import `.local/research-preview-private.json` in the preview, and select **Active monitors**. This optional snapshot contains your authenticated monitor data and should stay local.
