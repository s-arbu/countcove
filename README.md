<div align="center">
  <img src="./public/mark.svg" width="72" height="72" alt="">
  <h1>CountCove</h1>
  <p><strong>A small counting API for GitHub profiles and personal websites.</strong></p>
  <img src="./docs/badge-preview.svg" width="206" height="32" alt="Example CountCove badge showing 1,284 profile views">
  <p>
    <a href="./docs/SETUP.md">Get started</a> ·
    <a href="./docs/SETUP.md#api-reference">API reference</a> ·
    <a href="./docs/SETUP.md#deploy-on-workers-free">Self-host</a>
  </p>
</div>

CountCove gives each counter a public read URL and a separate write key. Add a badge to a GitHub profile README, record page loads on a portfolio, or count button clicks and backend events. The Worker records each accepted event in Cloudflare D1 and returns the new total.

| Use case | Counter mode | Integration |
| --- | --- | --- |
| GitHub profile badge | `badge` | One line of Markdown |
| Website visits or button clicks | `browser` | An event POST from your configured website origin |
| Backend events | `server` | An event POST with a private write key |

You can self-host on Cloudflare Workers Free with D1 and a `workers.dev` HTTPS address. On a shared instance, an operator issues counters and can pause writes or rotate a key while keeping the read URL and total. [Free-plan setup and limits](./docs/SETUP.md#deploy-on-workers-free)

## Try a badge

Create a badge counter and use its tracking URL in your profile README:

```md
![Profile views](TRACKING_BADGE_URL)
```

The badge above is a static preview. The SVG adapts to the surrounding color scheme. You can also pin the dark green or light outlined appearance in the URL. [Badge setup and appearance options](./docs/SETUP.md#add-a-github-profile-badge)

## How counting works

**GitHub profiles.** GitHub’s image proxy requests the badge. When that request reaches CountCove and passes the counter’s limits, the Worker adds one in D1 and returns an SVG with the updated total in the same response. GitHub can serve a cached image, so several profile visits may share a fetch. Bots and previews can also generate fetches. Treat the badge as a count of image requests received by CountCove. [GitHub Camo documentation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls)

**Websites and backends.** Send a POST when the event happens. The response includes the updated value, so your site can display it immediately. Use separate counters for page loads and clicks if you want to track them independently. [Integration examples](./docs/SETUP.md#count-portfolio-clicks-and-page-loads)

**GitHub Actions** runs tests and builds on pushes and pull requests. Counting happens in the running Worker on each accepted request. There is no daily badge-update job.

## Run locally

Install Bun and Node.js, then follow the [local setup](./docs/SETUP.md#run-locally) to initialize D1 and create a counter. For development checks, run:

```sh
bun run check
bun run build
```

The tests cover the Worker API and its SQLite schema, including concurrent increments, daily caps, origin checks, and key rotation.

## Security and license

CountCove stores totals, settings, and write-key hashes in D1. The application stores no IP addresses, cookies, or individual event records. [Security policy](./SECURITY.md)

CountCove is source-available under the [PolyForm Noncommercial License 1.0.0](./LICENSE). You can use and adapt it for personal, noncommercial projects. Commercial use requires separate permission from the copyright holder.
