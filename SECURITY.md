# Security

Report vulnerabilities privately through [GitHub's vulnerability reporting form](https://github.com/s-arbu/countcove/security/advisories/new) when available, or contact the repository owner privately. Include the affected endpoint and impact. Keep live keys and user data out of reports.

The operator controls provisioning and can pause counters or rotate individual write keys. Public read IDs can be shared. Badge URLs and browser keys can be copied by anyone who sees an integration. Keep server write keys and the admin token on trusted systems. Treat a leaked key as compromised and rotate it.

Application controls include parameterized SQL, fixed single-event increments, an atomic daily quota per counter, bounded management request bodies, bodyless event requests, standard security headers, and exact browser origin checks. Approximate edge limits apply per Cloudflare location and use separate buckets for client IPs and presented write credentials. The credential bucket uses a hash. Account-wide quota exhaustion can affect all counters on an instance. Never test a shared instance's rate or quota limits without the operator's permission.
