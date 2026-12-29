# Puls · your own Garmin dashboard for daily health and training

Puls turns your Garmin Connect data into one clear answer every morning: how recovered you are, what fits today and why. Behind that answer sit your night, your heart, your training and your own normal, all on one phone screen at a time.

Version 27 runs in **two homes from one codebase**:

| | In Claude | In ChatGPT |
| --- | --- | --- |
| What it is | A private page (artifact) in your Claude account | A private ChatGPT Site |
| Garmin | Through your own small server, added as a connector named **Puls** | Through the Site's own server |
| Where your data live | This browser and the private database of the page | This browser and, if you turn it on, the Site's database |
| Questions | Ask Claude inside Puls | Copy a summary of the day into a chat |
| Install | [Install in Claude](#install-in-claude) | [Install in ChatGPT](#install-in-chatgpt) |

[Screens](#screens) · [Connect Garmin](#connect-your-garmin) · [How Puls calculates](#how-puls-calculates) · [Privacy](#privacy-and-backups) · [Architecture](#architecture) · [Troubleshooting](#troubleshooting) · [Versions](#version-history)

| Today | Why this verdict | Your night |
| :---: | :---: | :---: |
| [![Today with the verdict of the day, Body Battery and recovery](docs/screenshots/today.jpg)](docs/screenshots/today.jpg) | [![Every reason behind the verdict, with its points](docs/screenshots/why.jpg)](docs/screenshots/why.jpg) | [![Sleep stages and recovery signals against your own normal](docs/screenshots/night.jpg)](docs/screenshots/night.jpg) |

*All screenshots show the built-in example. Every value in them is invented.*

> **Current release · v27 · 29 December 2026.** New screens, a new calculation core and a second home in Claude. [What changed and how to upgrade](CHANGELOG.md).

Each person needs a separate private installation and their own Garmin account. The repository contains source code, empty database migrations, tests with invented data and artwork. [Personal, non-commercial use only](LICENSE).

## Screens

Four tabs, each with one sentence on top that tells you what you see.

| Tab | What it answers |
| --- | --- |
| **Today** | How recovered am I and what fits today? Body Battery now, five recovery signals, how you feel, what you did, training load, tonight's bedtime, movement of the week and everything else that was measured. |
| **Recovery** | *Night*: stages, signals against your normal, HRV over a week, rhythm of seven nights, sleep debt and tonight's plan. *Energy*: Body Battery, stress and heart rate through the day, what charged you and what training cost. |
| **Training** | Load per week against your usual week, list, calendar, records and strength progress, easy versus hard, fitness and fatigue, and the way to your race goal. |
| **Trends** | Any measurement over 4 weeks to a year with your normal as a band, what works for you, fitness, and a weekly report you can copy or save as pdf. |

| Energy | Training | Trends |
| :---: | :---: | :---: |
| [![Body Battery through the day with sleep and training marked](docs/screenshots/energy.jpg)](docs/screenshots/energy.jpg) | [![Weekly load against the usual week and the list of workouts](docs/screenshots/training.jpg)](docs/screenshots/training.jpg) | [![HRV over twelve weeks with the personal normal as a band](docs/screenshots/trends.jpg)](docs/screenshots/trends.jpg) |

| A ride | Its climbs | A run |
| :---: | :---: | :---: |
| [![Ride with route, speed, time, power and heart rate](docs/screenshots/ride.jpg)](docs/screenshots/ride.jpg) | [![Detected climbs with length, gradient, time and power](docs/screenshots/climbs.jpg)](docs/screenshots/climbs.jpg) | [![Splits per kilometre and pace, heart rate and altitude](docs/screenshots/run.jpg)](docs/screenshots/run.jpg) |

| Records and intensity | Light theme | Light night |
| :---: | :---: | :---: |
| [![Fastest runs, longest activities, easy and hard, fitness](docs/screenshots/records.jpg)](docs/screenshots/records.jpg) | [![Today in the light theme with a winter photo](docs/screenshots/today-light.jpg)](docs/screenshots/today-light.jpg) | [![Night in the light theme](docs/screenshots/night-light.jpg)](docs/screenshots/night-light.jpg) |

Dutch is the source language. English, German and French are complete. Colours always mean the same thing: green is energy, purple is sleep, blue is heart, orange is training and red is a warning.

## Install in Claude

You need a Claude account, a Garmin account that can create a [personal API key](#connect-your-garmin) and a place for a small server. The free plan of [Render](https://render.com) is enough. The page in Claude cannot reach Garmin by itself, so this server passes the questions on. It keeps no database, no files and no key.

### 1. Start your server

1. In Render choose **New → Blueprint** and select this repository. [`render.yaml`](render.yaml) describes the rest: one free web service in Virginia. Render makes the secret `PULS_SEAL` itself, so nobody sees it.
2. Open the address of the service. The page says that the server is awake, whether Garmin talks to it, and shows the address that ends in `/mcp`. You need that one twice below.

`render.yaml` names the branch to follow. Change `branch` when you use another one. The region matters, see [When Garmin refuses the server](#when-garmin-refuses-the-server). Render only follows new commits by itself when your GitHub account is connected there. Otherwise choose **Manual Deploy** after an update.

Another machine with Node 22 or newer works as well: `npm run build:server`, then `npm run start:server` with `PULS_SEAL` (at least 32 random characters) and `PUBLIC_URL` set. [`connector/worker.ts`](connector/worker.ts) is the same server for Cloudflare Workers.

### 2. Publish the page

Give Claude access to the repository and send this.

```text
Install Puls from https://github.com/DavyPul/Puls as a private artifact for me.

1. Run npm ci --include=dev --include=optional and npm run verify.
2. Build the page with the address of my server:
   PULS_SERVER=https://MY-SERVICE.onrender.com/mcp npm run build:claude
3. Publish every file in out/claude as one new artifact named Puls. Keep the
   file names, index.html is the start page. Keep it private to me.
4. Declare these capabilities: db, user, downloads and sample, all empty, and
   mcp for the server named "Puls" with the tools puls_status, puls_day,
   puls_range, puls_activities, puls_extra, puls_file, puls_weather, puls_map.
5. Show me the link. Do not ask for my Garmin key.
```

To update later, ask Claude to do the same for the same artifact. Your data stay, because they belong to the page and not to its files.

### 3. Connect

1. Create a key at Garmin, see [Connect your Garmin](#connect-your-garmin).
2. Open the address of your server and wait until it says that it is awake. A sleeping server can make the next step fail.
3. Open [your connectors in Claude](https://claude.ai/customize/connectors), choose **Add → Add custom connector**, name it exactly **Puls** and paste the address that ends in `/mcp`.
4. Claude opens a page of your own server. Paste the Garmin key there and nowhere else.
5. Open the page Puls and press **I am connected, get everything**. Claude asks once whether the page may use the connector.

The last four weeks arrive first. A year of days and the recordings of the last two months follow quietly while the page is open. On your phone the page opens in the Claude app. Connectors belong to your account, so you do this once.

## Install in ChatGPT

You need access to **Sites**, see the [official guide](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites). Download the [source as a ZIP](https://github.com/DavyPul/Puls/archive/refs/heads/main.zip) or choose the repository through ChatGPT's GitHub connection, open a new conversation and send the prompt with it.

```text
@Sites Build and install Puls as my own private ChatGPT website.

Source: https://github.com/DavyPul/Puls (main branch), or the attached source ZIP.
Read README.md and use the actual project code. Locate the project root
containing package.json, app/, worker/ and drizzle/. Preserve all features,
translations and the lockfile. Do not create a mock-up.

1. Prepare and verify the clean source in an isolated checkout. If using a ZIP,
   initialise a local Git index for the release audit. Before adding any
   installation-specific settings, run npm run check:release.
2. Create a NEW ChatGPT Site with a unique project identity and owner-only
   access via ChatGPT sign-in. Do not modify the public GitHub repository
   or any of my existing Sites.
3. Provision a NEW private D1 database bound as DB. Apply all SQL migrations
   in drizzle/ in filename order. Verify that puls_account, puls_days,
   puls_activities, puls_preferences and puls_tracks each contain 0 rows.
   Do not copy a database, backups, sample records or any existing Site config.
4. Configure the generated project identity in the new Site's private
   hosting manifest for a server-backed Worker. Set PULS_OWNER to my verified
   Site owner email using private runtime configuration. Generate a new
   cryptographically random 32-byte value, encode as Base64, and store it as
   the server secret PULS_SEAL. Never display or commit the secret values.
   If my verified owner identity or a required capability is unavailable,
   ask me to confirm it securely or explain the blocker.
5. Install the exact locked dependencies including development and optional
   packages (npm ci --include=dev --include=optional). Run npm run verify,
   which checks TypeScript, unit tests, the production build and Worker tests.
   Fix build or test failures before deploying. Leave demo mode, Garmin
   connection and online storage off.
6. Build and deploy the tested Worker through ChatGPT Sites with owner-only
   access, and verify the deployment. Never make my personal Site public.
   Return the private Site URL, test results, empty database row counts,
   the access checks I still need to do, and a short first-use checklist.

Do not ask for my Garmin key, password, health files or account exports in
this conversation. I will link my own Garmin account inside my private app.
```

ChatGPT should return a private address and the results of the checks. If it stops halfway or only shows a preview, send this in the same conversation.

```text
Continue the Puls installation using the same new Site and database.
Complete any missing configuration, migrations, tests and private
deployment. Report what succeeded and any remaining blockers.
Keep my secrets private and do not reset or replace any existing data.
```

Check four things before you add your own data: only you have access under **Share**, a private window that is not signed in shows a sign-in screen, the report shows zero rows in all five tables, and Puls opens empty. Then open **Settings → Garmin** and paste your key, or look at the example first.

To see the same history on another device, open **Settings → Your data** on the device that has it and choose **Keep online too**. Do the same on the second device. Add Puls to the home screen of your phone from the menu of your browser.

### Update an existing Site

Make a backup first. Then use the original conversation or choose the Site for editing.

```text
@Sites Update my existing Puls Site using the supplied source.
Identify the current Site before making any change. Keep the same Site,
URL, private audience, owner, DB binding, records and PULS_SEAL.
Preserve existing browser storage names, backup compatibility and settings.
Do not create a replacement Site or start from an empty database.
Compare the migrations with the installed version. Apply only pending,
non-destructive migrations. Stop and explain any risk of data loss first.
Run the checks and build. Show me the private preview and a summary of
changes before deploying the update to the existing private Site.
Do not include personal data or secret values in your reply.
```

## Connect your Garmin

Puls reads what Garmin Connect knows about you, from a watch, a band such as the CIRQA or a cycling computer. It is read-only and never changes your Garmin account.

1. Read the [Garmin Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/), then open [Personal API key](https://connect.garmin.com/app/settings/personalApiToken) in Garmin Connect on the web. Choose **Create key** with a validity of one year. Garmin shows it once.
2. In Claude, paste it on the page of your own server. On a Site, paste it under **Settings → Garmin**. Never use your Garmin password and never put the key in a chat.
3. To stop, delete the key in Garmin Connect or remove the connector.

### What Puls fetches

- **When you open Puls, come back to it, pull down or tap the line under the date.** While it stays open it looks again every ten minutes. Body Battery and the summary of the day come first, the rest follows.
- **Yesterday once more.** Every day gets a final read after midnight. The week before is read again a few times a day, so a band that was offline or a workout you approved later still arrives.
- **A year of history**, four weeks at a time in the background, and the recordings of the last 60 days. **Settings → Garmin** fetches all your older workouts.
- When Garmin asks to wait, Puls waits and says until when. What already arrived stays.

What you see depends on your device. Without a power meter there is no power, and without coordinates there is no route. Garmin's Personal API shares the totals of sleep stages, not always the course per hour. Import the original sleep file if you want that too.

### When Garmin refuses the server

Since early December 2026 Garmin answers many data centres with an empty error when they exchange a key for a day token, whatever the key. Reports of what still works name Amazon's region in Virginia, home connections and Google Apps Script. That is why `render.yaml` chooses Virginia. This can change at any time and only your own key can show whether it works.

If Puls says **Garmin refuses the server** for longer than a day, use the relay. It only makes that one exchange from your own Google account.

1. Open [script.google.com](https://script.google.com), make a new project and paste [`connector/relay/Code.gs`](connector/relay/Code.gs).
2. Add the script property `RELAY_SECRET` with a long random value and deploy it as a web app that runs as you and is open to anyone.
3. Give the server its address as `GARMIN_RELAY_URL` and the same secret as `GARMIN_RELAY_SECRET`.

### Without Garmin

**Settings → Your data → Read files** takes a Puls backup (json), FIT, GPX, TCX, CSV and ZIP, up to 25 MB per file. Workouts that you already have are completed, not doubled. You can also add a workout, a night, a weigh-in, a temperature or your diary by hand.

## How Puls calculates

Puls compares you with yourself, never with other people. **Settings → How does Puls calculate?** lists every rule with its source.

| What you see | How it is made |
| --- | --- |
| **Normal** | The median of your own 28 days before that day, plus or minus 1.5 times the usual spread (median absolute deviation, with a small minimum per measurement). HRV on a logarithmic scale. From 7 nights a wider, provisional band. From 14 nights the full one. [normal.ts](health/normal.ts) |
| **Recovery, 0 to 100** | Five night signals against your normal: HRV 35%, resting heart rate 25%, sleep 25%, breathing 10%, skin temperature 5%. 75 is an ordinary day. At least three signals and 65% of the weight. [verdict.ts](health/verdict.ts) |
| **The verdict** | Recovery, warning signs, how you feel, a short night, sleep debt, HRV over a week, a hard day yesterday, load of the week and days in a row each add or remove points. The sum decides: train hard, as planned, easy or rest. The app shows every reason. |
| **Warning signs** | Resting heart rate, HRV, breathing and skin temperature together. One odd value means little, two or more in one night can come before a cold or overload. With a likely cause from your diary. Never a diagnosis. |
| **What fits today** | Your usual week (the median of earlier weeks) minus what the last six days already took, never much more than your hardest recent days and less after a hard day. In minutes per sport, from your own load per minute. [load.ts](health/load.ts) |
| **Training load** | Garmin's own load. If a workout has none, Puls estimates it on your own scale from heart rate, then from how hard it felt, then from its length, and says so. |
| **Fitness and fatigue** | Exponential averages of daily load over 42 and 7 days. |
| **Sleep debt and bedtime** | What you missed over seven nights against the need that Garmin gives per night. Bedtime counts back from when you get up. [sleep.ts](health/sleep.ts) |
| **Regularity** | The Sleep Regularity Index over 14 nights: how likely you are asleep or awake at the same minute on two days in a row. |
| **Race goal** | Your fastest 5, 10 or 21 km of four months with Riegel's rule, or your VO₂max. Training paces follow Daniels and Gilbert. The next long run stays within 10% of the longest of the past 30 days. [running.ts](health/running.ts) |
| **What works for you** | Nights with and without something from your diary or training, each first compared with your normal at that time. A permutation test with a correction for many questions at once. Puls says "clear" or "possible", or that there is nothing. [habits.ts](health/habits.ts) |
| **Climbs** | At least 250 m, 15 m up and 3% on average, from smoothed altitude. Compared with earlier passes in the same direction. [cycling-analysis.ts](app/cycling-analysis.ts) |
| **Heart rate drift** | Heartbeats per unit of work in the second half against the first, only when both halves were equally hard. [track.ts](health/track.ts) |

A watch estimates. Total sleep is fairly accurate, stages and VO₂max are less so. A missing measurement stays missing and is never filled in. Puls is a personal journal and not a medical device. See your doctor if you have complaints.

## Privacy and backups

| Place | What is there | Who can read it |
| --- | --- | --- |
| This browser (IndexedDB `cadans-private`) | Days, workouts, recordings, diary, settings | Anyone with your unlocked device |
| Private database of the page in Claude | The same, one compressed document per month and one per recording | Only you, also if you share the page |
| D1 database of your Site | The same, sealed with `PULS_SEAL`, only after you turn it on | You and the operator of the Site |
| Your Garmin key, in Claude | Sealed inside the connector. Your server can open it for the length of a request | Not Claude, not the page |
| Your Garmin key, on a Site | Encrypted in this browser, only if you choose to remember it | Anyone with your unlocked browser |
| GitHub | Code and invented test data | Everyone |

What leaves your device, and to whom:

- **Garmin**: your key in exchange for a day token, and questions about dates and activities. Answers are never cached and never logged.
- **OpenFreeMap**, only when you show streets or look up the name of a climb: which map squares you want. In Claude your server asks, so the map service does not see your address either. Your route is drawn on your own device. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), via [OpenMapTiles](https://openmaptiles.org/).
- **Open-Meteo**, only when you ask for the weather: a place rounded to about 10 km and the dates.
- **Claude**, only when you ask a question inside Puls: a summary of the day with numbers. No name, no place names and no routes.

**Backup.** **Settings → Your data → Make a backup** saves one readable json file with all days, workouts, recordings and your diary, without keys or settings. Read it back in the same or a newer version. Treat it as a medical file and keep it out of GitHub. This is also how you move from a Site to Claude: make a backup there and read it here.

**Sharing** exists on a Site only: one workout with a link, with a choice of what to show. A full route can give away where you live.

## Architecture

```mermaid
flowchart TD
  subgraph One codebase
    UI["ui: screens"] --> Store["client/puls.ts: the only place that changes data"]
    UI --> Health["health: calculations"]
    Store --> Host{"client/host.ts"}
  end
  Host -->|Claude| Page["client/claude.ts"]
  Host -->|ChatGPT Site| Site["client/sites.ts"]
  Page <--> DB["Private database of the page"]
  Page --> Connector["connector: your server"]
  Site <--> D1["D1 of the Site"]
  Site --> Routes["app/api: Site server"]
  Connector --> Gateway["app/garmin-gateway.ts"]
  Routes --> Gateway
  Gateway --> Garmin["Garmin Connect"]
  Store <--> Local["IndexedDB on this device"]
```

| Folder | What it does |
| --- | --- |
| [ui](ui) | Screens, charts and texts. Knows nothing about where it runs. Every sentence is Dutch in the code, [words.ts](ui/words.ts) has the other languages. |
| [health](health) | Pure calculations on one [book](health/book.ts) of days and workouts. No screens, no network. |
| [client](client) | [puls.ts](client/puls.ts) holds the state, the queue of changes and the order of fetching. [mirror.ts](client/mirror.ts) copies to the private database in Claude. |
| [app](app) | Data model, import of files, Garmin formats, IndexedDB, and the pages and routes of the Site. |
| [claude](claude) | The start page and build for Claude. |
| [connector](connector) | The server for Claude: MCP tools, sign-in and the page for the Garmin key. |
| [worker](worker), [db](db), [drizzle](drizzle) | Entry point and database of the Site. |

### The connector

A small MCP server without storage, written against web standards. Claude signs in with OAuth 2.1 (PKCE, registration or Claude's published identity). The page for the key belongs to your server. After a test at Garmin, the key travels back to Claude inside a token sealed with AES-256-GCM under `PULS_SEAL`. Only Claude itself can receive a code. The day token of Garmin is sealed for the page in the same way, so a server that slept does not have to ask for a new one.

| Tool | Reads |
| --- | --- |
| `puls_status` | Whether Garmin can be reached |
| `puls_day`, `puls_range`, `puls_activities` | One day, up to 28 days, older workouts |
| `puls_extra` | Heart rate zones, VO₂max history, steps, one night |
| `puls_file` | The original recording of one workout |
| `puls_weather`, `puls_map` | Open-Meteo and OpenFreeMap |

You can use the same connector in a normal conversation with Claude, for example "compare my sleep of the last two weeks".

| Setting | Needed | Meaning |
| --- | --- | --- |
| `PULS_SEAL` | yes | At least 32 random characters. A new value means that you connect again. |
| `PUBLIC_URL` | outside Render | The public address of the server |
| `GARMIN_RELAY_URL`, `GARMIN_RELAY_SECRET` | no | The relay for the exchange of the key |

### Two devices

In Claude every device writes to the same private database. Days and workouts sit in one document per month with a revision, so a phone only reads what changed. One device writes at a time and changes are merged field by field: a weigh-in on your phone and a note on your laptop both stay. A change is stored on your device at once and copied a moment later. On a Site this copy is optional and Puls asks what to keep when both sides changed the same thing.

### Database of the Site

A new Site starts with five empty tables. The schema is the same as in v26. Contents are sealed with AES-GCM and bound to their record. Identifiers, dates and revisions stay readable for the storage layer.

| Table | Purpose |
| --- | --- |
| puls_account | Single owner subject, generation, revision and update time |
| puls_days | Day records keyed by calendar date |
| puls_activities | Workouts keyed by Garmin ID or local ID |
| puls_preferences | Profile, favourite cards and last synchronization time |
| puls_tracks | Current activity links and the selected sharing mask |

Record contents are sealed on the server with AES-GCM using a fresh IV and the generation and record identity as associated data. The server can read them. Record IDs, dates in keys, revisions, owner binding and share metadata remain visible to the storage layer. A null record is a deletion marker so other devices can catch up. A new generation distinguishes a recreated account from an earlier copy. Writes use revision checks to prevent a stale device from silently replacing a newer version.

Run this on a **new** installation only. Every result should be zero.

```sql
SELECT 'puls_account' AS table_name, COUNT(*) AS rows_found FROM puls_account
UNION ALL SELECT 'puls_days', COUNT(*) FROM puls_days
UNION ALL SELECT 'puls_activities', COUNT(*) FROM puls_activities
UNION ALL SELECT 'puls_preferences', COUNT(*) FROM puls_preferences
UNION ALL SELECT 'puls_tracks', COUNT(*) FROM puls_tracks;
```

A Site needs three settings that must survive every update: the `DB` binding, `PULS_OWNER` with the verified address of the owner, and `PULS_SEAL` with 32 random bytes in Base64. Losing the last one makes the stored data unreadable.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| **The server is waking up** | A free server sleeps after a quarter of an hour. Wait up to a minute. |
| **Your server does not answer** | Claude could not wake it. Open it once with the button in Puls and try again. |
| **Garmin is not connected yet**, although you added the connector | The name must be exactly **Puls**. Check it under your connectors in Claude. |
| **Connectors do not work here** | Open the page as its owner in the Claude app or on claude.ai. A shared copy or a preview cannot use them. |
| **Connect Garmin again** | The key has expired or was deleted. Make a new one and connect once more. |
| **Garmin refuses the server** | See [above](#when-garmin-refuses-the-server). Your data stay. |
| **Garmin asks for a pause** | Too many questions. Puls shows from when it works again. |
| Last night is missing | Sync your watch or band with Garmin Connect first, then pull down. |
| A verdict is provisional | Puls needs seven nights for a first and fourteen for a full comparison. |
| Everything is gone on a Site | Check the address and the browser profile first. Do not clear anything. Then look under **Settings → Your data**. |
| ChatGPT cannot build it | Ask it to read the failed step, keep the same Site and database, and try again with the lock file. |

When you ask for help, describe the screen and the code. Leave out keys, private addresses, backups and routes.

## Development

Node 22.13 or newer and invented data are all you need.

```sh
npm ci --include=dev --include=optional
npm run verify
```

| Command | What it does |
| --- | --- |
| `npm run dev` | The Site version on your own machine |
| `npm run build:claude`, then `npx tsx tests/e2e/harness.ts` | The Claude version with a stand-in for Claude and Garmin around it, on port 4600 |
| `npm test` | All tests: calculations, Garmin formats, storage, the connector from sign-in to file, both homes from start to finish, and every screen as text in four languages, also with holes in the data |
| `npm run words` | Sentences that still need a translation |
| `npm run build`, `npm run test:worker` | The Site and its compiled routes |
| `npm run build:server` | The connector as one file |
| `npm run verify` | Types, tests and all builds |
| `npm run check:release` | Looks for private files, secrets and unknown images in what you are about to commit |

The tests use invented Garmin answers. They cannot promise that Garmin accepts a server or that every device shares everything. Read [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) before you post something.

## Version history

[Changelog and upgrade notes](CHANGELOG.md). Version numbers follow the builds of the app. The first public release was v19.

| Version | What was added or improved |
| --- | --- |
| [**v27**](CHANGELOG.md) | **Runs in Claude and in ChatGPT Sites from one codebase.** Rebuilt screens with one verdict a day, a new calculation core, an own Garmin connector for Claude, automatic private copy between devices, sleep rhythm, training plan for today, race goal, personal patterns and corrected Garmin history. |
| [**v26**](CHANGELOG.md) | Named climbs, running splits, eight seasonal backgrounds, check-in, revised recovery and training inputs, Garmin session reuse and automatic local storage upgrade. |
| [v25](https://github.com/DavyPul/Puls/commit/3dbfb4a11c74764e246d918b4822287c532e432d) | **Cycling report** at the top of every bike activity; **automatic climb detection**, gradient-coloured elevation profiles, elapsed time, power, heart rate, cadence, W/kg and GPS-based comparison with previous climbs. Route comparison, first-versus-last-third power, steady-effort heart-rate drift, best 20-minute power, wind and recovery. No new storage or API calls for the analysis. |
| [v24](https://github.com/DavyPul/Puls/commit/c06c124a2eb532622d4cb9d332b67607a4f0935a) | Recover Garmin activities approved after their original date by checking a rolling seven-day activity window; preserve existing tracks and the exact health-data refresh window. |
| v23 | Prioritize Body Battery in streamed refresh responses; refresh when returning to the app; reconcile new daily summary values with timed measurements and keep their timestamps distinct. |
| v22 | Improve Body Battery source selection; preserve newer recorded measurements, retry the daily summary when the timeline is stale, and show data-source freshness. |
| [v21](https://github.com/DavyPul/Puls/commit/6c4c9892233ca0222c78e057b5fcd1589b68ff6c) | Default weekly step bars (Monday–Sunday) with week navigation; fetch only missing visible-day totals; keep recorded hourly detail and distinguish zero, missing and future data. |
| [v20](https://github.com/DavyPul/Puls/commit/5762622b32f095d68e8c7d4bdb082b9ca4cd920c) | 24-hour step bars and optional minute detail from recorded intervals; preserve totals, gaps, corrections and clock changes. |
| [v19](https://github.com/DavyPul/Puls/commit/2548a8f724dc774bf31ae04368434b773bbf9519) | First public source release. Four interface languages and remembered choices, body-composition entry, more colourful themes, four-week/month calendar, detailed workout charts, route/weather comparison, 28-day personal signals, patterns, cardiovascular trends, recovery and weekly report. |
| v18 | Dynamic stadium and Body Battery ring, full interactive route map, stable real-time GPS replay with pauses and gaps; remove the manual activity recording function. |
| v17 | Seven-night sleep rhythm with stage timing and zoom; request only missing sleep detail, preserve complete timelines. |
| v16 | Incremental foreground, reopen and pull-to-refresh sync; latest timed Body Battery; remove unsupported device-battery display; privacy controls per activity and private share links. |
| v15 | Expand incremental Garmin synchronization, activity files and GPS route replay, activity detail, HRV and sharing; introduce experimental recording (later removed in v18). |
| v14 | Detailed night timeline (awake, REM, light and deep), exact intervals, missing-data handling and supported Garmin sleep-file import. |
| v13 | Refined home and recovery experience, unified navigation and date selection, trends and VO₂max overview, quick links and light/dark theme improvements. |
| v12 | Puls Coach, local Ask Puls, daily health monitor, training guidance, load log, routines and reports. |

<details>
<summary><strong>Early development: v1–v11</strong> (reconstructed from the first eleven source snapshots)</summary>

These builds predate explicit version labels in the app. The numbering below follows their source chronology; the entries describe observed development changes rather than separately tagged releases.

| Snapshot | Development milestone |
| --- | --- |
| v11 | Activity calendar and visual activity heatmap. |
| v10 | Training build-up curves, VO₂max trends and condition overview; additional oxygen history. |
| v9 | Optional online storage, private account-scoped replication and database migrations; preserve local-first use. |
| v8 | Health and wellness screens, sleep context and temperature entry, strength-training details and supporting explanations. |
| v7 | Rename the prototype from Cadans to Puls and update the installation/home-screen flow. |
| v6 | Refresh the dashboard hero artwork and responsive background contrast. |
| v5 | Light theme, visual refinements and dashboard improvements. |
| v4 | Expanded activity archive fetching, daily and intraday insights, sport categorization and installation controls. |
| v3 | Harden Garmin error handling and redirects; avoid forwarding or logging credentials and measurements. |
| v2 | Improve private-site session handling, local persistence, Garmin refresh and activity detail loading. |
| v1 | Initial personal dashboard prototype: daily measurements, training overview, Garmin import/sync and local record storage. |

</details>

## Licence

Puls is source-available under the [Puls Personal Use License 1.0](LICENSE). Personal copies, non-commercial forks and contributions are welcome. Commercial use, use for a business, paid coaching and running it for other people are not allowed. Terms of others still apply, including those of Garmin, [shadcn](vendor/shadcn-tailwind-4.13.0.LICENSE.md) and the [Sites Vite plugin](scripts/vite/sites-vite-plugin.LICENSE). This is an independent project. Garmin's names identify where the data come from and do not mean that Garmin endorses it.
