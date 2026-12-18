const responseHeaders = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const resultHeaders = new Headers(responseHeaders);
  new Headers(headers).forEach((value, key) => resultHeaders.set(key, value));
  return Response.json(data, { status, headers: resultHeaders });
}

export function problem(status: number, error: string, headers?: HeadersInit) {
  return json({ error }, status, headers);
}

export class InputError extends Error {
  readonly status: number;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

export async function readObject(request: Request): Promise<Record<string, unknown>> {
  const mediaType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') throw new InputError(415, 'expected_json');
  const limit = 4096;
  if (Number(request.headers.get('content-length')) > limit) throw new InputError(413, 'body_too_large');
  if (!request.body) throw new InputError(400, 'invalid_json');

  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        void reader.cancel().catch(() => {});
        throw new InputError(413, 'body_too_large');
      }
      bytes.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }

  try {
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch {
    throw new InputError(400, 'invalid_json');
  }
}

export function badge(
  label: string,
  value: number,
  { theme, recorded }: { theme?: string | null; recorded?: boolean } = {},
): Response {
  const safeLabel = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const total = new Intl.NumberFormat('en-US').format(value);
  const labelWidth = Array.from(label).reduce((width, character) => {
    if (/[ilI1 ._/-]/.test(character)) return width + 4;
    return width + (/[\x20-\x7e]/.test(character) && !/[mMwW&]/.test(character) ? 8 : 13);
  }, 0);
  const divider = Math.max(88, 48 + labelWidth);
  const width = divider + Math.max(42, total.length * 9 + 20);
  const appearance = theme === 'dark' || theme === 'light' ? theme : 'auto';
  const lightPalette = '--surface:#f5faf7;--border:#718d81;--chip:#dcefe5;--mark:#24604a;--label:#3e574d;--value:#143630';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="32" viewBox="0 0 ${width} 32" class="${appearance}" role="img">
<title>${safeLabel}: ${total}</title>
<style>
svg { --surface:#143630;--border:#638778;--chip:#265347;--mark:#c8f3de;--label:#dbebe3;--value:#f8fffb }
svg.light { ${lightPalette} }
@media (prefers-color-scheme: dark) { svg.auto { ${lightPalette} } }
.frame { fill: var(--surface); stroke: var(--border) }
.chip { fill: var(--chip) }
.mark { stroke: var(--mark) }
.divider { stroke: var(--border) }
.label { fill: var(--label) }
.value { fill: var(--value); font-variant-numeric: tabular-nums }
</style>
<rect class="frame" x=".5" y=".5" width="${width - 1}" height="31" rx="11"/>
<rect class="chip" x="7" y="6" width="20" height="20" rx="6"/>
<path class="mark" d="M16 14v20m8-20v20m8-20v20M12 30l24-12" transform="translate(7 6) scale(.416667)" fill="none" stroke-width="2.7" stroke-linecap="round"/>
<path class="divider" d="M${divider + .5} 9v14"/>
<g font-family="system-ui,sans-serif">
<text class="label" x="35" y="20" font-size="12" font-weight="500">${safeLabel}</text>
<text class="value" x="${width - 11}" y="21" font-size="14" font-weight="650" text-anchor="end">${total}</text>
</g></svg>`;
  const headers = new Headers({
    ...responseHeaders,
    'cache-control': 'no-cache, no-store, max-age=0, must-revalidate',
    'content-type': 'image/svg+xml; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  if (recorded !== undefined) headers.set('x-countcove-recorded', recorded ? '1' : '0');
  return new Response(svg, { headers });
}

export function bearer(request: Request): string | null {
  return /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? null;
}

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function hash(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return hex(new Uint8Array(digest));
}

export function matchesSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
