import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../src/index.ts';

const adminToken = 'a'.repeat(64);
const origin = 'https://portfolio.example';
const schema = readFileSync(new URL('../migrations/0001_counters.sql', import.meta.url), 'utf8');

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  t.after(() => db.close());
  const env = {
    ADMIN_TOKEN: adminToken,
    REQUEST_LIMIT: { limit: async () => ({ success: true }) },
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return { first: async () => db.prepare(sql).get(...args) ?? null };
          },
        };
      },
    },
  };
  const request = (path, init) => worker.fetch(new Request('https://count.example' + path, init), env);
  return { request, env };
}

const admin = { authorization: 'Bearer ' + adminToken, 'content-type': 'application/json' };

async function create(request, fields = {}) {
  const response = await request('/v1/admin/counters', {
    method: 'POST', headers: admin, body: JSON.stringify({ label: 'Profile & views', mode: 'badge', ...fields }),
  });
  assert.equal(response.status, 201);
  return response.json();
}

test('health endpoint is available without database access', async (t) => {
  const { request, env } = fixture(t);
  env.DB = null;
  const response = await request('/v1/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('read-only badges and HEAD never increment the counter', async (t) => {
  const { request } = fixture(t);
  const { id, writeKey } = await create(request);
  const badge = '/b/' + id + '/' + writeKey + '.svg';
  const head = await request(badge, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const hit = await request(badge);
  assert.match(hit.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(hit.headers.get('cache-control'), /no-cache/);
  assert.match(await hit.text(), /Profile &amp; views: 1/);
  assert.equal((await request('/v1/counters/' + id + '/badge.svg')).status, 200);
  const read = await (await request('/v1/counters/' + id)).json();
  assert.equal(read.value, 1);
  assert.equal('writeKey' in read, false);
});

test('badge styles share one counter and the original URL adapts to the color scheme', async (t) => {
  const { request } = fixture(t);
  const { id, writeKey } = await create(request, { dailyLimit: 2 });
  const read = '/v1/counters/' + id;
  const tracking = '/b/' + id + '/' + writeKey + '.svg';
  const automatic = await request(tracking);
  assert.match(automatic.headers.get('content-security-policy'), /style-src 'unsafe-inline'/);
  assert.match(await automatic.text(), /@media \(prefers-color-scheme: dark\)/);
  const forced = await request(tracking + '?theme=light');
  assert.match(await forced.text(), /class="light"/);
  const capped = await request(tracking + '?theme=dark');
  assert.equal(capped.headers.get('x-countcove-recorded'), '0');
  assert.match(await capped.text(), /class="dark"/);
  assert.match(await (await request(read + '/badge.svg?theme=unknown')).text(), /class="auto"/);
  assert.equal((await (await request(read)).json()).value, 2);
});

test('browser events count only with the issued key and configured origin', async (t) => {
  const { request } = fixture(t);
  const { id, writeKey } = await create(request, { mode: 'browser', origin });
  const path = '/v1/counters/' + id + '/events';
  const headers = { origin, authorization: 'Bearer ' + writeKey };
  const preflight = await request(path, { method: 'OPTIONS', headers: {
    origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization',
  } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal((await request(path, { method: 'POST', headers: { ...headers, origin: 'https://other.example' } })).status, 404);
  assert.equal((await request(path, { method: 'POST', headers: { origin } })).status, 404);
  const results = await Promise.all(Array.from({ length: 20 }, () => request(path, { method: 'POST', headers })));
  const values = await Promise.all(results.map(async (response) => {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    return (await response.json()).value;
  }));
  assert.deepEqual(values.sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
});

test('daily write cap holds under concurrent hits and preserves the total', async (t) => {
  const { request } = fixture(t);
  const { id, writeKey } = await create(request, { mode: 'server', dailyLimit: 2 });
  const path = '/v1/counters/' + id + '/events';
  const init = { method: 'POST', headers: { authorization: 'Bearer ' + writeKey } };
  const results = await Promise.all(Array.from({ length: 5 }, () => request(path, init)));
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 200, 429, 429, 429]);
  assert.equal((await (await request('/v1/counters/' + id)).json()).value, 2);
});

test('admins can rotate and pause a counter without changing its read ID', async (t) => {
  const { request } = fixture(t);
  const { id, writeKey } = await create(request, { mode: 'server' });
  const path = '/v1/counters/' + id;
  const rotate = await request('/v1/admin/counters/' + id + '/rotate', { method: 'POST', headers: admin });
  assert.equal(rotate.status, 200);
  const next = await rotate.json();
  const hit = (key) => request(path + '/events', { method: 'POST', headers: { authorization: 'Bearer ' + key } });
  assert.equal((await hit(writeKey)).status, 404);
  assert.equal((await hit(next.writeKey)).status, 200);
  const paused = await request('/v1/admin/counters/' + id, {
    method: 'PATCH', headers: admin, body: JSON.stringify({ active: false }),
  });
  assert.equal(paused.status, 200);
  assert.equal((await hit(next.writeKey)).status, 404);
  assert.equal((await (await request(path)).json()).value, 1);
});

test('admin input is authenticated, bounded, and validated', async (t) => {
  const { request } = fixture(t);
  const path = '/v1/admin/counters';
  assert.equal((await request(path, { method: 'POST' })).status, 401);
  const submit = (body) => request(path, { method: 'POST', headers: admin, body });
  assert.equal((await submit(' '.repeat(4097))).status, 413);
  assert.equal((await submit(JSON.stringify({ label: 'clicks', mode: 'browser', origin: origin + '/extra' }))).status, 400);
});

test('edge rate limiting runs before database access', async (t) => {
  const { request, env } = fixture(t);
  env.DB = null;
  env.REQUEST_LIMIT.limit = async () => ({ success: false });
  const response = await request('/v1/counters/' + 'a'.repeat(32), { headers: { 'cf-connecting-ip': '192.0.2.1' } });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '10');
});

test('events with a request body are rejected before reaching D1', async (t) => {
  const { request, env } = fixture(t);
  const { id, writeKey } = await create(request, { mode: 'server' });
  env.DB = null;
  const response = await request('/v1/counters/' + id + '/events', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + writeKey },
    body: 'unexpected',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'expected_empty_body' });
});

test('an explicitly zero-length POST still records an event', async (t) => {
  const { request } = fixture(t);
  const { id, writeKey } = await create(request, { mode: 'server' });
  const response = await request('/v1/counters/' + id + '/events', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + writeKey, 'content-length': '0' },
    body: new Uint8Array(),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).value, 1);
});

test('recording shares a per-credential edge limit across client addresses', async (t) => {
  const { request, env } = fixture(t);
  const { id, writeKey } = await create(request);
  const image = '/b/' + id + '/' + writeKey + '.svg';
  const accepted = new Set();
  env.REQUEST_LIMIT.limit = async ({ key }) => {
    if (accepted.has(key)) return { success: false };
    accepted.add(key);
    return { success: true };
  };
  const send = (ip) => request(image, { headers: { 'cf-connecting-ip': ip } });
  assert.equal((await send('192.0.2.1')).status, 200);
  env.DB = null;
  const rejected = await send('192.0.2.2');
  assert.equal(rejected.status, 429);
  assert.equal(rejected.headers.get('retry-after'), '10');
  assert.equal([...accepted].some((key) => key.includes(writeKey)), false);
});
