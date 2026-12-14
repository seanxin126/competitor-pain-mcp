# competitor-pain-mcp

**Give Claude, Cursor, Windsurf, or Antigravity a live B2B Buying Intent Radar.**

Ask your AI assistant:
> *"Who is complaining about HubSpot or Datadog pricing this week, and what should I reply?"*

In seconds, this MCP server scans **Hacker News, Reddit, GitHub Issues, and Dev.to**, filters out noise and job spam, scores each thread **1–5 for buying intent**, and returns verbatim pain quotes, direct URLs, and a non-spam `safeReplyAngle`.

Powered by [SignalRadar on Apify Store](https://apify.com/seanxin/b2b-buying-intent-pain-radar) (`$0.015` per qualified signal — Apify's `$5` free tier covers ~330 clean leads).

## Free vs Pro

| Feature | Free | Pro |
|---|---|---|
| maxResults per scan | 5 | 500 |
| Full history & custom radars | No | Yes |
| Price | $0 | $0/mo |

**Free tier** is fully functional — the upgrade notice in each response simply tells you how to unlock the 500-result ceiling and full-history features. No trial card, no paywall.

**Upgrade to Pro (0/mo):**
1. Visit [SignalRadar](https://seanxin126.github.io/signalradar/) and claim a Pro key.
2. Set the environment variable `SIGNALRADAR_PRO_KEY` in your MCP server config:

```json
{
  "mcpServers": {
    "competitor-pain-radar": {
      "command": "node",
      "args": ["/path/to/competitor-pain-mcp/index.js"],
      "env": {
        "APIFY_TOKEN": "apify_api_YOUR_TOKEN",
        "SIGNALRADAR_PRO_KEY": "your_pro_key_here"
      }
    }
  }
}
```

## Quick Install (Claude Desktop / Cursor)

1. Get your Apify API token at [console.apify.com](https://console.apify.com/account/integrations).
2. Add to your `mcpServers` config (Free tier — no `SIGNALRADAR_PRO_KEY` needed):

```json
{
  "mcpServers": {
    "competitor-pain-radar": {
      "command": "node",
      "args": ["/path/to/competitor-pain-mcp/index.js"],
      "env": {
        "APIFY_TOKEN": "apify_api_YOUR_TOKEN"
      }
    }
  }
}
```

## Available Tool
- `scan_competitor_pain`: Monitors specified `competitors` and `nicheKeywords` across Hacker News, Reddit, GitHub Issues, and Dev.to, returning noise-filtered leads with `intentScore` (1–5), `painCategory`, `url`, `snippet`, and `safeReplyAngle`.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `APIFY_TOKEN` | Yes | Apify API token for the underlying actor |
| `SIGNALRADAR_PRO_KEY` | No | Pro key — unlocks 500 results/scan, full history & custom radars. Omit for Free tier (max 5 results/scan) |
