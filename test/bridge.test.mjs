import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import {
  createHttpClient,
  parseSseMessages,
  startStdioBridge,
} from '../src/bridge.mjs';

test('parseSseMessages extracts single and multiple SSE JSON-RPC frames', () => {
  const sse = [
    ': keep-alive comment',
    'event: message',
    'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
    '',
    'event: message',
    'data: {"jsonrpc":"2.0",',
    'data: "id":2,"result":{"count":12}}',
    '',
  ].join('\r\n');

  const frames = parseSseMessages(sse);
  assert.equal(frames.length, 2);
  assert.deepEqual(JSON.parse(frames[0]), { jsonrpc: '2.0', id: 1, result: { ok: true } });
  assert.deepEqual(JSON.parse(frames[1]), { jsonrpc: '2.0', id: 2, result: { count: 12 } });
});

test('createHttpClient sends User-Agent, preserves Mcp-Session-Id, and parses SSE', async () => {
  const seenHeaders = [];
  const mockFetch = async (_url, init) => {
    seenHeaders.push(init.headers);
    const req = JSON.parse(init.body);
    if (req.method === 'notifications/initialized') {
      return new Response('', { status: 202 });
    }
    return new Response(
      `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { method: req.method } })}\n\n`,
      {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'mcp-session-id': 'sess-abc-123',
        },
      }
    );
  };

  const client = createHttpClient({
    endpoint: 'https://example.test/api/mcp',
    fetchImpl: mockFetch,
  });

  const initRes = await client.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(initRes.length, 1);
  assert.equal(initRes[0].id, 1);
  assert.match(seenHeaders[0]['User-Agent'], /^sechot-mcp\//);
  assert.equal(client.getSessionId(), 'sess-abc-123');

  const notifRes = await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepEqual(notifRes, []);
  assert.equal(seenHeaders[1]['Mcp-Session-Id'], 'sess-abc-123');
});

test('createHttpClient returns clear JSON-RPC error on HTTP 429', async () => {
  const mockFetch = async () =>
    new Response('Too Many Requests', {
      status: 429,
      headers: { 'retry-after': '15' },
    });

  const client = createHttpClient({
    endpoint: 'https://example.test/api/mcp',
    fetchImpl: mockFetch,
  });

  const res = await client.send({ jsonrpc: '2.0', id: 7, method: 'tools/list' });
  assert.equal(res.length, 1);
  assert.equal(res[0].id, 7);
  assert.equal(res[0].error.code, -32029);
  assert.match(res[0].error.message, /15s/);
});

test('startStdioBridge bridges JSON-RPC over stdin/stdout and handles invalid JSON', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const stderr = new PassThrough();
  const chunks = [];
  output.on('data', (c) => chunks.push(c.toString('utf8')));

  const mockFetch = async (_url, init) => {
    const req = JSON.parse(init.body);
    if (req.id === undefined) return new Response('', { status: 202 });
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { echoed: req.method } }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  const bridge = startStdioBridge({
    input,
    output,
    stderr,
    endpoint: 'https://example.test/api/mcp',
    fetchImpl: mockFetch,
  });

  input.write('not-json\n');
  input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'ping' })}\n`);
  input.end();

  await bridge.closed;

  const lines = chunks
    .join('')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));

  assert.equal(lines.length, 2);
  assert.equal(lines[0].error.code, -32700);
  assert.deepEqual(lines[1], { jsonrpc: '2.0', id: 42, result: { echoed: 'ping' } });
});
