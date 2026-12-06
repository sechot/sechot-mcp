# Contributing to `sechot-mcp`

Contributions that improve client compatibility, documentation, examples, or test coverage are welcome.

## Local Development

Requirements: Node.js `>= 18`.

```bash
git clone https://github.com/sechot/sechot-mcp.git
cd sechot-mcp
npm test
npm run check
```

## Guidelines

- Keep runtime dependencies at **zero** (`dependencies: {}`).
- Never log non-JSON-RPC output to `stdout`; all diagnostics belong on `stderr`.
- Keep PRs focused and include tests for protocol/transport changes in `test/`.
