const [action, ...args] = process.argv.slice(2);
const { COUNT_COVE_URL = 'http://localhost:5173', ADMIN_TOKEN } = process.env;
const base = URL.parse(COUNT_COVE_URL);
const idPattern = /^[a-f0-9]{32}$/;
const local = base?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);

if (!base || base.href !== base.origin + '/' || (!local && base.protocol !== 'https:')) {
  console.error('COUNT_COVE_URL must be an HTTPS origin or an HTTP loopback origin.');
  process.exit(1);
}
if (!/^[a-f0-9]{64}$/.test(ADMIN_TOKEN ?? '')) {
  console.error('Load ADMIN_TOKEN from your environment or a protected env file.');
  process.exit(1);
}

let path = '/v1/admin/counters';
let method = 'GET';
let body;
const [first, second, third, fourth] = args;
if (action === 'create' && first && second && args.length <= 4) {
  method = 'POST';
  body = { mode: first, label: second };
  if (third && third !== '-') body.origin = third;
  if (fourth) body.dailyLimit = Number(fourth);
} else if (['inspect', 'rotate', 'pause', 'resume'].includes(action) && args.length === 1 && idPattern.test(first)) {
  path += '/' + first;
  if (action === 'rotate') {
    path += '/rotate';
    method = 'POST';
  }
  if (action === 'pause' || action === 'resume') {
    method = 'PATCH';
    body = { active: action === 'resume' };
  }
} else {
  console.error('Usage: bun run counter create <badge|browser|server> <label> [origin|-] [dailyLimit]');
  console.error('       bun run counter <inspect|rotate|pause|resume> <id>');
  process.exit(1);
}

try {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      authorization: 'Bearer ' + ADMIN_TOKEN,
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  if (!response.ok) {
    console.error(`CountCove returned ${response.status} (${result.error ?? 'unknown_error'}).`);
    process.exitCode = 1;
  } else {
    const readUrl = base.origin + '/v1/counters/' + result.id;
    const links = { readUrl, badgeUrl: readUrl + '/badge.svg' };
    if (result.mode === 'badge' && result.writeKey) {
      links.trackingBadgeUrl = base.origin + '/b/' + result.id + '/' + result.writeKey + '.svg';
    }
    if (result.mode !== 'badge') links.eventUrl = readUrl + '/events';
    console.log(JSON.stringify({ ...result, ...links }, null, 2));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Counter request failed.');
  process.exitCode = 1;
}
