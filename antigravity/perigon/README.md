# Perigon Plugin for Antigravity

Official Perigon MCP plugin for researchers, analysts, and PR teams: search global news and social posts, research entities and journalists, manage news monitors, and analyze coverage trends with bundled skills.

## What's included

- **MCP Server (`perigon`)**: Connects via Streamable HTTP to `https://mcp.perigon.io/v1/mcp?tools=all` (OAuth 2.1 + PKCE sign-in, or Bearer API key).
- **Skills**:
  - `perigon-news-research`: Global news, entity resolution, journalist research, and social search across X, Reddit, LinkedIn, Instagram, TikTok, Podcasts, and YouTube.
  - `perigon-monitor-insights`: Monitor inspection, lifecycle management, and Signal Insights analysis.
  - `perigon-market-research`: Story clusters, market developments, and geographic coverage views.
  - `perigon-competitive-intelligence`: Competitor comparisons and share-of-voice analysis.
  - `perigon-pr-research`: Journalist beat discovery and PR coverage timelines.
  - `perigon-media-analysis`: Article volume, sentiment breakdowns, and coverage trend views.

## Local testing in Antigravity

Copy or symlink `antigravity/perigon` into `~/.gemini/config/plugins/perigon` (or `.agents/plugins/perigon` in a workspace), then authenticate with your Perigon account when prompted by Antigravity.

## Documentation & Support

- Docs: https://perigon.io/docs/api/mcp
- Contact & Support: https://perigon.io/contact
- Source: https://github.com/goperigon/perigon-mcp-server
