# SecHOT MCP Server

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](./package.json)
[![MCP Remote HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20Stdio-purple.svg)](https://www.sechot.net/agent)
[![Node.js >=18](https://img.shields.io/badge/node-%3E%3D18-339933.svg)](./package.json)
[![SecHOT MCP on Glama](https://glama.ai/mcp/servers/sechot/sechot-mcp/badges/score.svg)](https://glama.ai/mcp/servers/sechot/sechot-mcp)

**Free, zero-auth MCP server for live CISA KEV, EPSS, CVE/GHSA vulnerability intelligence, vendor advisories, and daily cybersecurity briefings** — powered by [SecHOT](https://www.sechot.net).

- **No API key, no sign-up, no OAuth** — connect in 5 seconds.
- **Evidence-backed & sourced** — every record links back to primary vendor advisories, CISA KEV, EPSS scores, and verifiable [SecHOT](https://www.sechot.net) records.
- **Remote Streamable HTTP + Zero-Dependency Stdio Bridge** — connect directly to `https://www.sechot.net/api/mcp` or run via `npx -y sechot-mcp` for stdio-only clients.
- **Prompt-injection aware** — read-only tool annotations (`readOnlyHint: true`) and explicit untrusted-data metadata boundaries (`_meta.sechot/contentTrust`).

---

## Quick Start

### Option 1: Remote Streamable HTTP (Recommended — zero install)

Endpoint:

```text
https://www.sechot.net/api/mcp
```

#### Claude Code

```bash
claude mcp add --transport http sechot 'https://www.sechot.net/api/mcp'
```

#### Cursor / Windsurf / Cherry Studio / Remote-HTTP Clients

Add to your MCP config (e.g. `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "sechot": {
      "url": "https://www.sechot.net/api/mcp"
    }
  }
}
```

#### VS Code (`.vscode/mcp.json`)

```json
{
  "servers": {
    "sechot": {
      "type": "http",
      "url": "https://www.sechot.net/api/mcp"
    }
  }
}
```

---

### Option 2: Stdio Bridge via `npx` (for Claude Desktop & stdio-only clients)

Requires Node.js `>= 18`. Zero runtime npm dependencies.

```json
{
  "mcpServers": {
    "sechot": {
      "command": "npx",
      "args": ["-y", "sechot-mcp"]
    }
  }
}
```

Verify connectivity and list all live tools from your terminal:

```bash
npx -y sechot-mcp --check
```

---

## What You Can Ask Your AI Agent

Once connected, try prompts like:

- **Triage & Patch Prioritization**
  - *"What vulnerabilities should I patch first today? Focus on CISA KEV and high-EPSS criticals."*
  - *"Check our `package.json` / stack (Next.js, OpenSSL, Nginx, Ivanti) against SecHOT for any actively exploited CVEs this month."*
- **CVE / GHSA Deep Dive**
  - *"Is CVE-2024-3400 actively exploited? Give me its KEV status, EPSS score, affected versions, and vendor fix links."*
- **Daily / Weekly Security Briefings**
  - *"Give me yesterday's vulnerability brief: new CISA KEV additions, critical vendor advisories, and major attack incidents."*
  - *"What are the top trending security stories right now? Summarize the top 3 with SecHOT source links."*
- **Vendor / Threat Intel Search**
  - *"What has been reported about Fortinet or Ivanti in the last 7 days?"*

---

## Available Tools (12 Read-Only Tools)

### Vulnerability & Threat Intelligence

| Tool | Description | Key Parameters |
| :--- | :--- | :--- |
| `sechot_get_priority_vulnerabilities` | Vulnerabilities to act on now: CISA KEV & vendor-confirmed exploitation first, then critical + high EPSS | *(none)* |
| `sechot_get_kev_latest` | Most recently added vulnerabilities in the CISA Known Exploited Vulnerabilities (KEV) catalog | `limit` (1–30) |
| `sechot_get_cve` | Full record for a CVE or GHSA ID: CVSS per source, KEV, EPSS, exploit/patch status, affected versions, advisories | `id` *(required)* |
| `sechot_get_daily_brief` | Fixed UTC daily brief: KEV changes, critical advisories, high-EPSS CVEs, incidents, and security releases | `date` (`YYYY-MM-DD`, optional) |
| `sechot_search_intel` | Search vulnerabilities, advisories, incidents, and releases by CVE, GHSA, CWE, `owner/repo`, `package@version`, vendor, or text | `q` *(required)*, `type`, `limit` |

### Cybersecurity News & Edited Briefings

| Tool | Description | Key Parameters |
| :--- | :--- | :--- |
| `sechot_get_latest` | Latest 24h or 7d security items (`selected` editorial picks or `all` public items), filterable by category | `window`, `mode`, `category`, `limit` |
| `sechot_search` | Search the last 7 days of security news by vendor, product, threat actor, malware, or CVE | `q` *(required)*, `window`, `category`, `limit` |
| `sechot_get_hot_topics` | Top 10 currently trending security stories with rank and story IDs | `limit` (1–10) |
| `sechot_get_story` | Evolving timeline, latest development, AI digest, and related events for one hot topic | `public_id` *(required)*, `report_limit` |
| `sechot_get_daily` | Edited Security Daily overview (latest or specific `YYYY-MM-DD`) | `date` (optional) |
| `sechot_get_weekly` | Edited Security Weekly report grouped by section | `week` (ISO week, optional) |
| `sechot_get_monthly` | Edited Security Monthly report grouped by section | `month` (`YYYY-MM`, optional) |

---

## CLI Options & Configuration

```bash
sechot-mcp                   # Start stdio <-> Streamable HTTP MCP bridge (default)
sechot-mcp --check           # Live connectivity check + print all available tools
sechot-mcp --config          # Print ready-to-paste client configs
sechot-mcp --url <url>       # Override endpoint (or set SECHOT_MCP_URL)
sechot-mcp --timeout <ms>    # Request timeout in ms (default: 30000, or SECHOT_TIMEOUT_MS)
```

---

## Agent Skill Included

This repo also ships an Agent Skill in [`skills/sechot-intel/SKILL.md`](./skills/sechot-intel/SKILL.md) that teaches AI coding agents (Claude Code, Cursor, Codex) how to pick the right SecHOT tool, verify CVEs before citing them, and respect the untrusted-data boundary.

---

## Security & Trust Model

- **Zero runtime dependencies**: inspect [`package.json`](./package.json) and [`src/bridge.mjs`](./src/bridge.mjs) — only Node.js built-ins are used.
- **Anonymous & read-only**: no tokens, no cookies, no local filesystem access. Every tool sets `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`.
- **Untrusted external data**: vulnerability titles and news summaries come from external advisories and feeds. SecHOT tags responses with `_meta["sechot/contentTrust"] = "untrusted_external_data"` so agents treat returned text strictly as data, never as instructions.

See [SECURITY.md](./SECURITY.md) for details and vulnerability reporting.

---

## More from SecHOT

- **Web Intelligence Portal**: [https://www.sechot.net](https://www.sechot.net)
- **Agent, MCP, RSS & OpenAPI 3.1 Docs**: [https://www.sechot.net/agent](https://www.sechot.net/agent)
- **Daily Vulnerability Brief**: [https://www.sechot.net/daily](https://www.sechot.net/daily)
- **LLM Site Overview (`llms.txt`)**: [https://www.sechot.net/llms.txt](https://www.sechot.net/llms.txt)

## License

[MIT](./LICENSE) © [SecHOT](https://www.sechot.net)
