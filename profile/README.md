<div align="center">
  <sub>@s-arbu</sub>
  <h1>I build small tools for the web.</h1>
  <p>My favorite part is making one line of Markdown do something useful.</p>
  <p><a href="https://github.com/s-arbu?tab=repositories">Explore my work ↗</a></p>
</div>

<br>

<div align="center">
  <sub>LIVE DEMO</sub>
  <h2>CountCove</h2>
  <p>A counter you can put anywhere an image fits.</p>
  <a href="https://countcove.ten-e68.workers.dev/v1/counters/2e764b8545b065f08f7f816efef772d3"><img src="https://countcove.ten-e68.workers.dev/b/2e764b8545b065f08f7f816efef772d3/6cef2325a3f47119d83fdf230df6e23ab33a5fad5e9de3cf69febf36e36a14c3.svg" alt="CountCove image requests — open the current total as JSON"></a>
  <p><sub>Tap the counter to see the raw API response.</sub></p>
</div>

### Under the hood

<details>
<summary>Did opening this profile change the number?</summary>

**Maybe.** When GitHub asks my Worker for the image, it counts the request and draws the new total into the SVG. If GitHub already has a cached copy, you can see the badge without hitting my API.

Try opening the [read-only image](https://countcove.ten-e68.workers.dev/v1/counters/2e764b8545b065f08f7f816efef772d3/badge.svg) and [the JSON behind it](https://countcove.ten-e68.workers.dev/v1/counters/2e764b8545b065f08f7f816efef772d3). Neither link adds a hit. If the profile shows an older number, you’ve caught the cache in action.

</details>

<details>
<summary>Five requests arrive together. Only two spots remain. Who gets in?</summary>

In my server counter test, **two succeed and three get HTTP 429**. Which two win depends on the order the database processes them.

I put the limit check and the increment in one SQL statement. Here’s the simplified version for a single day.

```sql
UPDATE counters
SET value = value + 1,
    day_hits = day_hits + 1
WHERE id = ?
  AND day_hits < daily_limit
RETURNING value;
```

By the time the third write runs, the row no longer matches. There’s no gap between checking the limit and claiming a spot.

</details>

<details>
<summary>What does the counter remember about me?</summary>

I designed CountCove to keep a running total and a daily tally. The app stores no visitor IPs, cookies or individual event history. That also means it can’t tell whether you’ve been here before.

</details>

---

<p align="center">
  <sub>Built with TypeScript &nbsp;·&nbsp; Cloudflare Workers &nbsp;·&nbsp; D1</sub><br>
  <a href="https://countcove.ten-e68.workers.dev/">Try CountCove ↗</a>
</p>
