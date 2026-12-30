# Garmin update for a private Puls Site

Run only on the linked, published Site owned by the user. Confirm its audience is restricted to that owner. Keep its database, owner binding and existing encryption secret in place. Do not copy data or credentials between installations. Check linked automations before creating any schedule. The target cadence is once every ten minutes in Europe/Brussels.

## Unattended request

1. Get the linked Site's current live URL and fresh service access with the Sites get_site tool. Check the owner-only audience and deployment identity. If either is unclear, stop. The Site supplies a service bearer, separate from the owner's Garmin account. Never print or save it.
2. Use HTTPS POST to the exact live origin plus /api/cloud. Do not follow redirects. Provide the service bearer through OAI-Sites-Authorization using the Bearer scheme, X-Puls set to garmin-tick and Content-Type set to application/json. Send exactly the two bytes {} without a trailing newline. Use a protected input stream for credentials. Do not provide cookies, visitor headers, an Origin or a Garmin key. This action only wakes an already authorized job.
3. Check for HTTP 200, a numeric heartbeat and an outcome. The endpoint persists and rereads the heartbeat. It only returns status. The server calls Garmin itself and commits the results in the linked database. Never request measurements, fetch table contents or redeploy the Site during a scheduled update.

## Outcomes and recovery

- saved or empty means the check completed. partial means some sources were unavailable and usable data was retained. idle means no work is due, possibly because the owner has yet to enable the job. stopped means the owner withdrew access.
- limited respects the upstream pause. failed or busy can retry in a later window. expired requires the owner to reconnect from inside Puls. Do not retry repeatedly or request credentials in chat.
- On a transport timeout the previous request might have committed. Wait for the next window. Do not repeat, change permissions or create another schedule.
- An absent or stale heartbeat means the timer needs checking. A heartbeat only proves dispatch. To verify a real import, inspect the last saved time in Online storage and the separate measurements and retrieval views. Keep routine runs silent.

## Independent ten-minute timer

The built-in ChatGPT scheduler allows one execution per hour. This repository includes a separate ten-minute caller. Use only one timer. A file in the repository does not activate a schedule. Keep the Site owner-only. Configuring a provider to hold a Site credential requires the owner's express approval.

The timer needs two private settings. Supply the native Site hostname (no scheme, path or port) as PULS_SITE_HOST and the Site service bearer as PULS_SITE_ACCESS. The bearer is a sensitive Site-level credential. Use only a trusted runtime under the owner's control and its secret store. Never use a Garmin credential, store values in the repository, send them in chat or expose them to the client. Check the hostname against the exact published Site first. A rotated Site credential also needs updating on the timer.

- A separate Cloudflare Worker can use [scheduler/wrangler.toml](scheduler/wrangler.toml) with [scheduler/tick.mjs](scheduler/tick.mjs). It exposes no HTTP handler and has no access to the Puls database. The cron expression is `*/10 * * * *` in UTC. Configure the two secret values in the approved Worker account. Verify a heartbeat in Puls before relying on automatic runs.
- On a private always-on host, inject those settings into the service environment and run `node scheduler/once.mjs` with Node 22 or later from the checkout using the same cron expression. The caller follows no redirects and does not print the body. An unsuccessful exit means the owner should check the job status in Puls.

Keep browser sync and backend authorization independent. A successful manual run proves connectivity. Two distinct automatic calls while the phone is closed, with advancing save times, verify scheduling.
