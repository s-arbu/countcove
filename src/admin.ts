import { bearer, hash, hex, InputError, json, matchesSecret, problem, readObject } from './http.ts';
import { type Counter, type Env, publicFields } from './store.ts';

const adminFields = `${publicFields}, origin, active, daily_limit AS dailyLimit`;

type ManagedCounter = Counter & { origin: string | null; active: number; dailyLimit: number };

function details(counter: ManagedCounter) {
  return { ...counter, active: counter.active === 1 };
}

function validOrigin(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 255) return false;
  try {
    const url = new URL(value);
    return url.origin === value && (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    );
  } catch {
    return false;
  }
}

export async function admin(request: Request, env: Env, id?: string, action?: string) {
  const token = bearer(request);
  if (!token || !env.ADMIN_TOKEN || !/^[a-f0-9]{64}$/.test(env.ADMIN_TOKEN) || !matchesSecret(token, env.ADMIN_TOKEN)) {
    return problem(401, 'unauthorized', { 'www-authenticate': 'Bearer' });
  }

  if (!id && request.method === 'POST') {
    const data = await readObject(request);
    const label = typeof data.label === 'string' ? data.label.trim() : '';
    const { mode } = data;
    const origin = data.origin ?? null;
    const dailyLimit = data.dailyLimit ?? 1000;
    if (!/^[\p{L}\p{M}\p{N} &._/-]{1,28}$/u.test(label)) throw new InputError(400, 'invalid_label');
    if (mode !== 'badge' && mode !== 'browser' && mode !== 'server') throw new InputError(400, 'invalid_mode');
    if (mode === 'browser' ? !validOrigin(origin) : origin !== null) throw new InputError(400, 'invalid_origin');
    if (typeof dailyLimit !== 'number' || !Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 10000) {
      throw new InputError(400, 'invalid_daily_limit');
    }
    const newId = hex(crypto.getRandomValues(new Uint8Array(16)));
    const writeKey = hex(crypto.getRandomValues(new Uint8Array(32)));
    const counter = await env.DB.prepare(`
      INSERT INTO counters (id, label, mode, origin, key_hash, daily_limit)
      VALUES (?, ?, ?, ?, ?, ?) RETURNING ${adminFields}
    `).bind(newId, label, mode, mode === 'browser' && validOrigin(origin) ? origin : null, await hash(writeKey), dailyLimit)
      .first<ManagedCounter>();
    if (!counter) return problem(503, 'unavailable');
    return json({ ...details(counter), writeKey }, 201, { location: '/v1/counters/' + newId });
  }

  if (id && action === 'rotate' && request.method === 'POST') {
    const writeKey = hex(crypto.getRandomValues(new Uint8Array(32)));
    const counter = await env.DB.prepare(`
      UPDATE counters SET key_hash = ? WHERE id = ? RETURNING ${adminFields}
    `).bind(await hash(writeKey), id).first<ManagedCounter>();
    return counter ? json({ ...details(counter), writeKey }) : problem(404, 'not_found');
  }

  if (id && !action && request.method === 'GET') {
    const counter = await env.DB.prepare(`SELECT ${adminFields} FROM counters WHERE id = ?`)
      .bind(id).first<ManagedCounter>();
    return counter ? json(details(counter)) : problem(404, 'not_found');
  }

  if (id && !action && request.method === 'PATCH') {
    const { active } = await readObject(request);
    if (typeof active !== 'boolean') throw new InputError(400, 'invalid_active');
    const counter = await env.DB.prepare(`
      UPDATE counters SET active = ? WHERE id = ? RETURNING ${adminFields}
    `).bind(Number(active), id).first<ManagedCounter>();
    return counter ? json(details(counter)) : problem(404, 'not_found');
  }

  return problem(405, 'method_not_allowed', { allow: id && !action ? 'GET, PATCH' : 'POST' });
}
