#!/usr/bin/env node

import {
  DEFAULT_ENDPOINT,
  PACKAGE_VERSION,
  createHttpClient,
  startStdioBridge,
} from '../src/bridge.mjs';

function parseArgs(argv) {
  const opts = {
    mode: 'stdio',
    endpoint: process.env.SECHOT_MCP_URL || DEFAULT_ENDPOINT,
    timeoutMs: Number(process.env.SECHOT_TIMEOUT_MS || 30_000),
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h' || arg === 'help') {
      opts.mode = 'help';
    } else if (arg === '--version' || arg === '-v') {
      opts.mode = 'version';
    } else if (arg === '--check' || arg === 'check') {
      opts.mode = 'check';
    } else if (arg === '--config' || arg === 'config') {
      opts.mode = 'config';
    } else if (arg === '--url' && argv[i + 1]) {
      opts.endpoint = argv[++i];
    } else if (arg.startsWith('--url=')) {
      opts.endpoint = arg.slice('--url='.length);
    } else if (arg === '--timeout' && argv[i + 1]) {
      opts.timeoutMs = Number(argv[++i]);
    } else if (arg.startsWith('--timeout=')) {
      opts.timeoutMs = Number(arg.slice('--timeout='.length));
    }
  }

  return opts;
}

function printHelp() {
  process.stdout.write(`sechot-mcp v${PACKAGE_VERSION}
Zero-dependency MCP stdio bridge for SecHOT (https://www.sechot.net/agent)
Live CISA KEV, EPSS, CVE, vendor advisories, and cybersecurity intelligence.

Usage:
  sechot-mcp                   Start MCP stdio server (default)
  sechot-mcp --check           Verify live connection and list all available tools
  sechot-mcp --config          Print ready-to-paste MCP client configurations
  sechot-mcp --version         Show version
  sechot-mcp --help            Show this help

Options:
  --url <url>                  Override MCP endpoint (default: ${DEFAULT_ENDPOINT})
  --timeout <ms>               Request timeout in milliseconds (default: 30000)

Environment variables:
  SECHOT_MCP_URL               Same as --url
  SECHOT_TIMEOUT_MS            Same as --timeout

Tip: If your MCP client supports remote Streamable HTTP directly (Claude Code,
Cursor, Windsurf, Codex, Cherry Studio), you can connect with zero local install:
  ${DEFAULT_ENDPOINT}
`);
}

function printConfig(endpoint) {
  const remoteJson = JSON.stringify(
    {
      mcpServers: {
        sechot: {
          url: endpoint,
        },
      },
    },
    null,
    2
  );

  const stdioJson = JSON.stringify(
    {
      mcpServers: {
        sechot: {
          command: 'npx',
          args: ['-y', 'sechot-mcp'],
        },
      },
    },
    null,
    2
  );

  process.stdout.write(`# Claude Code (remote Streamable HTTP — recommended)
claude mcp add --transport http sechot '${endpoint}'

# Cursor / Windsurf / remote-HTTP clients
${remoteJson}

# Claude Desktop / stdio-only MCP clients
${stdioJson}
`);
}

async function runCheck(endpoint, timeoutMs) {
  const client = createHttpClient({ endpoint, timeoutMs });
  const started = Date.now();

  const initResponses = await client.send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'sechot-mcp-check', version: PACKAGE_VERSION },
    },
  });

  const init = initResponses[0];
  if (!init || init.error) {
    process.stderr.write(
      `FAILED to initialize SecHOT MCP at ${endpoint}\n${JSON.stringify(init || {}, null, 2)}\n`
    );
    process.exitCode = 1;
    return;
  }

  await client.send({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });

  const listResponses = await client.send({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  });

  const elapsed = Date.now() - started;
  const list = listResponses[0];
  if (!list || list.error) {
    process.stderr.write(
      `FAILED to list tools from ${endpoint}\n${JSON.stringify(list || {}, null, 2)}\n`
    );
    process.exitCode = 1;
    return;
  }

  const serverInfo = init.result?.serverInfo || {};
  const tools = list.result?.tools || [];

  process.stdout.write(`SecHOT MCP OK (${elapsed}ms)\n`);
  process.stdout.write(`Endpoint : ${endpoint}\n`);
  process.stdout.write(
    `Server   : ${serverInfo.name || 'sechot'} v${serverInfo.version || 'unknown'} (protocol ${init.result?.protocolVersion || 'unknown'})\n`
  );
  process.stdout.write(`Tools    : ${tools.length}\n\n`);
  for (const tool of tools) {
    const firstSentence = (tool.description || '').split('.')[0];
    process.stdout.write(`  - ${tool.name}: ${firstSentence}.\n`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.mode === 'help') {
    printHelp();
    return;
  }

  if (opts.mode === 'version') {
    process.stdout.write(`${PACKAGE_VERSION}\n`);
    return;
  }

  if (opts.mode === 'config') {
    printConfig(opts.endpoint);
    return;
  }

  if (opts.mode === 'check') {
    await runCheck(opts.endpoint, opts.timeoutMs);
    return;
  }

  const bridge = startStdioBridge({
    endpoint: opts.endpoint,
    timeoutMs: opts.timeoutMs,
  });

  await bridge.closed;
}

main().catch((err) => {
  process.stderr.write(`[sechot-mcp] Fatal error: ${err?.stack || err}\n`);
  process.exitCode = 1;
});
