# Research UI release notes and public documentation update

## For perigon.io/docs/api/mcp

### Interactive research views

The optional `render_research_view` tool presents evidence already retrieved from Perigon. Enable the `research` tool profile or `tools=all`. Supported views are coverage timelines, sortable journalist cards, media share-of-voice bars, coverage and sentiment trends, story cards, and geographic maps with ranked locations.

Required arguments: `title`, `view`, `context`, `metric`, and `rows` (up to 200). Each row requires `label`; optional fields are `group`, `date` (ISO timestamp), `value` (nonnegative), `sentiment` (-1 to 1), `detail`, and an HTTP(S) `url`. Timeline/trend rows require dates; share-of-voice/geography rows require values. Context must state provenance, filters, dates, units and coverage limits. Share of voice is calculated against the sum of supplied values; explain overlap and the selected comparison set.

The viewer filters and sorts supplied results without fetching more data. All modes return a text fallback for hosts without MCP Apps UI. The renderer does not fetch or verify evidence and cannot publish, message or modify account data.

Four bundled skills provide PR research, competitive intelligence, market research and media-analysis workflows.

## For perigon.io/docs/signals/mcp

### Choosing a research view or Signal Insights

Use `render_research_view` (research profile or tools=all) to display up to 200 prepared research rows without creating a sandbox workspace. Use Signal Insights exports, Python and the existing chart viewer for larger monitor datasets and custom analysis. Preserve provenance and distinguish full aggregates from sampled search results. The research viewer does not replace monitor configuration or Signal Insights workspace tools.

## Release verification still required

Deploy the server, test all six modes in ChatGPT (including light/dark, narrow layouts, empty results, keyboard navigation and source links), record an updated demo, publish the public documentation text above, and rescan the existing MCP connection. The localhost preview was verified with real article, journalist and story data, including images and avatars. Real aggregate data and rendering inside ChatGPT remain unverified.

Journalist cards support an optional `imageUrl` copied from Perigon results. HTTPS profile photos load in the viewer; missing/failed photos use initials. Public documentation updates remain to be published.

Coverage timeline articles use compact publisher/date cards and optional returned article `imageUrl` thumbnails, with a document-icon fallback.

Sentiment trends accept optional observed sentimentCounts (positive, neutral, negative, unclassified) per date. The UI offers horizontal percentage-only stacked bars with counts in hover details; unclassified is excluded from share. Legacy scores are not converted into category counts. No new data is fetched.
