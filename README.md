# Puls · Garmin Connect dashboard for CIRQA and Garmin watches

**Puls** is a personal training and recovery journal. Pick a date to see how you slept, what you trained and how your measurements compare with your recent history. Replay a ride, review a strength session or record a weigh-in. You can try it without a Garmin account.

[Local setup](#run-locally) · [ChatGPT Sites](#run-a-private-copy-in-chatgpt-sites) · [Garmin setup](#connect-your-own-garmin) · [User guide](#using-puls) · [Calculations](#how-puls-interprets-your-data) · [Privacy](#privacy-and-backups) · [Development](#development-and-tests) · [Contributing](CONTRIBUTING.md)

![Puls landscape with a runner checking a watch at sunrise](public/morning-watch.webp)

**One person per installation.** Anyone can download the source for personal, non-commercial use. Each person runs a separate private copy with their own browser storage, Garmin connection and optional database. Never publish a working instance containing health data. See the [license](LICENSE).

## Choose a starting point

| What you want to do | What you need | First step |
| --- | --- | --- |
| Explore using fictional workouts and sleep | Node.js and a browser | Start locally, then enable demo mode in your profile |
| Use your watch without an API key | A compatible export | Import a small FIT, TCX, GPX, CSV, JSON or ZIP file |
| Review Garmin Connect data regularly | Your own Personal API key and a private running instance | Sync your device with Connect, then link it inside Puls |
| Open the dashboard on your phone | A private HTTPS deployment | Create your own Site and add its URL to your home screen |
| Keep two browsers in sync | One private Site with a fresh D1 database and two server settings | Enable online storage separately in each browser |
| Improve the app | A fork and synthetic inputs | Read [CONTRIBUTING.md](CONTRIBUTING.md) and run the test suite |

### Device support

Puls reads **Garmin Connect data and exported files**. A Garmin CIRQA band, a Garmin watch or another source of compatible activity files can all be useful. For example, a Forerunner, fēnix, vívoactive or Venu owner can start with one exported workout. An Edge cycling computer can supply a ride without supplying overnight measurements. These examples describe data sources. Individual hardware models have not all been tested.

The device, firmware, recording profile, sensors, Connect account and export determine which fields exist. A route requires coordinates. Cycling power requires recorded power. Sleep stages require intervals. Missing measurements can leave cards blank. Puls does not record workouts, pair over Bluetooth, replace Garmin Connect or stream live heart rate directly from a watch. It makes no changes to your Garmin account.

## Run locally

### 1. Install the tools

Use [Node.js 24](https://nodejs.org/) with npm, Git and a current browser. The package declares Node 22.13 or later. Node 24 is the recommended and tested setup. On Windows, PowerShell works for the commands below. WSL2 with a Linux checkout is another option. Install dependencies in the operating system where you run the app because the build uses native binaries.

### 2. Start the development server

Copy the HTTPS URL from **Code** on this repository. Replace the placeholder on the first line. If you downloaded a ZIP, extract it, open the folder containing package.json in a terminal and start with the third command.

```sh
git clone <repository-https-url> Puls
cd Puls
npm ci --include=dev --include=optional
npm run dev -- --host 127.0.0.1
```

Open [the local dashboard](http://127.0.0.1:5173/). The first request can take a while because Vite prepares the app. Keep the terminal open. Stop with Ctrl+C and restart with the last command. No Garmin credentials, database service or OpenAI API key are needed for the dashboard, demo, manual entries or file imports.

Use the same address each time. A different hostname, port, browser profile or private browsing session has separate storage. Browsing on a phone at 127.0.0.1 points to the phone itself. Use a private deployment for mobile access.

### 3. Check that you have a fresh copy

The first screen starts without workouts, measurements, a remembered Garmin key or a connected cloud account. The profile uses the editable label **Athlete** and example goals. Dutch is the initial interface language.

1. Select the initial at the top right, then **Mijn profiel → Taal → English**. German and French are also available. The app reloads and saves the choice in this browser.
2. Open the same profile menu and choose **Demodata bekijken** in Dutch, or the corresponding demo button in your language. Explore a workout and a night of sleep.
3. Disable demo mode to return to your own records. Sample data is generated in memory. A real import or saved weigh-in can also switch you back to your personal view.
4. Set your weekly targets and sleep goal. Choose light or dark mode from the overview. Many chart periods, tabs and units are remembered locally.

### 4. Optional local sign-in for API requests

The portable development server includes a **mock sign-in** for loopback testing. While the dev server is running, open [the local sign-in route](http://127.0.0.1:5173/signin-with-chatgpt?return_to=/) in the same browser and hostname. It sets a local test cookie and returns to Puls. You can also use [local sign-out](http://127.0.0.1:5173/signout-with-chatgpt?return_to=/). No real ChatGPT identity is verified by this mock.

Keep this server bound to loopback. Never port-forward it, put it behind a public tunnel or treat the mock as access control. Use invented data during development. For normal local use, leave cloud storage disabled. The automated tests exercise the storage protocol without requiring a personal database.

## Run a private copy in ChatGPT Sites

This route requires access to [ChatGPT Sites](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) and a workspace that allows a server-backed Site, private access, secrets and a database. Start on ChatGPT web or desktop. A conversation by itself does not run a persistent server. Availability and controls vary by account.

1. Download a clean source ZIP from GitHub using **Code → Download ZIP**. Alternatively, grant ChatGPT read access to your fork. Start a **new** Site. Keep the source separate from any previously deployed personal project.
2. Attach the source or identify the repository and branch. Use the prompt below. Review the proposed hosting configuration before you enter any personal data.
3. Configure a new owner-only Site with managed sign-in. Keep the generated project identifier in the private Site checkout. The repository ships only a generic binding declaration in `.openai/hosting.json`.
4. Set the server-side values described below using the host's protected configuration. Do not enter credentials in a chat, a pull request, a tracked file or a client-side environment variable. If secure configuration is unavailable, use the local option.
5. Apply the two migrations in filename order to a **new** database. Verify the five application tables are empty before enabling sync. If the deployment process applies migrations, check its result before attempting to apply them again.
6. Build and publish privately. Confirm the owner can open the dashboard and a signed-out browser cannot see any personal screen. Check the audience after every deployment. Use fictional data for the first check.
7. Open the private link on your phone. Use the browser's **Add to Home Screen** or installation option if available. A shortcut launches the website. Server requests still need connectivity.

### Prompt for a new installation

> Create a new, owner-only ChatGPT Site called Puls from the attached source. Preserve the existing React UI, Vinext server routes, Worker and Drizzle migrations. Give it its own project identity and a new D1 binding named DB. Do not reuse another project's identity, storage, secrets or history. Use authenticated Site access. Explain how I can configure PULS_OWNER and PULS_SEAL privately without exposing them in this chat. Run npm ci with development and optional dependencies, type-check, test and build. Apply the schema to the new database and report only the five table counts before activation. Stop if the target is not new and empty. Check that signed-out visitors cannot open the dashboard. Keep the deployment private. Do not connect Garmin, add sample records or push deployment changes back to GitHub.

### Server configuration

| Name | Location | Meaning |
| --- | --- | --- |
| `DB` | D1 binding | An isolated database for one installation. The placeholder in vite.config.ts is for local tooling. |
| `PULS_OWNER` | Private server setting | The email asserted by the authenticated host for the owner. The production dashboard needs this even if cloud sync is off. |
| `PULS_SEAL` | Private server secret | A new Base64 encoding of 32 random bytes for the encrypted storage records. Retain the same value across upgrades. |

Prefer the host's secret generator if it supports the required format. Otherwise run this **only on your own trusted computer**, outside screen sharing and recorded terminals. Store the result in a password manager and transfer it directly to the private secret field.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

A different key cannot read older encrypted records. Back up your records before changing hosting or storage settings. The Garmin Personal API key belongs in the app's connection form only. It is separate from both Site settings.

A generic web server or GitHub Pages cannot supply this deployment model. Production requires a trustworthy gateway that authenticates visitors and strips untrusted identity headers before supplying the verified identity. Never expose the raw Worker to the internet with client-controlled identity headers.

## Connect your own Garmin

1. Sync your band, watch or cycling computer with Garmin Connect. Check that the workout or night appears there first.
2. Read the [Garmin Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/). On Garmin Connect Web, open the personal API key settings, choose **Create Key**, review the terms and select an expiry. Garmin displays the new value once.
3. In your private Puls instance, open the initial menu and select **Koppelen** or **Garmin**. Paste your own key in the masked field. Never use your Garmin password here.
4. Leave the remember option off on a shared device. Choose the import range. Start small when checking a new setup. Review the date and number of records after the request finishes.
5. For a full import, let the foreground app work through the activity history. If interrupted, use the resume option under Activities. Older daily wellness summaries have a separate date-based flow.

The link in the form opens Garmin's generic account settings. It contains no personal credential. Each visitor must use their own Garmin account in their own installation. To stop syncing, remove the connection in Puls. To revoke access at the issuer, delete the key in Garmin Connect. Reconnect with a newly generated key after expiry or revocation.

### What refresh does

- A regular import can fetch 7, 28 or 84 days. The full import combines recent daily records with a separately paged activity archive. An archive request handles up to four pages of 100 items and saves the cursor locally.
- With a connected session, reopening, returning to the foreground or pulling to refresh can fetch recent changes. While visible, the app checks periodically, about every five minutes. It has no always-on Garmin background job.
- Recent activity details and missing nights are filled in progressively. If the upstream response only contains a summary, detailed charts remain partial. A partial response can still update the fields that were received.
- The charts show the latest available sample. A stale Body Battery value can mean that the device has yet to sync with Connect. It does not show the charge of the physical device.

### Import files without connecting

Open **Koppelen → Back-up en bestanden**. Select a file, inspect the preview counts and confirm. Start with one activity, then check its date, distance and units before importing a large archive.

| Format | Useful for | Important detail |
| --- | --- | --- |
| FIT | Workouts, samples, laps, timer events, sets or sleep records | Actual messages vary by device and export. Use the original file for detail. |
| GPX or TCX | Routes and timed track points | A course without timestamps or sensor data may have limited replay. |
| CSV | Activity summaries | Check headers and units. Distance defaults to kilometres unless the column specifies miles. |
| JSON | Recognized Garmin objects or a Puls backup | An arbitrary JSON export may yield zero rows. |
| ZIP | A bundle of supported files or daily wellness export | Only the outer archive is expanded. Inspect the counts because unsupported or unreadable entries can be skipped. |

The file importer allows 25,000,000 bytes per input, at most 160 supported ZIP entries and 45,000,000 bytes of selected uncompressed content per archive. Extract larger exports locally. Activities are merged by identifiers or by sport and start minute where appropriate. Two genuinely separate sessions starting in the same minute deserve a manual check. Export a backup before a large merge.

## Using Puls

### Today and your weekly overview

Pick a day from the calendar. The energy ring opens the Body Battery chart. The smaller cards take you to sleep, recovery and monitoring. Switch the weekly view between available totals and choose which metrics you want to follow. Use the profile menu to reach the other tools. The selected date matters when interpreting trends and weekly summaries.

For a quick first exploration, enable the demo, choose yesterday and open the bike ride. Drag the playback control across the route, then look at sleep on the following morning. Turn the demo off before adding personal data.

### Sleep and recovery

A night belongs to the **morning you woke up**. Choose Sleep, select a date and move over the chart or use the keyboard to inspect intervals. The detail view can zoom into two hours around an awakening. The text list presents stages in order. Compare timing and duration across seven mornings.

- Light, deep, REM and awake segments come from recorded intervals. A summary with seven hours asleep and two hours of REM cannot tell you when the REM occurred. Puls leaves those times unknown.
- For a missing chart, request the selected night. If necessary, export wellness data for the waking date from Garmin Connect and choose the sleep import option. It can read a compatible ZIP, JSON or FIT file. The sleep-only path avoids importing unrelated workouts.
- The sleep diary lets you add context. A nap, an unusual schedule or missing overnight measurements can change what a trend means. Skin temperature is a deviation relative to a device baseline.
- The recovery coach combines available signals with your own check-in. The Monitor compares readings with your recent range. The Sources screen explains assumptions and links to further reading.

### Activities, sport calendar and route replay

Select a day on the calendar heatmap to inspect sessions. Select an individual activity for duration, distance and any recorded pace, heart rate, cadence, power, elevation, training load or strength sets. The date range and sport filter help isolate one discipline. Multisport totals avoid counting a parent activity and its components twice when the parent exists.

For outdoor sessions, zoom or tap a route point to inspect its position in time. The marker follows elapsed time. Recorded pauses hold the marker still. GPS gaps break the drawn line. Only valid connected segments contribute to the displayed track distance, so it may differ from the device total. When available, FIT zone limits determine the colours. Otherwise they reflect relative effort within that session. Grey marks missing data.

Compare similar rides with care. Wind, terrain, weather and the recorded portion of a session can change the comparison. The weather view uses a coarse estimate around the middle of the activity. See [Network requests](#network-requests) before opening map or weather features.

### Weigh-ins, strength and goals

Choose **Weigh-in** on Today. The form starts on the current local date. Choose an earlier date to correct an entry. Weight in kg is required. Body fat and water use percentages. Muscle mass can use kg or percent. Bone mass uses kg and height uses cm. A decimal comma or decimal point is accepted. Review the derived values before saving. Saving the same date updates that day's manual entry.

Manual scale data takes priority when the same day later arrives from Garmin. For example, an invented 80 kg reading at 20% fat and 55% water gives 16 kg fat, 64 kg lean mass and 44 kg water. These categories overlap. Adding water, muscle and lean mass yields a meaningless total.

In Fitness, review imported sets or add repetitions and resistance manually. In Goals, set targets that make sense for your own routine. The weekly plan is a separate estimate. The week ends on Sunday, including when a week spans two years.

### Trends, reports and questions

Use Trends for training time, VO₂max and longer-term condition. A sport filter narrows the training history. The weekly report and personal pattern views depend on sufficient history. Locally generated PDF summaries are available for selected reporting windows. Treat even a nameless PDF as private health information.

**Ask Puls** matches a limited set of Dutch question patterns locally. Try “Hoeveel heb ik gelopen?” or “Hoe was mijn slaap?” It uses the selected date and available records. The question stays in the app. It has no general-purpose chat model, and translating the interface does not guarantee matching questions in every language.

Useful paths relative to your own running instance include `/?view=activiteiten`, `/?view=slaap`, `/?view=herstel`, `/?view=monitor`, `/?view=conditie`, `/?view=doelen`, `/?view=bronnen` and `/?view=opslag`. The shortcut names stay in Dutch in every UI language.

## How Puls interprets your data

The following rules describe what the software calculates. Device estimates and diary entries have limitations. Puls is a personal journal. Do not rely on it for diagnosis, treatment or clearance to exercise.

| Display | Input and method | Interpretation |
| --- | --- | --- |
| Body Battery | The most recent valid recorded value and timestamp where available | An energy estimate supplied by Garmin. Puls cannot reconstruct unrecorded periods. |
| Recovery coach | Sleep duration, waking energy, HRV, resting pulse and subjective check-in | At least three components are needed. See [guidance.ts](app/guidance.ts) for the scoring and training suggestions. |
| Monitor | Per metric, the previous 28 days with at least 14 measured days | The central 80% of your own observations. Being outside this range is a prompt to review context. |
| Daily signals | Prior mean and variability of HRV, resting pulse, respiration, temperature deviation and sleep score | Direction and minimum change thresholds differ per metric. Missing values cannot trigger a signal. |
| Pattern comparisons | Two groups of observations, at least eight dates per group | The difference must clear a variability margin and a minimum size. An association cannot establish cause. |
| Condition | One consistent series of activity minutes or Garmin load | A smoothed history of logged training. Missing workouts bias the curve. |
| VO₂max | Cycling and general series kept separate | Recorded estimates are points. A gap longer than 14 days interrupts the connecting guide. |
| Fitness age | Measurements returned by Garmin | History builds as readings arrive. Puls does not infer a biological age. |

### Worked example for training load

[condition.ts](app/condition.ts) uses two exponential averages over calendar days. With daily dose D and previous value Y, the next value is

```text
next = Y + (D - Y) × (1 - exp(-1 / tau))
```

The long curve uses 42 days and the short curve uses 7 days. Starting from zero with a 60-minute ride, the first values are about 1.41 and 7.99 minutes per day. With no activity the following day they fall to about 1.38 and 6.93. A missing recording and a real rest day both contribute zero new minutes. Keep that in mind after a device change.

The automatic choice compares input coverage over 126 days, falling back to older sessions if needed. A tie favours load when a positive score exists. Load and minutes remain separate units. Earlier sessions retain a decaying influence even outside the visible window. The 28-day comparison needs sufficient earlier history and checks for known missing inputs. For VO₂max, the comparison needs at least three measured days in each 28-day period.

### Dates and uncertainty

The app prefers device-local activity times. Some UTC-only data and FIT sleep labels use Europe/Brussels as a fallback. Elapsed sleep time uses actual instants so daylight-saving transitions do not create an extra recorded hour. Review local dates and midnight crossings when travelling. Summary-only records cannot supply a missing GPS track or the sequence of sleep stages.

## Privacy and backups

### Where information lives

| Store | Contents | How to manage it |
| --- | --- | --- |
| Git checkout | Source, tests with fabricated inputs, artwork, schema and migration metadata | Keep deployment settings and exports out of Git |
| IndexedDB, `cadans-private` | Personal days, activities, profile, last sync, archive cursor and optional sync checkpoint | Export your backup before clearing site data or changing origin |
| IndexedDB vault | Optional wrapped Garmin key, IV and non-exportable browser key | Remove the connection to forget it on this device |
| localStorage | Language, theme and selected display preferences | Change settings or clear the relevant browser storage |
| Optional D1 | Owner binding, encrypted content, revisions and active activity shares | Activate explicitly and manage under Storage |
| Download folder | Exported JSON backups and PDF reports | Move them to a protected location outside your checkout |

The optional vault uses Web Crypto AES-GCM. The browser has both the encrypted value and the means to use it. Someone with access to the unlocked browser or code executing in that origin may still use the connection. Ordinary local records are not encrypted by that vault. Secure the device and browser profile.

### Network requests

- **Garmin** receives requests from the server at the Personal API host. The browser posts your key to your own same-origin server for each sync request. The server exchanges it for an access token and fetches the requested records. It refuses to follow upstream redirects and returns private, non-cacheable responses. Review reverse-proxy and hosting logs separately. Never enable request-body logging.
- **Street maps** use [Leaflet](public/leaflet-LICENSE.txt) and tiles from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Tile requests disclose the viewed area and IP address to the provider. The full route and heart-rate file are drawn in the browser. Observe the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- **Weather** uses [Open-Meteo](https://open-meteo.com/) with a midpoint rounded to one decimal degree and a date range. The query omits the activity ID, full track and sensor samples. An approximate location and dates can still be sensitive.
- **Translations** use a bundled catalogue. Some browsers may offer a downloadable local language pack for additional text. Some explanations may remain in Dutch.
- **Cloud sync** sends selected records to the private deployment when enabled. The Garmin key, local session, archive cursor and demo dataset are outside the sync document list.

### Back up and restore

Open the connection menu, select the backup and files tab and download the JSON backup. It contains personal days and activities including notes, location traces and other available details. It excludes the connection key and profile settings. The file is readable JSON. Never attach it to a public issue or commit it to a fork.

To restore, use the file picker in a separate clean browser profile, check the preview and confirm. Verify a known day, workout and note before removing the old copy. The importer merges records. Re-enter profile settings and reconnect separately. Keep the original export until you are satisfied with the restored copy.

### Online storage and activity links

Enable storage only on your own private deployment. Connect a second browser to that same instance using the same account. Puls compares local state, the last common snapshot and changes from the server. Review overlapping edits before choosing a version. A deletion can propagate. Disconnecting leaves the independent copies in place. Removing the online copy clears the active application tables, including share links. It does not erase backups, other browsers or provider retention copies.

Sharing requires an active online copy. Choose which fields to include for an activity. Recipients need access to the protected Site and the current link. An owner-only Site may prevent other people from viewing even a valid link. Keep it private if sharing is unnecessary. A new link replaces the old link. Revoke a link to stop future access. A viewer may already have saved the information. GPS coordinates can reveal home, work or routines even when a title is hidden.

## Technical architecture

Puls uses TypeScript, React 19, Vinext with Vite, Tailwind CSS, a Cloudflare-compatible Worker, Zod, Drizzle, SQLite-compatible D1, the Garmin FIT SDK, fflate and Leaflet. The lockfile records the precise dependency versions. The app uses Next-compatible route conventions. Use the package scripts to start the intended runtime.

```mermaid
flowchart TD
  W["Band, watch or bike computer"] --> G["Garmin Connect"]
  G -->|Requested data| A["Garmin route"]
  A -->|Normalized records| U["Puls in your browser"]
  F["Local files and manual entries"] --> U
  U <--> I["IndexedDB"]
  U <-->|Optional sync| C["Cloud route"]
  C <-->|Encrypted content| D["Private D1 database"]
  U -->|Selected area or date| M["Map and weather services"]
```

| Area | Source | Responsibility |
| --- | --- | --- |
| Startup | [page.tsx](app/page.tsx), [cadans.tsx](app/cadans.tsx) | Host identity, navigation, first run, persistence and refresh lifecycle |
| Data model | [core.ts](app/core.ts), [records.ts](app/records.ts) | Day and activity types, merging, synthetic demo and validation |
| Ingestion | [import.ts](app/import.ts), [garmin.ts](app/garmin.ts), [delta.ts](app/delta.ts) | Format detection, sensor normalization, missing details and refresh selection |
| Browser state | [store.ts](app/store.ts), [choice.ts](app/choice.ts), [locale.ts](app/locale.ts) | IndexedDB, local vault, backup envelope, preferences and language |
| Analytics | [personal.ts](app/personal.ts), [condition.ts](app/condition.ts), [insights.ts](app/insights.ts) | Comparisons, derived scale values and training curves |
| Timelines | [sleep-timeline.ts](app/sleep-timeline.ts), [route-data.ts](app/route-data.ts), [ride.ts](app/ride.ts) | Interval handling, playback, pauses, route comparison and weather |
| Server | [worker](worker/index.ts), [Garmin handler](app/sync.ts), [cloud handler](app/cloud-server.ts) | Request handling, validation, access controls and storage |
| Replication | [cloud-model.ts](app/cloud-model.ts), [cloud-client.ts](app/cloud-client.ts) | Record keys, changes, pagination and conflict handling |
| Database | [schema](db/schema.ts), [migrations](drizzle) | Application tables, unique links and revision indexes |

### HTTP and storage contracts

Both API routes receive same-origin JSON POST requests. The browser sends an operation header and the host supplies identity. The origin and operation checks complement host authentication. They cannot establish a trusted identity by themselves.

- `/api/garmin` uses `X-Cadans: sync`. The request chooses daily summaries, a selected night, VO₂max history, delta parts, an archive cursor or a numeric activity file ID. Identity and input checks precede the request to Garmin. Server diagnostics report the stage and status. Never include a key in a URL.
- `/api/cloud` uses `X-Puls: database`. Operations include status, activation, reading, writing, managing a track and confirmed removal. The separate viewer flow requires an authenticated visitor and a valid current link. The server projects permitted fields, including individual samples.
- Identifiers such as `cadans`, `X-Cadans` and the IndexedDB name are retained for compatibility. Renaming them can strand backups or local state.

Each database starts with the following empty tables. Schema snapshots and the migration journal are development metadata.

| Table | Purpose |
| --- | --- |
| puls_account | Single owner subject, generation, revision and update time |
| puls_days | Day records keyed by calendar date |
| puls_activities | Workouts keyed by Garmin ID or local ID |
| puls_preferences | Profile, favourite cards and last synchronization time |
| puls_tracks | Current activity links and the selected sharing mask |

Record contents are sealed on the server with AES-GCM using a fresh IV and the generation and record identity as associated data. The server can read them. Record IDs, dates in keys, revisions, owner binding and share metadata remain visible to the storage layer. A null record is a deletion marker so other devices can catch up. A new generation distinguishes a recreated account from an earlier copy. Writes use revision checks to prevent a stale device from silently replacing a newer version.

For a new database, verify these counts **before activation**. Run this read-only query on the new instance only. Every result should be zero. After activation an account row is expected.

```sql
SELECT 'puls_account' AS table_name, COUNT(*) AS rows_found FROM puls_account
UNION ALL SELECT 'puls_days', COUNT(*) FROM puls_days
UNION ALL SELECT 'puls_activities', COUNT(*) FROM puls_activities
UNION ALL SELECT 'puls_preferences', COUNT(*) FROM puls_preferences
UNION ALL SELECT 'puls_tracks', COUNT(*) FROM puls_tracks;
```

## Development and tests

Use fabricated data for development. No live Garmin account, production database or real user secrets are required for these checks.

```sh
npm ci --include=dev --include=optional
npm run verify
```

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | TypeScript contracts without writing application JavaScript |
| `npm test` | Node test runner with tsx and Europe/Brussels time, synthetic Garmin responses and in-memory SQLite |
| `npm run build` | Production Worker and client bundles |
| `npm run test:worker` | Compiled API routes inside workerd against an isolated service fixture. Build first. |
| `npm run verify` | Type check, tests, build and compiled Worker tests in sequence |
| `npm run check:release` | Git index review for private files, literal secrets, deployment identifiers, reviewed image hashes and empty migrations. Requires a Git checkout. |
| `npm run db:generate` | Generate a migration after an intentional schema edit. Inspect it before applying it anywhere. |

The initial publication suite contains 156 Node tests plus the compiled Worker check. It covers sleep intervals and clock changes, activity merging, map gaps, scale precedence, translations, offline reports, stale revisions, cloud deletion, authentication failures and all 32 activity sharing masks. HTTP errors in the Worker fixtures intentionally produce diagnostic codes. These tests do not certify every device, live Garmin availability or a particular host's configuration.

Before submitting a change, try a clean browser profile, enable and disable the demo, switch languages, reload, import a fabricated file and test a missing field. If changing storage, also exercise two independent browser profiles. The release scanner checks the staged snapshot. It cannot certify old commits or replace human review. Review all commits before pushing a branch.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| Empty dashboard | A new installation starts empty. Turn on the demo or import a file. Confirm the selected day. |
| Local API asks for sign-in | Open the local mock sign-in URL on the same origin. On Sites, renew the real session. |
| The production build asks for ChatGPT sign-in locally | Use the dev command for local use. The production dashboard expects a trusted identity gateway. |
| Access denied after deployment | Check owner-only access, the verified owner email and the server settings. Never relax access or hard-code identity headers. |
| Storage reports setup unavailable | Check DB, the migration state, PULS_OWNER and PULS_SEAL. Preserve the previous seal on upgrades. |
| Garmin refuses a key or returns 429 | Check expiry or revocation at Garmin. Wait before retrying a rate-limited request. Avoid repeated reconnects. |
| Sleep totals without a graph | Request the night or import a daily wellness file with actual stage intervals. |
| Browser looks empty after an update | Check the exact hostname, port and browser profile before clearing anything. Restore a backup only after checking the original origin. |
| Install or build fails on another OS | Use Node 24, a fresh checkout and npm ci with optional dependencies. Avoid copying node_modules across platforms. |

## Community and licensing

Open a [bug report](.github/ISSUE_TEMPLATE/bug.md), propose a [feature](.github/ISSUE_TEMPLATE/feature.md) or submit a pull request. Explain the goal, current behaviour, proposed result, trade-offs and reproduction or verification steps. Include tests and use invented records. Read [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) before posting.

Puls is source-available under the [Puls Personal Use License 1.0](LICENSE). Personal copies, non-commercial forks and community contributions are welcome. Commercial exploitation, business use, paid coaching and running a service for other people are excluded. Third-party terms still apply, including those of Garmin, Leaflet, [shadcn](vendor/shadcn-tailwind-4.13.0.LICENSE.md) and the [Sites Vite plugin](scripts/vite/sites-vite-plugin.LICENSE). This is an independent community project. Garmin product names identify compatible data sources. No vendor endorsement is implied.

### Topics and search terms

**Devices and files** · Garmin Connect Personal API, Garmin CIRQA, Garmin watch dashboard, Garmin FIT SDK, FIT file viewer, GPX route player, TCX activity import, Garmin wellness export, activity CSV, workout archive.

**Training and wellness** · cycling analytics, running journal, strength training log, multisport calendar, training load, VO₂max trends, heart rate variability (HRV), resting heart rate, Body Battery, sleep tracking, REM sleep, recovery, skin temperature, body composition, activity heatmap, heart rate zones, GPS replay and power analysis.

**Software** · self-hosted fitness tracker, personal health dashboard, local-first web app, IndexedDB, React, TypeScript, Vinext, Vite, Cloudflare Workers, D1, SQLite, Drizzle ORM, ChatGPT Sites, OpenStreetMap and Leaflet.
