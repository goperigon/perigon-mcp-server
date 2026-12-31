---
name: perigon-monitor-insights
description: List and inspect Perigon monitors, read events and briefings, and analyze monitor output with Signal Insights (export, Python, charts). Use when the user asks about their monitors, monitor events, newsletters, signal analysis, or charts from monitoring data.
---

<!-- Generated from @goperigon/agent-knowledge. Do not edit by hand; run `bun run sync:skills`. -->

Use this skill for **configured monitors** and **Signal Insights** analysis. News-wide search without a monitor belongs in the news-research skill.

## Session setup

1. Call `get_api_access` once per session (and after 403) to confirm monitor and insights access. Use only tools registered in the current session; documented monitor or Insights tools may be unavailable because of permissions or tool selection.
2. Call `signal_insights_create_workspace` **once** at the start of any conversation that will use export, code, shell, or file tools. Pass the returned workspace id to every subsequent Signal Insights tool.
3. For chart formatting rules, read MCP resource `perigon://reference/charts` before calling `signal_insights_preview_chart`.

## Monitor classifications

Monitors have a classificationType (distinct from the news `topic` taxonomy):

| Type | What it produces | Data tools |
|------|------------------|------------|
| EVENT | Structured realtime events with a user-defined schema (`dataSchema` with required `eventType`) | signal_insights_read_signal → signal_insights_export_events |
| MENTIONS | Structured mention events (entity/keyword coverage) | same as EVENT |
| TOPIC | Scheduled briefings / newsletters (prose, not event rows) | signal_insights_read_signal → signal_insights_list_newsletters → signal_insights_read_newsletter |

- signal_insights_export_events require EVENT or MENTIONS. TOPIC UUIDs will error.
- signal_insights_list_newsletters / signal_insights_read_newsletter require TOPIC. EVENT/MENTIONS UUIDs will error.
- Sandbox tools (signal_insights_execute_code, signal_insights_write_file, signal_insights_shell) are unrestricted regardless of monitor type.

## Monitor configuration and lifecycle
- **Configuration:** Each monitor has a `monitoringObjective`, news `query` filters, optional per-channel social queries (`xQuery`, `redditQuery`, `linkedInQuery`, `instagramQuery`, `tiktokQuery`, `podcastQuery`, `youtubeQuery`), optional `entityGroups` / watchlists, `dataSchema` (EVENT/MENTIONS), and `newsletterConfig` (TOPIC).
- **Schedule timezone:** `schedulePolicy` `hour` and `minute` are **wall-clock times in `timezoneId`**, matching Delivery settings in the product UI — never treat `hour` as UTC.
- **Lifecycle:** New monitors default to `DRAFT` unless activation is explicitly requested; valid transitions include `ACTIVE` and `STOPPED` (pauses processing). **`ARCHIVED` cannot be reversed** — always confirm before archiving.
- **Standard event source fields:** Monitor events expose `data.sourceChannel` (`NEWS`, `X`, `REDDIT`, `LINKEDIN`, etc.), `data.url`, `data.authorsByline`, and `data.content`.
- **Data integrity:** Never silently mix monitor event/briefing metrics with live news-index counts, social samples, or web search numbers in charts, tables, or headline metrics.

## Monitors (read and lifecycle)

1. `list_monitors` to discover monitors; filter by name, status, or type when the user specifies.
2. Use the returned monitor UUID, not its display name, for follow-up calls. `get_monitor` for full configuration before explaining what a monitor tracks.
3. By monitor type:
   - **EVENT / MENTIONS:** `get_monitor_events` for structured events, summaries, entities, and related articles.
   - **TOPIC:** `get_monitor_newsletters` for scheduled briefings; `get_monitor_summaries` for rolling AI summary history.
4. **Mutations:** Only call `set_monitor_status`, `create_monitor`, or `update_monitor` when the user explicitly requests a status change or new/updated monitor. Both `create_monitor` and `update_monitor` are available by default and in the monitoring profile. All three need an OAuth sign-in or an API key with write access; if they are missing, the connection is read-only, so tell the user that instead of retrying.

## Signal Insights analysis

1. `signal_insights_search_signals` → `signal_insights_read_signal` to pick a signal and read `classificationType` (**EVENT**, **MENTIONS**, or **TOPIC**).
2. Branch on classification:
   - **EVENT / MENTIONS:** `signal_insights_export_events` (structured query, not raw SQL) → `signal_insights_execute_code` (pandas) → optional `signal_insights_preview_chart` for visualization.
   - **TOPIC:** `signal_insights_list_newsletters` → `signal_insights_read_newsletter` for full markdown content.
3. Save user-facing deliverables under `artifacts/output/` in the workspace. Exports land under `artifacts/` automatically.
4. After a sandbox restart, the workspace id remains valid; Python kernel state resets but persisted files under `artifacts/` remain.

## File and shell tools

Use `signal_insights_list_files`, `signal_insights_read_file`, `signal_insights_write_file`, `signal_insights_grep`, `signal_insights_str_replace`, and `signal_insights_shell` only within the active workspace for analysis workflows. Do not treat workspace paths as public URLs.

## Output

- For monitor listings, show name, type, status, and id (uuid) the user can refer to later.
- For events and newsletters, summarize themes and cite linked articles when present.
- For analysis, show key numbers or chart takeaways and note filters, date range, and signal name.

## When to stop or ask

- Ask which monitor or signal if several match the description.
- Ask before create/update/archive monitor operations.
- Do not invent events, newsletter text, or chart data not returned by tools.
