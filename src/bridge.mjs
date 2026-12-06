import readline from 'node:readline';

export const DEFAULT_ENDPOINT = 'https://www.sechot.net/api/mcp';
export const DEFAULT_TIMEOUT_MS = 30_000;
export const PACKAGE_VERSION = '1.0.0';
export const DEFAULT_USER_AGENT = `sechot-mcp/${PACKAGE_VERSION}`;

/**
 * Parse a text/event-stream payload into individual JSON-RPC message strings.
 * Follows SSE framing rules (multiple `data:` lines joined by `\n`, events separated by blank lines).
 *
 * @param {string} raw
 * @returns {string[]}
 */
export function parseSseMessages(raw) {
  const messages = [];
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split('\n\n');

  for (const block of blocks) {
    if (!block.trim()) continue;
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue; // SSE comment
      if (line.startsWith('data:')) {
        const value = line.slice(5);
        dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
      }
    }
    if (dataLines.length > 0) {
      const joined = dataLines.join('\n').trim();
      if (joined) {
        messages.push(joined);
      }
    }
  }

  return messages;
}

/**
 * Create a JSON-RPC 2.0 error object.
 *
 * @param {string | number | null} id
 * @param {number} code
 * @param {string} message
 * @param {unknown} [data]
 */
export function jsonRpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) {
    err.data = data;
  }
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: err,
  };
}

/**
 * Create a Streamable HTTP client bound to a SecHOT MCP endpoint.
 *
 * @param {object} [options]
 * @param {string} [options.endpoint]
 * @param {number} [options.timeoutMs]
 * @param {string} [options.userAgent]
 * @param {typeof fetch} [options.fetchImpl]
 */
export function createHttpClient(options = {}) {
  const endpoint = options.endpoint || process.env.SECHOT_MCP_URL || DEFAULT_ENDPOINT;
  const timeoutMs = Number(options.timeoutMs || process.env.SECHOT_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  const userAgent = options.userAgent || DEFAULT_USER_AGENT;
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  let sessionId = null;

  /**
   * Forward one JSON-RPC message (object) to the remote Streamable HTTP MCP endpoint.
   * Returns an array of parsed JSON-RPC response objects (empty for notifications/202/204).
   *
   * @param {Record<string, unknown>} payload
   * @returns {Promise<Array<Record<string, unknown>>>}
   */
  async function send(payload) {
    const isNotification = !Object.prototype.hasOwnProperty.call(payload, 'id') || payload.id === undefined;

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
      'User-Agent': userAgent,
    };
    if (sessionId) {
      headers['Mcp-Session-Id'] = sessionId;
    }

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (isNotification) return [];
      const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return [
        jsonRpcError(
          payload.id,
          -32000,
          isTimeout
            ? `Request to SecHOT MCP timed out after ${timeoutMs}ms`
            : `Failed to reach SecHOT MCP endpoint (${endpoint}): ${err?.message || String(err)}`
        ),
      ];
    }

    const nextSessionId = response.headers.get('mcp-session-id');
    if (nextSessionId) {
      sessionId = nextSessionId;
    }

    if (response.status === 202 || response.status === 204) {
      return [];
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const rawBody = await response.text();

    if (!response.ok) {
      if (isNotification) return [];
      if (response.status === 429) {
        const retryAfter = response.headers.get('retry-after');
        const waitHint = retryAfter ? ` Retry after ${retryAfter}s and avoid parallel retries.` : ' Wait briefly and avoid parallel retries.';
        return [
          jsonRpcError(payload.id, -32029, `SecHOT MCP rate limit exceeded (HTTP 429).${waitHint}`, {
            status: 429,
            retryAfter: retryAfter || null,
          }),
        ];
      }
      return [
        jsonRpcError(
          payload.id,
          -32000,
          `SecHOT MCP returned HTTP ${response.status} ${response.statusText}`.trim(),
          { status: response.status, body: rawBody.slice(0, 500) }
        ),
      ];
    }

    if (!rawBody.trim()) {
      return [];
    }

    if (contentType.includes('text/event-stream')) {
      const frames = parseSseMessages(rawBody);
      const parsed = [];
      for (const frame of frames) {
        try {
          parsed.push(JSON.parse(frame));
        } catch {
          if (!isNotification) {
            parsed.push(jsonRpcError(payload.id, -32700, 'Invalid JSON in SSE frame from SecHOT MCP'));
          }
        }
      }
      return parsed;
    }

    try {
      const parsed = JSON.parse(rawBody);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      if (isNotification) return [];
      return [
        jsonRpcError(payload.id, -32700, 'Invalid JSON response from SecHOT MCP', {
          body: rawBody.slice(0, 500),
        }),
      ];
    }
  }

  return {
    endpoint,
    send,
    getSessionId: () => sessionId,
  };
}

/**
 * Start a stdio <-> Streamable HTTP MCP bridge.
 *
 * @param {object} [options]
 * @param {NodeJS.ReadableStream} [options.input]
 * @param {NodeJS.WritableStream} [options.output]
 * @param {NodeJS.WritableStream} [options.stderr]
 * @param {string} [options.endpoint]
 * @param {number} [options.timeoutMs]
 * @param {typeof fetch} [options.fetchImpl]
 */
export function startStdioBridge(options = {}) {
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const stderr = options.stderr || process.stderr;
  const client = createHttpClient(options);

  const rl = readline.createInterface({
    input,
    crlfDelay: Infinity,
  });

  const pending = new Set();

  function writeMessage(msg) {
    output.write(`${JSON.stringify(msg)}\n`);
  }

  async function handleLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeMessage(jsonRpcError(null, -32700, 'Parse error: invalid JSON'));
      return;
    }

    const messages = Array.isArray(parsed) ? parsed : [parsed];

    for (const msg of messages) {
      if (!msg || typeof msg !== 'object') {
        writeMessage(jsonRpcError(null, -32600, 'Invalid Request'));
        continue;
      }

      const responses = await client.send(msg);
      for (const res of responses) {
        writeMessage(res);
      }
    }
  }

  rl.on('line', (line) => {
    const task = handleLine(line).catch((err) => {
      stderr.write(`[sechot-mcp] Unexpected error: ${err?.stack || err}\n`);
    });
    pending.add(task);
    task.finally(() => pending.delete(task));
  });

  const closed = new Promise((resolve) => {
    rl.on('close', async () => {
      await Promise.allSettled([...pending]);
      resolve();
    });
  });

  return {
    client,
    close: () => rl.close(),
    closed,
  };
}
