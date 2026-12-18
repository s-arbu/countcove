import { admin } from './admin.ts';
import { badge, bearer, hash, InputError, json, problem } from './http.ts';
import { type Counter, type Env, publicFields, record } from './store.ts';

const readCors = { 'access-control-allow-origin': '*' };
const notFound = () => problem(404, 'not_found');

function eventCors(origin: string) {
  return { 'access-control-allow-origin': origin, vary: 'Origin' };
}

function rateLimited() {
  return problem(429, 'rate_limited', { 'retry-after': '10' });
}

async function event(request: Request, env: Env, id: string) {
  const origin = request.headers.get('origin');
  if (request.method === 'OPTIONS') {
    if (!origin || request.headers.get('access-control-request-method') !== 'POST') return notFound();
    const allowed = await env.DB.prepare(`
      SELECT id FROM counters WHERE id = ? AND origin IS ? AND mode = 'browser' AND active = 1
    `).bind(id, origin).first<{ id: string }>();
    if (!allowed) return notFound();
    return new Response(null, { status: 204, headers: {
      ...eventCors(origin),
      'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'Authorization',
      'access-control-max-age': '600',
    } });
  }

  if (request.method !== 'POST') return problem(405, 'method_not_allowed', { allow: 'POST, OPTIONS' });
  const key = bearer(request);
  if (!key) return notFound();
  // Workerd can expose an empty stream for a POST framed with Content-Length: 0.
  if (request.body !== null && request.headers.get('content-length') !== '0') {
    return problem(400, 'expected_empty_body');
  }

  const digest = await hash(key);
  const { success } = await env.REQUEST_LIMIT.limit({ key: 'write:' + id + ':' + digest });
  if (!success) return rateLimited();
  const { counter, recorded } = await record(env, id, digest, origin === null ? 'server' : 'browser', origin);
  if (!counter) return notFound();
  const headers = origin ? eventCors(origin) : undefined;
  if (recorded) return json(counter, 200, headers);
  const secondsUntilUtcMidnight = 86_400 - Math.floor(Date.now() / 1000) % 86_400;
  return problem(429, 'daily_limit_reached', { ...headers, 'retry-after': String(secondsUntilUtcMidnight) });
}

async function route(request: Request, env: Env) {
  const { pathname, searchParams } = new URL(request.url);
  const method = request.method;
  if (pathname === '/v1/health') {
    return method === 'GET' || method === 'HEAD'
      ? json({ status: 'ok' }, 200, readCors)
      : problem(405, 'method_not_allowed', { allow: 'GET, HEAD' });
  }

  const managed = /^\/v1\/admin\/counters(?:\/([a-f0-9]{32})(?:\/(rotate))?)?$/.exec(pathname);
  const counter = /^\/v1\/counters\/([a-f0-9]{32})(?:\/(badge\.svg|events))?$/.exec(pathname);
  const tracking = /^\/b\/([a-f0-9]{32})\/([a-f0-9]{64})\.svg$/.exec(pathname);
  if (!managed && !counter && !tracking) return notFound();

  // Camo viewers share proxy addresses. Give badge traffic a separate bucket from API clients.
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const bucket = tracking ? 'badge' : managed ? 'admin' : 'api';
  const { success } = await env.REQUEST_LIMIT.limit({ key: bucket + ':' + ip });
  if (!success) return rateLimited();
  if (managed) return admin(request, env, managed[1], managed[2]);
  if (counter?.[2] === 'events') return event(request, env, counter[1]);

  if (method !== 'GET' && method !== 'HEAD') return problem(405, 'method_not_allowed', { allow: 'GET, HEAD' });
  const theme = searchParams.get('theme');
  if (tracking) {
    const [, id, key] = tracking;
    const digest = await hash(key);
    if (method === 'HEAD') {
      const current = await env.DB.prepare(`
        SELECT ${publicFields} FROM counters WHERE id = ? AND key_hash = ? AND mode = 'badge' AND active = 1
      `).bind(id, digest).first<Counter>();
      return current ? badge(current.label, current.value, { theme }) : notFound();
    }
    const { success } = await env.REQUEST_LIMIT.limit({ key: 'write:' + id + ':' + digest });
    if (!success) return rateLimited();
    const { counter: current, recorded } = await record(env, id, digest, 'badge', null);
    return current ? badge(current.label, current.value, { theme, recorded }) : notFound();
  }

  if (!counter) return notFound();
  const current = await env.DB.prepare(`SELECT ${publicFields} FROM counters WHERE id = ?`)
    .bind(counter[1]).first<Counter>();
  if (counter[2]) return current ? badge(current.label, current.value, { theme }) : notFound();
  return current ? json(current, 200, readCors) : problem(404, 'not_found', readCors);
}

export default {
  async fetch(request: Request, env: Env) {
    let response: Response;
    try {
      response = await route(request, env);
    } catch (error) {
      if (error instanceof InputError) response = problem(error.status, error.message);
      else {
        console.error('Counter request failed');
        response = problem(503, 'unavailable', { 'retry-after': '60' });
      }
    }
    if (request.method !== 'HEAD') return response;
    return new Response(null, { status: response.status, headers: response.headers });
  },
};
