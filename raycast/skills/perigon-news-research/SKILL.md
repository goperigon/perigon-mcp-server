---
name: perigon-news-research
description: Search and analyze global news and public social posts with Perigon—articles, stories, entities, journalists, sentiment and volume trends, and sourced briefings. Use when the user asks for recent headlines, coverage of a company or person, narrative tracking, journalist beats, competitive news landscape, quantitative media trends, or discussions across X, Reddit, LinkedIn, Instagram, TikTok, Podcasts, or YouTube.
---

<!-- Generated from @goperigon/agent-knowledge. Do not edit by hand; run `bun run sync:skills`. -->

Use this skill for news and social research through the Perigon MCP server. The server enforces authentication, scopes, and quotas; this skill defines how to combine tools into reliable, cited answers.

## Session setup

1. Treat **today's date** (and the user's timezone if known) as the anchor for "recent," "this week," and "today." Do not assume the model cutoff is current.
2. Call `get_api_access` **once** at the start of a research session, and again after any **403** or unexpectedly empty or stripped field. Do not infer missing data as "none exists" until entitlements are checked.
3. When the host exposes MCP resources, read `perigon://reference/entitlements` after `get_api_access` if behavior is unclear. For multi-step entity work, read `perigon://reference/chaining`. For field semantics, read `perigon://reference/fields`.

## Core rules

- **Resolve names to IDs before filtering** when possible (`search_companies` → `companyId`, `search_people` → `wikidataId`, `search_sources` → `source`). Names collide; IDs do not.
- **Prefer stats tools** over counting search results manually. Pair `get_article_counts` with `get_avg_sentiment` using **identical filters** when the user asks about trends.
- **Cite sources.** When reporting facts from articles or social posts, include publication/author, title, date, and URL when returned. Do not invent articles, quotes, or URLs.
- **Do not mutate** monitors, watchlists, or source groups unless the user explicitly asks to create, update, or change status.
- If a tool is unavailable in the session, say so and offer what is available under the current scopes—do not silently skip steps.

## Filter transparency & user override

Default noise-hygiene filters (`showReprints=false`, `excludeLabel`, `excludeSourceGroup`, `excludeCategory`, dropping perennial names or NER collisions) apply to **open-ended research only** — **never** override explicit user filters or requests for *"all / raw / unfiltered / including press releases, reprints, or syndicators"*. Whenever you apply default exclusions or drop notable entities, state the exact filters/exclusions in a brief **Scope** line (e.g., *"Scope: last 90 days, original editorial only — excluded reprints, press releases, and `syndicatorsAndAggregators`; ask to re-run unfiltered"*).

# Entity Resolution and Unindexed-Entity Fallback

Use these principles whenever a user asks about a company, person, product, or niche topic. Treat this as an analyst mental model, not a rigid checklist—adapt to the prompt's specificity and skip unnecessary steps.

## Entity resolution and unindexed-entity fallback (4-tier ladder)

1. **Tier 1 — Resolved IDs (first choice when unambiguous — mandatory for common-word brands):**
   - Check `search_companies` → `companyId` (or `companyDomain`), `search_people` → `personWikidataId`, or `search_topics` → exact `topic` string.
   - IDs avoid name collisions and work across `search_news_articles`, `get_top_entities`, and `get_article_counts`.
   - **Never use bare keyword `q` for common-word brands** (e.g., `Target`, `Apple`, `Block`, `Gap`, `Coach`, `On`) — bare `"Target"` matches *"price target"* / *"sales target"* and wildly inflates counts. Also **never guess `companyDomain`** (Perigon often stores corporate domains like `corporate.walmart.com` / `corporate.target.com`, so guessed consumer domains return 0); always resolve `companyId` via `search_companies` first.
   - **Peer sanity check for entity-tagging gaps:** When comparing `companyId` counts across competitors, if a major unique-name brand's count looks anomalously low (e.g., an entity record missing an alias like `adidas AG`), cross-check with `q` / `title` and note the entity-tagging discrepancy rather than reporting a distorted ranking.
   - **Multi-vertical boilerplate hygiene:** When measuring corporate perception of tech/media giants (`Apple`, `Amazon`, `Google`, `Disney`), use `excludeCategory=["Sports"]` or `category=["Tech", "Business", "Finance"]` so streaming-guide boilerplate (*"How to watch on Apple TV+"*) does not skew rankings.
   - If multiple candidates match, disambiguate from the user's context (industry, domain, role) before asking.

2. **Tier 2 — Disambiguated Boolean `q` or `title` (when unindexed, newly launched, or not in the entity DB):**
   - Never stall or report "no data" just because `search_companies`, `search_people`, or `search_topics` returned nothing. Startups, private firms, emerging executives, products, and niche beats are often unindexed as entities even when extensively covered in news (for emerging/early-stage startups, pair `search_vector_news` + vertical `*TradePublications` using `title` funding/breakout terms like `raises OR funding OR valuation OR "Series A" OR "Series B" OR startup` and `sortBy="relevance"` + `get_article_counts` rather than relying on `companies` rankings alone).
   - Inspect `companies` rankings for short-acronym NER collisions (`SNAP` → `Snap Inc.`, `CISA` → unrelated lock maker, stock-photo credits like `Alamy`) and drop obvious false positives.
   - Wrap multi-word names in quotes (`"Acme Robotics"`).
   - For common or ambiguous words (e.g., `"Mercury"`, `"Island"`, `"Scale"`), pair the name with 2–4 **vertical-specific** domain anchors in `AND (... OR ...)` — e.g. `"Mercury" AND (banking OR fintech OR neobank)` or `"Island" AND ("enterprise browser" OR cybersecurity)`. Never put generic words like `funding`, `valuation`, or `company` inside the `OR` (they match unrelated phrases like *"Rhode Island funding"*).
   - Use `title` instead of `q` on `search_news_articles` or `get_top_entities` when you want coverage *primarily about* the entity rather than passing mentions.

3. **Tier 3 — Semantic / vector fallback (`search_vector_news`):**
   - When the user asks about a conceptual issue, trend, or emerging beat with no clean keyword or taxonomy match, retrieve semantically with `search_vector_news`, then collect `matchedAuthors`, `clusterId`, and `source.domain` for downstream hydration.

4. **Tier 4 — Platform-native social translation:**
   - Social tools do not take Perigon entity IDs. Translate the disambiguated concept into each platform's own syntax instead of copying a complex news Boolean string:
     - `search_tiktok_posts` / `search_instagram_posts`: short plain-text `keywords` array (OR-ed, no operators or quotes).
     - `search_linkedin_posts`: uppercase `AND`, `OR`, `NOT` (at most 5 operators), quoted phrases.
     - `search_x_posts`: X operators (`OR`, quotes, `lang:en`, `-is:retweet`, `from:handle`).
     - `search_youtube_videos`: short terms, quoted phrases, `OR`, `-term`, `intitle:` (no `AND` or parentheses).
     - `search_reddit_posts`: uppercase `AND`/`OR`/`NOT`, optional `subreddit` without `r/`.

## Noise hygiene & cross-country parity

- Keep `showReprints=false` by default so wire syndication does not distort counts or rankings.
- Exclude PR wire and sponsored noise with `excludeLabel=["Press Release", "Paid-news", "Non-news"]` when evaluating editorial coverage or journalist beats.
- When comparing domestic press across countries (e.g., France vs. UK), filter by `sourceCountry` (publisher country) rather than `country` (event location), and include **native-language terms** (e.g. `"nucléaire" OR "centrale nucléaire" OR EDF` for France) so English-only queries do not under-sample non-English media.
- Spot-check top keyword hits to verify true subject coverage and tighten with `excludeCategory`, `excludeTopic`, `language`, or `country` when needed.

# Journalist Pitching, Beat Intelligence, and Stakeholder Mapping

Approach journalist discovery like a senior PR strategist. The goal is a defensible, pitch-ready shortlist backed by actual recent coverage, outlet authority, and a concrete pitch hook.

## Core distinction: "based in" vs. "covers"

Always separate two different geographic questions (and combine them when both matter):

- **Covers a place or topic (who actively writes about it):** Rank by actual published articles using `get_top_entities` with `entity=["journalists", "sources"]`, scoped by topic/entity/keyword (`topic`, `companyId`, `personWikidataId`, or disambiguated `q`/`title`), geo filters (`country`, `state`, `city`), a recent window (typically 30–90 days), `showReprints=false`, and `excludeLabel=["Press Release", "Paid-news", "Non-news"]`. For sub-country coverage ("who has been writing about Austin"), geo-filter `get_top_entities` or `search_news_articles` and collect `matchedAuthors` journalist IDs, then hydrate with `search_journalists(journalistIds)`.
- **Based in a place (physically located there):** Filter journalist profiles directly via `search_journalists` with `locationCity`, `locationState`, `locationCounty`, or `locationCountry`. Levels AND together (pass only the narrowest level the user named) and require **exact casing** (`London`, `Austin`, `NY`, `us` — `london` returns 0).

## Journalist pitching — two-pass beat discovery

A high article count alone does not mean a journalist is the right pitch—syndicated aggregators and stock-ticker farms often lead raw volume:

1. **Two-pass beat discovery (defend against stock-spam & Yahoo Finance syndicators):**
   - By default for open-ended pitch lists, exclude syndicators with `excludeSourceGroup=["syndicatorsAndAggregators"]` (strips MarketBeat's clone network, `ainvest.com`, `simplywall.st`, `finance.yahoo.com`, `zerohedge.com`, `headtopics.com`, etc.; or fall back to `excludeSource=["finance.yahoo.com", "yahoo.com", "zerohedge.com"]`) and `excludeLabel=["Press Release", "Paid-news", "Non-news"]`.
   - For **B2B / executive pitching**, run **Pass 1** with the matching vertical `*TradePublications` `sourceGroup` (`aviationTradePublications`, `cybersecurityTradePublications`, `energyTradePublications`, `bankingTradePublications`) and **Pass 2** with `sourceGroup=["top100"]` (or unfiltered with `excludeSourceGroup=["syndicatorsAndAggregators"]`) for tier-1 business crossover.
   - For **general business/consumer beats**, run Pass 1 with `sourceGroup=["top100"]` (or `top25tech`) and Pass 2 unfiltered (keeping `excludeSourceGroup=["syndicatorsAndAggregators"]`) to surface premier niche outlets.
   - If the topic is conceptual or unindexed and keyword `q` is too noisy, use `search_vector_news` (with `size=30–50`) and aggregate `matchedAuthors` IDs.
   - Batch-hydrate top IDs in one `search_journalists(journalistIds=[...])` call to inspect `title`, `headline`, `topSources`, `topTopics`, `locations`, `avgMonthlyPosts`, and social handles. Scrutinize accounts with extreme `avgMonthlyPosts` (200+/mo often signals wire/ticker bots).

2. **Authority & pitch hook:**
   - Cross-check `topSources` via `search_sources` (`monthlyVisits`, `globalRank`) to balance tier-1 national/trade reach against high-relevance niche beat writers.
   - Pull 1–2 recent bylines per top candidate via `search_news_articles(journalistIds=[...])` so every recommendation cites a real recent article title/URL and explains *what angle* they covered.
   - **Single-journalist profile:** `search_journalists` → `id` → `search_news_articles(journalistIds)` → `get_top_entities(entity=["topics"], journalistId)`.

## Multi-stakeholder regional mapping

When mapping journalists, politicians, advocacy groups, and influencers shaping a regional issue (e.g., data center opposition in Virginia):
- Scope with `state` / `city` / `country` on `get_top_entities` so national roundups do not pull out-of-state officials into the regional ranking.
- Run a **separate pass for grassroots/advocacy groups** (using `q` with `coalition OR advocacy OR "residents group" OR environmental`, or `search_vector_news`) because hyperscalers and utilities crowd nonprofits out of `companies`.

## Guardrails

- Never fabricate email addresses or claim a journalist has no email when `email` is omitted (availability depends on org entitlements).
- State the exact time window and filters used in a brief **Scope** line.

## Ranking entities: most-mentioned vs. spiking

Separate two different analytical questions:

- **Most mentioned** ("who is most covered / dominates coverage / has the most share of voice in X?") → `get_top_entities`. One window (`from`/`to`), raw mention counts, no baseline. Passing mentions count, so heads of state and celebrities often top topical queries; present the result as "most mentioned", never "trending". Also the only tool for cities, journalists, and sources.
- **Volume & sentiment over time** → call `get_article_counts` and `get_avg_sentiment` with identical filters for a paired trend view.
- **Trending / surging / spiking** ("who is trending, suddenly in the news, or covered more than usual?") → `get_top_people` / `get_top_companies` (and `get_top_topics` when registered). Compares a current window against a baseline window.
- **Both** ("who is driving X coverage, and who is new?") → call both families with identical topic/category/q filters and report them as separate lists.

### Spike windows & thresholds
- Current window = the user's period (today → 1d, this week → 7d, this month → 30d).
- "Surging right now" → equal-length baseline immediately before current (`baselineTo=currentFrom`).
- "Unusual compared with normal" → baseline 4–10x current length with `normalizeByDay=true`.
- **Never set `from`/`to` on the spike tools.** They clip articles before windows apply and empty the baseline, inflating scores.
- **On the rise** (established entities gaining coverage): `minBaseline=5`. **Breaking / brand-new** names: `minBaseline=0` + `minCurrent` ≈ 3 (narrow 1d) to ≈ 10 (broad/multi-day).
- Request `size=25–50`, treat `spike_score < 1.1` as not trending, and always report `current_mentions` and `baseline_mentions` next to the score.

### Perennially covered names (default: leave them out)
Heads of state, mega-celebrities, and dominant companies are mentioned steadily across topics. Unless the user names them or asks for "all / major / well-known" names:
1. Query in breakout mode (equal-length baseline, `minBaseline=0`, `minCurrent` ≈ 3–10) with a ~1.5x cutoff.
2. Drop entries with large `baseline_mentions` (roughly 10+ on a narrow topic) and `spike_score < 2`.
3. Keep a perennial name only if it surged ≥2x *about the topic* (confirm via `search_news_articles` filtered to its ID + topic) and label it as a well-known name with a genuine topic-specific surge.
4. Briefly state what was left out and why so the user can ask to include them.
5. **Include perennial names** (no filtering, standard 1.1x cutoff, plus `minBaseline=5`) when the user names the entity or asks for "all / major / well-known" names.
6. Never try to filter an entity out using article filters — drop it from the returned list yourself.

### Explaining a spike
Take the returned `wikidataId` / company `id` → `search_news_articles` over the current window filtered to that entity → `summarize_news` to explain the cause.

# Creator, influencer, and podcast discovery

Social tools return **posts/episodes**, not pre-aggregated creator leaderboards. Deduplicate and aggregate by handle/author (evaluating observed engagement, follower scale when returned, and post consistency) and **never sum incomparable metrics across platforms**.

## Per-platform sampling and hygiene

- **TikTok (`search_tiktok_posts`) & Instagram (`search_instagram_posts`):**
  - Use plain-text `keywords` (no Boolean operators), ISO 3166-1 `country` + `language` (prevents short-acronym collisions like `GLP-1` vs. Portuguese `#GLP`), a recent `from`/`to` window, and `limit=50–100` when ranking creators.
  - For brand/influencer leaderboards, set `searchFields=["CAPTION", "HASHTAGS"]` (and `matchMode="EXACT_PHRASE"` for multi-word brands) so OCR from `ON_SCREEN_TEXT` does not inject unrelated viral videos. Use `excludeHandles` for brand-owned accounts, separate **Broadcast/News accounts** from **Independent Creators**, and segment **Paid/Sponsored (`#ad`, `#partner`) vs. Organic**.
  - Pair `sort="VIEWS"` / `"LIKES"` (highest recent engagement / breakout creators) with `sort="FOLLOWERS"` (largest-audience influencers).
- **YouTube (`search_youtube_videos`):**
  - By default for current opinion/creator questions, set `uploadDate` (`THIS_YEAR` / `THIS_MONTH` / `THIS_WEEK`) so old evergreen videos do not dominate `RELEVANCE`.
  - For brand-partner discovery, add `review OR "hands-on" OR unboxing`, pair `sort="RELEVANCE"` with `sort="POPULAR"`, and drop competitor/retailer/prank channels.
- **X (`search_x_posts`):**
  - Use `searchType="TOP"` (never put "viral" in `query`), `-giveaway -airdrop -"giving away" -"random winner" -is:retweet` + `since:YYYY-MM-DD` (avoid `min_likes:`; simplify to 2–3 tight quoted terms if 0 results). Drop remaining engagement-bait accounts and note X returns post engagement, not author follower counts.
- **Reddit (`search_reddit_posts`):**
  - Keep queries colloquial (avoid formal filler words like `corporate` / `announcement`). Target persona-native subreddits (`Parenting`, `Mommit`, etc.) alongside site-wide search.
- **LinkedIn (`search_linkedin_posts`):**
  - Keep `query` to **≤5 `AND`/`OR`/`NOT` operators** (split multi-region queries into compact calls); use `sortBy="RELEVANCE"` + optional `authorTitle`.
  - State platform limits honestly (roughly the last 30 days, no native region filter or follower sort) instead of padding or inventing names.
- **Podcasts (`search_podcast_episodes`):**
  - Deduplicate by **normalized podcast name + episode title** (collapses duplicate RSS `podcastId`s). For shows *"regularly"* covering a beat, paginate and verify recurring relevant episodes (≥2 per show).

## Post-to-creator rollup

- Never present 10 posts from 3 creators as 10 creators. Group by handle/profile and evaluate across **observed engagement**, **audience scale** (`followersCount` / `verified` when returned), and **topic consistency** (matching posts in window).
- For larger samples or multi-channel leaderboards, call `signal_insights_create_workspace` once to get a `workspaceId`, then use `signal_insights_execute_code` (Python/pandas) to deduplicate and rank cleanly.
- Remember TikTok and Instagram indices lag real time by a few hours, and `returned` is always a sample, never total platform volume.

# News-to-social bridging and social reach/share proxies

Connect earned news narratives to social pickup cleanly, check for true monitored volume first, and be completely transparent about what is measured vs. sampled.

## Bridging top news stories to social coverage

1. **Anchor on clustered news narratives first:**
   - Resolve the entity (using the unindexed-entity fallback if needed), then call `search_news_stories` with `sortBy="count"` (and `minSourceDiversity=0.2` where supported) to surface the top 5–8 clusters (`name`, `clusterId`, `uniqueCount`, `totalCount`, `uniqueSourcesCount`, `sourceDiversity`).
   - High `uniqueCount` with broad sources signals real earned pickup; high `totalCount` with low `uniqueCount` signals wire syndication.
2. **Distill crisp, distinguishing phrases per story:**
   - Never search social channels with a full headline or only a generic entity name. Distill 1–2 distinctive keyword phrases per story and translate into each enabled platform's native syntax.
3. **Compare earned news vs. observed social traction:**
   - Fan out in parallel across enabled social channels (`search_x_posts`, `search_reddit_posts`, `search_linkedin_posts`, `search_tiktok_posts`, `search_instagram_posts`, `search_youtube_videos`) and contrast **News Pickup** against **Observed Social Traction**.

## Cross-country press comparisons, reputational risks & local-to-national crossover

- **Cross-country coverage differences (e.g., France vs. UK):** Use `sourceCountry` (where the publisher is based) rather than `country` (where the event took place), and include **native-language terms** (e.g. `"nucléaire" OR "centrale nucléaire" OR EDF` for France) so English-only queries do not under-sample non-English media.
- **Local stories attracting national coverage:** Start with `search_news_stories(sortBy="count")`, exclude national product announcements, then verify **local-to-national crossover** by inspecting each candidate cluster's publisher mix via `get_top_entities(entity=["sources"], clusterId=[...])` (confirming both local/regional outlets and `top100` national outlets) and checking `search_story_history` / earliest articles.
- **Reputational risks, narrative shapers & consumer-brand backlash:** For brand-risk or mega-cap opinion-shaper queries (e.g. *"Waymo risks in Austin"*, *"who shapes opinion on Apple privacy"*), scope with `title` (not broad body `q`) plus `companyId` so passing mentions do not pull in unrelated competitor stories or perennial politicians/pundits. Separate domain executives/reporters/advocates from politicians in `people` and complement news with LinkedIn, YouTube (`uploadDate`), and Podcasts. For *corporate* announcements met with skepticism (e.g. sustainability/greenwashing), prefer `search_vector_news` + `search_news_articles(title=...)` + Reddit/X over `search_news_stories(sortBy="count")` (which floats macro policy clusters even when excluding `Politics`). For *"which consumer brands face backlash over `{issue}`"*, `get_top_entities(entity=["companies"])` often over-indexes on regulators, tech platforms, or NER collisions (`SNAP`, `Alamy`) — pair with `search_news_stories` / `search_vector_news` and brand-level sentiment (`get_avg_sentiment`).

## Social shares and regional social reach (sampled visible traction)

Perigon has no global share-counter API or true platform impressions/reach. Never fabricate or extrapolate global totals from a sample:

1. **Check for a saved social monitor first:** Call `signal_insights_search_signals` to see if the user already has an EVENT or MENTIONS monitor tracking the topic with social channels enabled; if so, call `signal_insights_create_workspace` once for a `workspaceId` and then `signal_insights_export_events` gives true monitored volume by `data.sourceChannel`.
2. **Otherwise, measure observed visible traction across sampled posts:** Search by article URL/domain or story phrases across enabled social channels (scoping TikTok/Instagram with ISO `country` for regional reach), compute **observed visible engagement** (summed views, likes, shares/reposts, comments per platform — never merged across platforms) and **combined unique-author follower potential** where returned (noting follower sum is an upper bound, not deduplicated impressions).
3. **Always label the measurement boundary:** Explicitly label the result as **sampled visible traction** (with exact window and platforms searched) — never total global shares or platform impressions.

## Social platform semantics and limits
- Social tools return **sampled posts/episodes**, not pre-aggregated creator leaderboards or population-level totals. Never quote `returned` as total platform volume, and never sum incomparable metrics across platforms.
- **X (`search_x_posts`):** Supports X operators (`lang:en`, `from:handle`, `since:YYYY-MM-DD`, `-is:retweet`). Use `searchType="TOP"` for higher-engagement posts (never add "viral" to `query`), exclude giveaway/airdrop spam, and avoid `min_likes:`. Returns post engagement, not author follower counts.
- **Reddit (`search_reddit_posts`):** Pass subreddit names without `r/`. Keep queries colloquial; no X operators.
- **LinkedIn (`search_linkedin_posts`):** Uppercase `AND`/`OR`/`NOT` with **at most 5 operators** per query. Covers roughly the last 30 days with no native region filter or follower sort. Never invent profile URLs.
- **TikTok (`search_tiktok_posts`) & Instagram (`search_instagram_posts`):** Plain-text `keywords` array (no Boolean operators), ISO `country` + `language`, optional `searchFields=["CAPTION", "HASHTAGS"]` and `excludeHandles`. Indices lag real time by a few hours.
- **YouTube (`search_youtube_videos`):** YouTube syntax (phrases, `OR`, `-term`, `intitle:`; no `AND` or parentheses). Set `uploadDate` (`THIS_YEAR` / `THIS_MONTH`) for current opinion/creator questions so evergreen videos do not dominate. No transcripts.
- **Podcasts (`search_podcast_episodes`):** Boolean/phrase/proximity/wildcard query over transcripts, titles, and descriptions. Returns summaries and matching highlights, not full transcripts. Deduplicate by **normalized podcast name + episode title** to collapse duplicate RSS feeds.
