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

export function badge(label: string, value: number, recorded?: boolean): Response {
  const safeLabel = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const total = new Intl.NumberFormat('en-US').format(value);
  const labelWidth = Math.max(54, Array.from(label).length * 9 + 20);
  const totalWidth = Math.max(35, total.length * 8 + 18);
  const width = labelWidth + totalWidth;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="24" role="img">
<title>${safeLabel}: ${total}</title>
<rect width="${width}" height="24" rx="5" fill="#143630"/>
<path d="M${labelWidth} 0H${width - 5}q5 0 5 5v14q0 5-5 5H${labelWidth}z" fill="#bcead3"/>
<g font-family="system-ui,sans-serif" font-size="12" font-weight="600" text-anchor="middle">
<text x="${labelWidth / 2}" y="16" fill="#fff">${safeLabel}</text>
<text x="${labelWidth + totalWidth / 2}" y="16" fill="#143630">${total}</text>
</g></svg>`;
  const headers = new Headers({
    ...responseHeaders,
    'cache-control': 'no-cache, no-store, max-age=0, must-revalidate',
    'content-type': 'image/svg+xml; charset=utf-8',
    'content-security-policy': "default-src 'none'; sandbox",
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
