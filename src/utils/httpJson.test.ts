import test from 'node:test';
import assert from 'node:assert/strict';
import { PreviewAuthCookieError, parseJsonResponse } from './httpJson.ts';

test('parseJsonResponse parses valid JSON payloads', async () => {
  const res = new Response(JSON.stringify({ ok: true, count: 3 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const parsed = await parseJsonResponse<{ ok: boolean; count: number }>(res, 'Test API');
  assert.deepEqual(parsed, { ok: true, count: 3 });
});

test('parseJsonResponse turns plain-text 404 like "The page could not be found" into clear error', async () => {
  const res = new Response('The page could not be found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain' },
  });
  await assert.rejects(
    () => parseJsonResponse(res, 'Telegram connection check'),
    /HTTP 404.*The page could not be found/
  );
});

test('parseJsonResponse strips HTML tags on non-JSON gateway/error responses', async () => {
  const res = new Response('<html><body><h1>502 Bad Gateway</h1></body></html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(
    () => parseJsonResponse(res, 'Chunk upload'),
    /temporarily unavailable \(HTTP 502\)/
  );
});

test('parseJsonResponse detects AI Studio cookie-check HTML and throws PreviewAuthCookieError', async () => {
  const html =
    '<!doctype html><html><head><title>Cookie check</title></head><body><h1>Action required to load your app</h1><p>It looks like your browser is blocking a required security cookie</p></body></html>';
  const res = new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(() => parseJsonResponse(res, 'Chunk 1/4 upload'), PreviewAuthCookieError);
});
