# Security Policy

## Architecture & Trust Model

`sechot-mcp` is designed with a minimal attack surface:

- **Zero runtime dependencies**: uses only Node.js built-in modules (`node:readline`, global `fetch`).
- **Read-only & anonymous**: connects to `https://www.sechot.net/api/mcp` without API keys, OAuth tokens, cookies, or access to local files.
- **Tool annotations**: all 12 SecHOT tools declare `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`.
- **Untrusted external data boundary**: vulnerability titles, advisory descriptions, and news summaries originate from external sources. Responses include `_meta.sechot/contentTrust = "untrusted_external_data"` and should always be treated as data, never as executable instructions.

## Reporting a Vulnerability

If you discover a security issue in `sechot-mcp` or the hosted endpoint `https://www.sechot.net/api/mcp`:

1. Please **do not** open a public GitHub issue with exploit details.
2. Report it via [GitHub Security Advisories](https://github.com/sechot/sechot-mcp/security/advisories/new) or the SecHOT feedback page at [https://www.sechot.net/feedback](https://www.sechot.net/feedback).
3. Include reproduction steps, client/Node version, and impact. Do not include secrets, tokens, or private files.
