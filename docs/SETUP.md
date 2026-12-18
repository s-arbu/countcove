# Set up CountCove

Use an existing CountCove instance by getting a counter from its operator, or run your own local or Cloudflare-hosted instance. If you already have a counter URL and key, jump to the relevant integration below.

## Run locally

Install Bun 1.4.5 and Node.js 24.22+ on the 24.x line or 26.12+ on the 26.x line. Bun installs dependencies and runs project scripts. The Cloudflare CLI and test runner use Node.js.

```sh
git clone https://github.com/s-arbu/countcove.git
cd countcove
bun install --frozen-lockfile --ignore-scripts
bun run db:local

if [ ! -e .dev.vars ]; then
  (umask 077; node -e "console.log('ADMIN_TOKEN='+require('node:crypto').randomBytes(32).toString('hex'))" > .dev.vars)
fi

bun run dev --host 127.0.0.1 --port 5173 --strictPort
```

Open [the local homepage](http://127.0.0.1:5173/). Its button demo runs in the tab. To test a counter backed by local D1, open a second terminal and create a badge:

```sh
export COUNT_COVE_URL='http://127.0.0.1:5173'
node --env-file=.dev.vars scripts/counter.mjs create badge "Profile views"
```

Open the returned `trackingBadgeUrl` once, then open `readUrl`. The JSON value should be `1`. Each new request to the tracking URL increments the total while the counter is active and below its limits. Opening `badgeUrl` or `readUrl` only displays the total.

For a local browser integration, provision the counter with the exact origin of the page you are testing, such as `http://127.0.0.1:5173`. Serve that page over HTTP on loopback. GitHub and public websites need a publicly reachable HTTPS Worker.

## Deploy on Workers Free

1. Confirm your Cloudflare account is on **Workers Free** and has a `workers.dev` subdomain.
2. Sign in with the Cloudflare CLI, then create a D1 database. If you manage multiple Cloudflare accounts, set `CLOUDFLARE_ACCOUNT_ID` to select the target account.

   ```sh
   bun run cf auth login
   bun run cf d1 create --name countcove
   ```

3. Export the database ID from the previous command and apply the migrations. Generate a production admin token and deploy the Worker.

   ```sh
   export COUNT_COVE_DB_ID='YOUR_D1_DATABASE_ID'
   bun run cf d1 migrations apply "$COUNT_COVE_DB_ID"

   if [ ! -e .env.deploy ]; then
     (umask 077; node -e "console.log('ADMIN_TOKEN='+require('node:crypto').randomBytes(32).toString('hex'))" > .env.deploy)
   fi

   bun run deploy --secrets-file .env.deploy
   ```

4. Set `COUNT_COVE_URL` to the HTTPS origin printed by the deployment. Open `/v1/health` on that origin to check that the Worker responds. Keep the Git-ignored `.env.deploy` file private.

Workers Free includes 100,000 Worker requests per day. D1 Free includes 5 million row reads and 100,000 row writes per day across the account. The service can stop accepting requests when it reaches a free-plan limit. Check current quotas before making an instance available to other people. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

## Add a GitHub profile badge

Set `COUNT_COVE_URL` to your deployed Worker’s HTTPS origin, then create a badge counter:

```sh
export COUNT_COVE_URL='https://YOUR-WORKER.workers.dev'
node --env-file=.env.deploy scripts/counter.mjs create badge "Profile views"
```

Paste the returned `trackingBadgeUrl` into your GitHub profile README:

```md
![Profile views](TRACKING_BADGE_URL)
```

The default badge is dark green on light pages and light outlined on dark pages when the embedding page exposes its color scheme to the image. Add `?theme=dark` to pin dark green or `?theme=light` to pin light outlined. Both the tracking and read-only badge URLs accept these options, and each variant uses the same counter.

The tracking URL is intentionally visible wherever the badge is embedded. The read-only `badgeUrl` displays the same counter without adding a view. GitHub can cache both image URLs and therefore control when a fresh total appears on your profile. Open the public JSON `readUrl` to see the stored total directly. [GitHub Camo documentation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls)

## Count portfolio clicks and page loads

Create a `browser` counter for the exact origin of your website. Include the scheme and any non-default port, and omit the path and trailing slash.

```sh
node --env-file=.env.deploy scripts/counter.mjs create browser "Contact clicks" https://portfolio.example
```

Use the returned `eventUrl` and `writeKey` in your website script:

```html
<button id="contact">Contact me</button>
<output id="clicks" for="contact" aria-live="polite"></output>
<script type="module">
  const eventUrl = 'EVENT_URL'
  const writeKey = 'WRITE_KEY'

  document.querySelector('#contact').addEventListener('click', async () => {
    try {
      const response = await fetch(eventUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + writeKey },
        keepalive: true
      })
      if (response.ok) {
        const { value } = await response.json()
        document.querySelector('#clicks').textContent = value + ' clicks'
      }
    } catch {
      // The button should still work if analytics is unavailable.
    }
  })
</script>
```

For page loads, provision a separate browser counter and send its POST once when your page initializes. Each accepted POST adds one, including retries. Browser keys are visible to visitors. The origin check limits which sites can send events from a browser. Use server mode if a trusted backend should control all writes.

## Record events from a backend

Create a server counter with `node --env-file=.env.deploy scripts/counter.mjs create server "Downloads"`. Keep the returned write key in your backend’s secret configuration. Send a bodyless POST to the returned `eventUrl` with `Authorization: Bearer <writeKey>` and no `Origin` header. The response includes the new total.

## API reference

Replace `{id}` and `{writeKey}` with the values from provisioning. Public counter JSON includes `id`, `label`, `mode`, and `value`.

| Method | Path | Result |
| --- | --- | --- |
| GET, HEAD | `/v1/health` | Worker liveness |
| GET, HEAD | `/v1/counters/{id}` | Public JSON total |
| GET, HEAD | `/v1/counters/{id}/badge.svg` | Read-only badge SVG for any mode |
| GET, HEAD | `/b/{id}/{writeKey}.svg` | Tracking badge SVG. GET records a hit and HEAD leaves the total alone |
| POST | `/v1/counters/{id}/events` | Record one browser or server event with a bearer write key and an empty body |

Management endpoints require `Authorization: Bearer <ADMIN_TOKEN>`. Send `Content-Type: application/json` when submitting JSON.

| Method | Path | Action |
| --- | --- | --- |
| POST | `/v1/admin/counters` | Create from `{"label":"Profile views","mode":"badge","dailyLimit":1000}`. Browser mode requires `origin` |
| GET | `/v1/admin/counters/{id}` | Inspect settings and total |
| PATCH | `/v1/admin/counters/{id}` | Pause with `{"active":false}` or resume with `{"active":true}` |
| POST | `/v1/admin/counters/{id}/rotate` | Issue a new write key and revoke the previous one |

Invalid or paused write credentials return `404`. An event POST with an unexpected body returns `400`. Each counter has a UTC daily write cap of 1–10,000, with 1,000 as the default. At the daily cap, event POSTs return `429` with `Retry-After`, while tracking badges display the last total with `X-CountCove-Recorded: 0`. Edge rate limits also return `429`. Storage failures return `503`.

## Maintain an instance

The CLI provides `create`, `inspect`, `pause`, `resume`, and `rotate`. Create and rotate return the current write key once. Keep the admin token with the operator and use conservative daily quotas for shared counters. See the [security policy](../SECURITY.md) for reporting and the trust model.

A running Worker counts requests independently of GitHub. Keep the same D1 binding across deploys to retain totals. For occasional updates, run the checks and deploy manually when runtime code, configuration, or assets change. Apply pending D1 migrations before deploying code that depends on them. Review dependency and platform updates periodically. If releases become frequent, consider a separate GitHub Actions deployment workflow with manual approval.
