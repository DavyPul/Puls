# Puls · Garmin health and training dashboard for ChatGPT Sites

Puls turns your Garmin Connect measurements and workouts into a personal health, training and recovery dashboard. Explore sleep stages, Body Battery, HRV, activity routes, step charts, training trends and weekly reports from your phone or computer. Version 27 adds a more detailed Body Battery timeline and optional background collection.

**Create your own private Puls app with ChatGPT Sites.** Download the source, upload it to ChatGPT and paste the installation prompt below. ChatGPT prepares the server, database and deployment. You do not need to install JavaScript tools, rent a server or provide an OpenAI API key.

[Download the latest source ZIP](https://github.com/DavyPul/Puls/archive/refs/heads/main.zip) · [Install with ChatGPT](#install-with-chatgpt) · [Version history](#version-history) · [Screenshots](#puls-in-demo-mode) · [Connect Garmin](#connect-your-own-garmin) · [Open on your phone](#open-puls-on-your-phone) · [Technical architecture](#technical-architecture) · [Privacy](#privacy-and-backups) · [Troubleshooting](#troubleshooting)

[![Puls v24 dashboard in the light theme, showing the fictional Athlete profile and Body Battery](docs/screenshots/today.jpg)](docs/screenshots/today.jpg)

*Dashboard captured in v24, light theme, built-in demo. The readings in this image are fictional. See the [v27 release notes](CHANGELOG.md).*

## Highlights

| Health and recovery | Training and activity | Everyday use |
| --- | --- | --- |
| Body Battery and HRV history | Activity calendar and training load | Private personal installation |
| Sleep timeline and awakenings | GPS replay with heart-rate effort colours | Garmin refresh on opening, returning or pulling down |
| Personal health baseline and patterns | Compare workouts, power, speed and cadence | Steps per week, hour and minute when recorded |
| Recovery after a cycling session | Automatic climb detection, elevation profiles and past-climb comparison | Automatic ride report from existing data |
| Weigh-ins and body composition | VO₂max, recovery after workouts and weekly report | English, Dutch, German and French; light and dark themes |

Each person needs a separate private installation and their own data source. The repository contains source code, empty database migrations, test fixtures and fictional demo artwork. [Personal, non-commercial use only](LICENSE).

## Version history

> **Current release · v27 · 30 December 2026**
>
> **New** · Inspect Garmin measurement times and separate server observations. See how many new heart rate, Body Battery and stress samples each run added.
>
> **Setup** · Apply migration 0002. Background sync is opt-in. A separate [timer](GARMIN-JOB.md) is required for automatic ten-minute checks.
>
> [Changelog and upgrade notes](CHANGELOG.md) · [Update an installation](#update-an-existing-installation) · [Cycling methods](#how-the-cycling-calculations-work)

The table is maintained newest first. Version numbers follow the application builds; the first public source release was v19. Earlier private development snapshots are summarized for context, not presented as downloadable public releases.

| Version | What was added or improved |
| --- | --- |
| [**v27**](CHANGELOG.md) | Detailed Body Battery charts, separate retrieval times, optional Garmin job, encrypted journal and counts of new samples. |
| [v26](https://github.com/DavyPul/Puls/commit/b5a313781b8f43a4e4d8ebf9aee49a1d195d5dec) | Named climbs, running splits, eight seasonal backgrounds, check-in, revised recovery and training inputs, Garmin session reuse and automatic local storage upgrade. |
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

Future releases should add one row at the top and update the current release notice, screenshots and technical notes as appropriate. For the public commit history, see [GitHub commits](https://github.com/DavyPul/Puls/commits/main/).

## Install with ChatGPT

### Before you start

- A ChatGPT account with access to server-backed **Sites**, preferably using your personal workspace. Open [ChatGPT on the web](https://chatgpt.com/) or in the desktop app. Availability and usage limits vary by account and workspace. See the [official Sites guide](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites).
- Garmin Connect and a supported Garmin Personal API key are optional for the first installation. You can try Puls with its built-in demo or import compatible workout files first.
- Keep your personal measurements and credentials out of GitHub and the installation conversation. You will configure the Garmin connection inside your own private Site.

### 1. Download and attach the source

1. Click [Download ZIP](https://github.com/DavyPul/Puls/archive/refs/heads/main.zip) here, or choose **Code → Download ZIP** on the repository page. Do not extract the ZIP on your phone.
2. Open a new conversation in ChatGPT web or desktop. If you have separate **Chat** and **Work** tabs, open Work.
3. Attach the downloaded ZIP using the attachment button. If you use ChatGPT's GitHub connection instead, select **DavyPul/Puls**, branch `main`.

Your attachment should contain the code, tests and database migrations. Do not attach backups or exports from your own Garmin account.

### 2. Copy the complete installation prompt

Copy everything in the following box and send it in the same conversation as the attached ZIP. The instructions are in English for international users. You can ask ChatGPT to explain the setup in your own language.

```text
@Sites Build and install Puls as my own private ChatGPT website.

Source: https://github.com/DavyPul/Puls (main branch), or the attached source ZIP.
Read README.md and use the actual project code. Locate the project root
containing package.json, app/, worker/ and drizzle/. Preserve all features,
translations, existing UI and the lockfile. Do not create a mock-up.

1. Prepare and verify the clean source in an isolated checkout. If using a ZIP,
   initialise a local Git index for the release audit. Before adding any
   installation-specific settings, run npm run check:release.
2. Create a NEW ChatGPT Site with a unique project identity and owner-only
   access via ChatGPT sign-in. Do not modify the public GitHub repository
   or any of my existing Sites.
3. Provision a NEW private D1 database bound as DB. Apply all SQL migrations
   in drizzle/ in filename order. Verify that puls_account, puls_days,
   puls_activities, puls_preferences, puls_tracks, puls_garmin_job and
   puls_garmin_history each contain 0 rows.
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

Wait for ChatGPT to complete the build and deployment. The result should include an actual private Site URL and verification results. If you only receive a design, static preview or sample code, send the following continuation prompt in the same conversation.

```text
Continue the Puls installation using the same new Site and database.
Complete any missing configuration, migrations, tests and private
deployment. Report what succeeded and any remaining blockers.
Keep my secrets private and do not reset or replace any existing data.
```

### 3. Check your private installation

Before importing personal records, check these items.

| Check | Expected result |
| --- | --- |
| Site access | Open **Share** and confirm only you have access. Leave public and workspace-wide sharing off. |
| Owner session | Open the deployed link while signed in to the account that created the Site. Puls opens with the profile label **Athlete**. |
| Signed-out session | Open the link in a private window where you are signed out. You should see a sign-in or access screen. If you see a dashboard, stop and correct access first. |
| Fresh database | The installation report shows zero rows in each of the seven application tables. The [database section](#database-and-encryption) lists their names. |
| First screen | No activities, measurements or linked Garmin account. You can explore the demo without connecting a device. |

Puls starts in Dutch with the dark theme. Select your initial in the upper-right corner, then **Mijn profiel → Taal → English** to change the language. Choose **Licht** (Light) under **Thema** for the appearance shown here. French, German and Dutch are also available. The app remembers your language and theme in this browser. Some supplemental notes may still use the original Dutch strings.

Under **My profile**, choose **View demo data** to try a fictional week, a sleep chart and a GPS replay. Turn off the demo when you finish. Demo records are generated in memory and kept separate from your personal records.

[![First launch with empty readings, no Garmin connection and no activities](docs/screenshots/first-run.jpg)](docs/screenshots/first-run.jpg)

### 4. Choose how to add your records

| I want to… | What to do in the private Site |
| --- | --- |
| Start with a Garmin CIRQA or watch | Sync the device with Garmin Connect, then [connect your account](#connect-your-own-garmin). |
| Try a single exported workout | Choose **Connect → Backup and files** and [import a file](#import-files-without-connecting). |
| Record a weight measurement | Select **Weigh-in** on Today, enter your weight and save. |
| See the same history on two devices | Follow [Use two devices](#use-two-devices) after adding your first personal records. |

## Puls in demo mode

These **19 overview screenshots** (including the first-launch image above) were captured on 28 December 2026 using the v24 application code from [commit c06c124](https://github.com/DavyPul/Puls/commit/c06c124a2eb532622d4cb9d332b67607a4f0935a). They show the light theme and the built-in fictional **Athlete** profile in a separate test environment. No private Garmin key, account details, personal health records or private Site URL are used. Open any image to see it at full size.

| Today dashboard | Body Battery history |
| :---: | :---: |
| [![Fictional dashboard with Body Battery 82, recovery and workouts](docs/screenshots/today.jpg)](docs/screenshots/today.jpg) | [![Fictional intraday Body Battery timeline and charged and used points](docs/screenshots/energy.jpg)](docs/screenshots/energy.jpg) |

| Sleep stages | Recovery |
| :---: | :---: |
| [![Fictional sleep chart with awake, REM, light and deep stages and seven-night schedule](docs/screenshots/sleep.jpg)](docs/screenshots/sleep.jpg) | [![Fictional recovery score with contributing signals](docs/screenshots/recovery.jpg)](docs/screenshots/recovery.jpg) |

| 28-day personal monitor | Patterns and signals |
| :---: | :---: |
| [![Fictional HRV, resting pulse, respiration, oxygen, temperature and stress ranges](docs/screenshots/monitor.jpg)](docs/screenshots/monitor.jpg) | [![Fictional personal baseline and data requirements for patterns](docs/screenshots/patterns.jpg)](docs/screenshots/patterns.jpg) |

| Weekly and hourly steps | Steps per minute |
| :---: | :---: |
| [![Daily step bars over seven days and 24 hourly bars](docs/screenshots/steps.jpg)](docs/screenshots/steps.jpg) | [![Sixty minute bars within a selected hour](docs/screenshots/steps-minute.jpg)](docs/screenshots/steps-minute.jpg) |

| Activity calendar | GPS replay |
| :---: | :---: |
| [![Monthly training calendar and recent workouts](docs/screenshots/activities.jpg)](docs/screenshots/activities.jpg) | [![Fictional cycling route with heart-rate colours, OpenStreetMap attribution and replay controls](docs/screenshots/route.jpg)](docs/screenshots/route.jpg) |

| Detailed training graphs | Compare workouts |
| :---: | :---: |
| [![Recorded demo power and speed plotted over elapsed time](docs/screenshots/workout-charts.jpg)](docs/screenshots/workout-charts.jpg) | [![Comparison of two fictional rides with speed and heart rate differences](docs/screenshots/compare.jpg)](docs/screenshots/compare.jpg) |

| Fitness and VO₂max | Weekly report |
| :---: | :---: |
| [![Training buildup and VO2max over the selected time window](docs/screenshots/training-trends.jpg)](docs/screenshots/training-trends.jpg) | [![Seven-day report of training time, recovery, sleep and notable readings](docs/screenshots/weekly-report.jpg)](docs/screenshots/weekly-report.jpg) |

| Goals | Body composition |
| :---: | :---: |
| [![Weekly training goals and progress](docs/screenshots/goals.jpg)](docs/screenshots/goals.jpg) | [![Empty weigh-in form with body weight, fat, water, muscle and bone mass](docs/screenshots/weigh-in.jpg)](docs/screenshots/weigh-in.jpg) |

| Profile and language | Connect Garmin |
| :---: | :---: |
| [![Profile Athlete, language, light mode and online storage settings](docs/screenshots/settings.jpg)](docs/screenshots/settings.jpg) | [![Garmin connection form with empty personal API key input](docs/screenshots/connect-garmin.jpg)](docs/screenshots/connect-garmin.jpg) |

The demo does not populate the production database. After exploring, return to **My profile → Disable demo data**. Your new installation remains empty until you import or enter your own records.

## Open Puls on your phone

1. Open the **deployed private link** in your phone's browser. Sign in with the ChatGPT account that owns the Site.
2. In [Chrome on Android](https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DAndroid), open the browser menu and choose **Add to Home screen** or **Install app** if offered. On [iPhone](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios), use Safari's **Share → Add to Home Screen** option when available.
3. Launch Puls from that icon. Keep the private link bookmarked as well. If the session expires, sign in again with the same account.

For daily use, open the existing Site. You can also find it under **Sites** in ChatGPT when that section is available. You only need the installation conversation again to change or update the app. The home-screen icon opens the hosted website. Garmin requests and online storage require connectivity.

### Use two devices

Your private Site can be opened on a phone and a computer. Each browser maintains its own history until you enable online storage. Signing in alone does not copy the history from one browser to another.

1. Start on the device that already has the records you want. Make a [backup](#back-up-and-restore).
2. Open your initial → **Storage** (`Opslag`). Check the record counts, read the consent text and select **Enable online storage**. Wait for the upload to finish.
3. On the other device, open the **same Site URL** with the same account. Open Storage, review the online counts and connect this device. If a conflict appears, compare both versions before choosing.
4. Check a known activity and a day of measurements. The browser vault stays on the original device. Enabling background sync stores a separate encrypted credential on the server. Connect Garmin separately on the second device if you want to fetch directly from Garmin there too.

## Update an existing installation

**Moving to v27** · Keep the existing private Site, DB binding, owner and encryption key. Apply the pending 0002 migration to add the job and history tables. No data or credentials are transferred from another installation. Enable background sync separately and provide a scheduler for unattended use. Each browser converts its local v25 snapshot in a single transaction on first open. If prompted, close other Puls windows on that device. Keep your browser data if conversion fails. See [upgrade notes](CHANGELOG.md#upgrading-from-v25).

Download a backup first. Return to the Site's original conversation or select the existing Site for editing in ChatGPT. Attach the updated source ZIP or select the desired GitHub revision. Changes to the repository do not automatically update your private installation.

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

After reviewing the preview, ask ChatGPT to deploy the update privately. Open your usual link and check that your history, language and profile are still available. The empty-table check applies only to first installation.

## Connect your own Garmin

### Device support

Puls reads **Garmin Connect data and exported files**. A Garmin CIRQA band, a Garmin watch or another source of compatible activity files can all be useful. For example, a Forerunner, fēnix, vívoactive or Venu owner can start with one exported workout. An Edge cycling computer can supply a ride without supplying overnight measurements. These examples describe data sources. Individual hardware models have not all been tested.

The device, firmware, recording profile, sensors, Connect account and export determine which fields exist. A route requires coordinates. Cycling power requires recorded power. Sleep stages require intervals. Missing measurements can leave cards blank. Puls does not record workouts, pair over Bluetooth, replace Garmin Connect or stream live heart rate directly from a watch. It makes no changes to your Garmin account.

### Link Garmin inside Puls

1. Sync your band, watch or cycling computer with Garmin Connect. Check that the workout or night appears there first.
2. Read the [Garmin Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/). On Garmin Connect Web, open [Personal API key settings](https://connect.garmin.com/app/settings/personalApiToken), choose **Create Key**, review Garmin’s terms and select an expiry. Garmin displays the new value once. If your account does not offer a personal key, use compatible file imports. Do not enter your Garmin password as a substitute.
3. In your private Puls instance, open the initial menu and select **Connect** (Koppelen) or **Garmin**. Paste your own key in the masked field. Never use your Garmin password here.
4. On your own private browser, select **Remember on this private device** if you want automatic refresh after reopening Puls. Leave it off on shared devices. Choose **Latest 7 days** for your first test and select **Connect and fetch**. Review the date, record counts and latest Body Battery reading. When this works, choose a longer range or **All activities**.
5. For a full import, let the foreground app work through the activity history. If interrupted, use the resume option under Activities. Older daily wellness summaries have a separate date-based flow.

The link in the form opens Garmin's generic account settings. It contains no personal credential. Each visitor must use their own Garmin account in their own installation. To stop all syncing, turn off background sync in Online storage and disconnect each device. To revoke access at the issuer, delete the key in Garmin Connect. Reconnect with a newly generated key after expiry or revocation.

### What refresh does

- A regular import can fetch 7, 28 or 84 days. The full import combines recent daily records with a separately paged activity archive. An archive request handles up to four pages of 100 items and saves the cursor locally.
- With Garmin connected, Puls refreshes when you open it, return to it, tap the sync button or pull down. While visible, it checks roughly every five minutes. If a sync is already running, Puls queues one follow-up. It respects Garmin's rate limits.
- Puls requests today's Body Battery timeline and daily summary first. The dial can update while the remaining data loads. A changed summary can show a rise after rest or a drop after exercise before the timeline catches up. When the sources disagree, the dashboard shows both values and distinguishes retrieval time from measurement time. The chart keeps its measured points.
- Approve automatically detected activities in Garmin Connect. Each regular refresh checks activity summaries for today and the previous seven calendar days. A newly approved workout appears on the day it was recorded. Puls keeps existing tracks and fills missing details progressively. This wider search applies only to activity summaries.
- If Garmin returns only a summary, detailed charts remain partial. Missing nights and activity files are retrieved separately as needed. Garmin may deliver data to its Personal API later than it displays it in Connect. Puls requests the available current value, marks stale readings and cannot guarantee identical values at every moment. The optional server job described below requires a separate schedule and explicit owner activation.

### Optional Garmin background sync

On an owner-only installation with a working scheduler, first connect Garmin, enable **Online storage** and choose **Enable background sync**. This explicitly allows the server to store an encrypted API key and a short-lived access token. Turning off the job erases both and keeps saved measurements. Disconnecting a single device leaves the job running. Removing the online collection clears the job and history.

The first run fetches the current Brussels day. Each later ten-minute window checks daily summaries, Body Battery, heart rate, stress, sleep, HRV, VO₂ max, weight, oxygen, hydration, fitness age and today's activity summaries. The full archive, original files and historical repairs remain foreground operations. The job preserves existing samples, fills gaps and records the returned daily aggregates separately at retrieval time. The Body Battery chart distinguishes device samples from values reported at each check. A stress average at a check time is a day-to-date average. The phone picks up cloud revisions on open, on return and during normal cloud refresh.

Deployment alone does not set a timer. See [running the scheduled update](GARMIN-JOB.md) for private dispatch, verification and recovery.


### Import files without connecting

Open **Connect → Backup and files** (Dutch: **Koppelen → Back-up en bestanden**). Select a file, inspect the preview counts and confirm. Start with one activity, then check its date, distance and units before importing a large archive.

| Format | Useful for | Important detail |
| --- | --- | --- |
| FIT | Workouts, samples, laps, timer events, sets or sleep records | Actual messages vary by device and export. Use the original file for detail. |
| GPX or TCX | Routes and timed track points | A course without timestamps or sensor data may have limited replay. |
| CSV | Activity summaries | Check headers and units. Distance defaults to kilometres unless the column specifies miles. |
| JSON | Recognized Garmin objects or a Puls backup | An arbitrary JSON export may yield zero rows. |
| ZIP | A bundle of supported files or daily wellness export | Only the outer archive is expanded. Inspect the counts because unsupported or unreadable entries can be skipped. |

The file importer allows 25,000,000 bytes per input, at most 160 supported ZIP entries and 45,000,000 bytes of selected uncompressed content per archive. Extract larger exports locally. Activities are merged by identifiers or by sport and start minute where appropriate. Two genuinely separate sessions starting in the same minute deserve a manual check. Export a backup before a large merge.

## Using Puls

The footer link **Wat is nieuw?** (or `?view=nieuw` on your own installation) opens the v27 overview, same-day recovery comparison and five example climbs. **Settings → Achtergrond van Vandaag** offers automatic seasons, a fixed season and the original track. Light and dark themes use different photos.

On a cycling activity, open a climb to review the matched name or save your own. The Paterberg, Koppenberg, Taaienberg, Oude Kwaremont and Muur van Geraardsbergen have bundled uphill reference paths. Personal rides can use optional OpenFreeMap tiles. A nearby place or road is labelled as a hint when an official climb name cannot be established.

For runs, Puls integrates successive speed samples to estimate kilometre splits and continuous 1, 5 and 10 km efforts. It skips tracks with pauses, gaps over 45 seconds or a distance discrepancy over 5%. See [run-report.js](app/run-report.js).

Try these features in demo mode before linking Garmin. See the [full screenshot gallery](#puls-in-demo-mode) for the corresponding screens.

### Today and your weekly overview

Pick a day from the calendar. The energy ring opens the Body Battery chart. The smaller cards take you to sleep, recovery and monitoring. Switch the weekly view between available totals and choose which metrics you want to follow. Use the profile menu to reach the other tools. The selected date matters when interpreting trends and weekly summaries.

For a quick first exploration, enable the demo, choose yesterday and open the bike ride. Drag the playback control across the route, then look at sleep on the following morning. Turn the demo off before adding personal data.

### Weekly steps

On **Today**, **Daily steps** shows one bar per calendar day from Monday to Sunday. Use the arrows to change weeks or return to this week. Tap a date for the exact count. The chart includes today’s running total. The average includes recorded zeroes and excludes missing and future days. A dash means no reading. **Trends** opens the history for the selected date.

When Garmin is connected, Puls fills missing past days in the visible week with a request for daily steps only. It skips days with a known count and waits 24 hours before retrying an empty result. The normal live sync handles today.

If timed measurements are available, open **Steps per hour** below the selected day. Select a bar for the original resolution, down to one minute when recorded. **Between syncs** in the detailed view shows only changes to the counter observed within the same hour. Uploads can be delayed. **Activities** shows eligible walks and runs that fit within a single hour. These views never contribute additional steps to the daily totals.

For measured intervals, the file importer accepts time-stamped Garmin step chart JSON, epoch summaries and compatible monitoring FIT files, including inside a ZIP. Puls never spreads a daily count across hours or minutes. The demo uses synthetic minute readings.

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

### Cycling analysis

Open **Activities → a cycling workout**. The report **Your ride at a glance** appears above the route. Below the route, **Climbs** presents each detected ascent, with an elevation chart coloured by local gradient.

- Each climb shows distance, net ascent, average gradient, steepest approximately 100 m, elapsed time (including stops), average speed, heart rate, power, cadence and W/kg when the relevant measurements exist.
- The previous and best earlier matching ascent appear when comparable GPS geometry, direction and elevation are found within the 30 earlier rides considered. Times are estimates from recorded samples, not official segment timing.
- The report highlights a previous comparable GPS route, mean power in the first and last third, heart-rate drift during a suitable uninterrupted 20-minute steady effort after warm-up, best continuous 20-minute power compared with recent rides, available wind analysis and recovery status.
- A missing metric stays blank or carries an explanation. The analysis does not diagnose illness or assert that weather, fatigue or fitness caused a performance difference.
- Old rides with adequate stored trackpoints work immediately. If Garmin supplied only totals, fetch the activity's original file using the existing activity detail action when available. Do not invent a track or use online elevation estimates.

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
| Body Battery | Latest valid timeline sample or the daily summary from Garmin | Without evidence of a change, Puls prefers a timed sample up to an hour old. It never uses the summary retrieval time as a measurement time. |
| Recovery coach | HRV (35%), sleep duration (25%), resting pulse (25%), respiration (10%) and temperature deviation (5%) | At least three signals and 65% of total weight. The check-in adds context. This is an experimental score. See [reference.ts](app/reference.ts) and [guidance.ts](app/guidance.ts). |
| Monitor | The preceding 28 days, at least 14 valid observations per signal | Median ± 1.5 times the larger of a metric-specific minimum and 1.4826 times the median absolute deviation. HRV uses log values. These are personal display ranges. |
| Daily signals | Available observations against their own prior baselines | Missing readings do not trigger flags. The old and new recovery scales can be compared on the same day. |
| Pattern comparisons | Two groups of observations, at least eight dates per group | The difference must clear a variability margin and a minimum size. An association cannot establish cause. |
| Condition | One consistent series of activity minutes or Garmin load | A smoothed history of logged training. Missing workouts bias the curve. |
| VO₂max | Cycling and general series kept separate | Recorded estimates are points. A gap longer than 14 days interrupts the connecting guide. |
| Fitness age | Measurements returned by Garmin | History builds as readings arrive. Puls does not infer a biological age. |

### How the cycling calculations work

[cycling-analysis.ts](app/cycling-analysis.ts) contains pure, client-side calculations and [cycling-detail.tsx](app/cycling-detail.tsx) presents them in the existing cycling workout view.

| Calculation | Method and limitations |
| --- | --- |
| Detect climbs | Sum distances between valid GPS fixes, split on signal gaps or implausible jumps, resample elevation every 25 m, then apply a local median to reduce brief noise. Require at least 250 m length, 15 m net gain and 3% mean gradient. Bridge short flatter sections (up to 125 m) and minor descents (up to 8 m). |
| Climb statistics | Elapsed time from the first to last detected point includes stops. Average speed is GPS distance divided by elapsed time. Sensor means are time-weighted over recorded moving intervals with adequate coverage; missing signals do not become zero. W/kg uses the most recent weight recorded on or before that ride, or the user's configured weight if none exists. |
| Match climbs | Compare length, gain and positions along the climb in the same direction. Inspect at most 30 previous bike rides. Previous/best times refer to these matched recorded passages only, not a global leaderboard. |
| Ride pacing | Compare time-weighted power over the first and last third of the recorded elapsed span when adequate measurements exist. A change does not establish whether the rider paced correctly for their training goal. |
| Steady-effort heart-rate drift | Look for a 20-minute continuous block after 10 minutes of warm-up with HR and power available, acceptable within-half power variability and similar power across halves. Compute the percent change of the heart-rate/power ratio between the two 10-minute halves. No result if the recorded effort is too irregular. |
| Best 20-minute power | Search continuous recorded power intervals with no signal or timer breaks. Include measured zero power when coasting, and never replace missing readings with zeroes. Compare against previous qualifying results from at most 30 rides; values are estimates from stored samples (which may be downsampled). |
| Wind and recovery | Reuse the existing Garmin weather snapshot or consent-based weather result and the app's personal HRV/resting-pulse recovery logic. Do not calculate an unsupported weather-related time loss or attribute a change to fatigue alone. |

No new database columns, migrations, background requests, Garmin API scope, data-sharing permissions or AI calls are introduced. Calculations are performed from the selected ride and local history with the same privacy boundary as the existing detail screen.

### Worked example for training load

[condition.ts](app/condition.ts) uses two exponential averages over calendar days. With daily dose D and previous value Y, the next value is

```text
next = Y + (D - Y) × (1 - exp(-1 / tau))
```

The long curve uses 42 days and the short curve uses 7 days. Starting from zero with a 60-minute ride, the first values are about 1.41 and 7.99 minutes per day. With no activity the following day they fall to about 1.38 and 6.93. A missing recording and a real rest day both contribute zero new minutes. Keep that in mind after a device change.

Automatic selection uses Garmin load when at least 90% of eligible workouts have load data and at least one value is positive. It uses minutes otherwise. The selection considers the last 126 days and falls back to older sessions if necessary. Load and minutes remain separate units. Earlier sessions retain a decaying influence even outside the visible window. The 28-day comparison needs sufficient earlier history and checks for known missing inputs. For VO₂max, the comparison needs at least three measured days in each 28-day period.

### Dates and uncertainty

The app prefers device-local activity times. Some UTC-only data and FIT sleep labels use Europe/Brussels as a fallback. Elapsed sleep time uses actual instants so daylight-saving transitions do not create an extra recorded hour. Review local dates and midnight crossings when travelling. Summary-only records cannot supply a missing GPS track or the sequence of sleep stages.

## Privacy and backups

### Where information lives

| Store | Contents | How to manage it |
| --- | --- | --- |
| Git checkout | Source, tests with fabricated inputs, artwork, schema and migration metadata | Keep deployment settings and exports out of Git |
| IndexedDB, `cadans-private` | Version 2 stores days, activities, tracks, settings, archive progress and pending sync changes separately | Export your backup before clearing site data or changing origin |
| IndexedDB vault | Optional wrapped Garmin key, IV and non-exportable browser key | Remove the connection to forget it on this device |
| localStorage | Language, theme, background choice, demo labels and Garmin retry pause | Change settings or clear the relevant browser storage |
| Optional D1 | Owner binding, encrypted content, revisions and active activity shares | Activate explicitly and manage under Storage |
| Download folder | Exported JSON backups and PDF reports | Move them to a protected location outside your checkout |

The optional vault uses Web Crypto AES-GCM. The browser has both the encrypted value and the means to use it. Someone with access to the unlocked browser or code executing in that origin may still use the connection. Ordinary local records are not encrypted by that vault. Secure the device and browser profile.

### Network requests

- **Garmin** receives requests from the server at the Personal API host. The first request sends your key to the same-origin server to obtain a short-lived access token. When available, a sealed visitor- and tab-bound ticket is reused in memory for up to 24 hours. Disconnecting clears the ticket. It refuses to follow upstream redirects and returns private, non-cacheable responses. Review reverse-proxy and hosting logs separately. Never enable request-body logging.
- **Street maps** use [Leaflet](public/leaflet-LICENSE.txt) and tiles from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Tile requests disclose the viewed area and IP address to the provider. The full route and heart-rate file are drawn in the browser. Observe the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- **Climb names** can use [OpenFreeMap](https://openfreemap.org/) vector tiles based on [OpenMapTiles](https://openmaptiles.org/) and [OpenStreetMap](https://www.openstreetmap.org/copyright). Personal rides require opt-in. The example screen requests tiles for five reference climbs. The provider receives IP and tile coordinates. The browser matches the track locally. The simplified reference lines in [roads.js](app/roads.js) are derived from OpenStreetMap data under ODbL 1.0.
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

Puls runs as a private ChatGPT Site. The setup conversation builds and deploys a version of the project. During normal use, the browser talks to that deployed version. The Garmin requests and database operations below go through the application's server routes. The charts and calculations run in the browser.

### 1. Components and data boundaries

```mermaid
flowchart TD
  Owner["Owner"] --> Gate["ChatGPT Sites sign-in"]
  Gate --> Page["Server-side owner check"]
  Page -->|Allowed| UI["Puls dashboard"]
  Page -->|Denied| Stop["Access screen"]
  Files["Files and manual entries"] --> UI
  UI <--> Local["Browser storage"]
  UI -->|Refresh| GarminRoute["Garmin route"]
  GarminRoute <--> Connect["Garmin Connect"]
  UI <-->|Optional sync| Cloud["Cloud route"]
  Cloud <--> DB["Private D1 database"]
  UI -->|Map area| Tiles["OpenStreetMap"]
  UI -->|Approximate location and dates| Weather["Open-Meteo"]
```

The browser renders the React 19 interface and processes imported files. Vinext and Vite build the TypeScript application and its server routes for a Cloudflare-compatible Worker. The Garmin FIT SDK and fflate decode workout files and ZIP archives. Leaflet renders maps. Zod validates record shapes, and Drizzle describes the D1 schema.

The three server settings below belong to the private Site. ChatGPT configures them during installation. A contributor reviewing the repository should see only generic binding names and application code. The deployed manifest also needs the project identity returned by Sites. It must remain in the private deployment checkout. The build delivers the Worker entry point at `dist/server/index.js` and client assets for the Site; a static HTML export cannot execute the Garmin or database endpoints.

| Setting | Purpose | What must survive an upgrade |
| --- | --- | --- |
| `DB` | D1 binding to this installation's database | The existing database and its records |
| `PULS_OWNER` | Verified email of the owner used when opening the production dashboard | The same owner identity |
| `PULS_SEAL` | Server secret containing 32 random bytes encoded as Base64 | The exact same secret, so existing encrypted records stay readable |

The hosted gateway must supply trustworthy identity headers. The owner check uses the verified email when available. For an ID-only session, it checks the Site-specific user ID against an existing account binding. The production dashboard checks access before opening the browser's cached health records. See [page.tsx](app/page.tsx) and [cloud-server.ts](app/cloud-server.ts).

### 2. A Garmin refresh

```mermaid
sequenceDiagram
    participant App as Puls browser
    participant API as Site Garmin route
    participant GC as Garmin Connect
    participant Store as IndexedDB
    App->>API: Send key or sealed ticket and requested range
    API->>API: Validate origin, visitor and input
    alt Request accepted
        alt Visitor and tab have a valid ticket
            API->>API: Open ticket and check expiry
        else Personal key supplied
            API->>GC: Exchange personal key
            GC-->>API: Short-lived access token
        end
        opt Live refresh with Body Battery data
            API->>GC: Request daily summary and energy timeline
            GC-->>API: Available readings
            API-->>App: Early update for the dashboard
        end
        API->>GC: Request remaining selected records
        GC-->>API: Available measurements and activities
        API-->>App: Normalized data and warnings
        App->>App: Merge records and preserve manual entries
        App->>Store: Save updated personal history
    else Request rejected
        API-->>App: Return an error without contacting Garmin
    end
```

This diagram covers a summary request. An activity file request follows a separate response path so the browser can decode the original FIT data. If Garmin rejects an exchange, the route stops before requesting records. Puls handles the Garmin connection separately from optional online storage. A user can sync with Garmin and keep their history in one browser.

### 3. From measurements to charts

```mermaid
flowchart TD
  API["Garmin response"] --> Parse["Normalize measurements"]
  File["FIT, GPX, TCX, CSV or JSON"] --> Import["Decode supported entries"]
  Import --> Merge["Merge by day or activity"]
  Parse --> Merge
  Edit["Diary or scale entry"] --> Merge
  Merge --> Days["Daily records"]
  Merge --> Acts["Activities and samples"]
  Days --> Sleep["Sleep intervals and gaps"]
  Days --> Signals["Baseline comparisons"]
  Acts --> Load["Training load curves"]
  Acts --> Replay["GPS and sensor replay"]
  Acts --> Cycling["Climb detection and ride report"]
  Signals --> Review["Weekly review"]
  Load --> Review
```

For example, saving a weigh-in creates a manual entry for a date. A later Garmin refresh can add resting heart rate to that same day without overwriting the manual weight. Similarly, a summary can update sleep totals without inventing stage transitions. See [How Puls interprets your data](#how-puls-interprets-your-data) for the calculation rules.

### 4. Synchronization between browsers

```mermaid
flowchart TD
  Start["Connect or refresh storage"] --> Status["Read generation and revision"]
  Status --> Check{"Existing checkpoint valid?"}
  Check -->|Replaced or removed| Stop["Stop and review the connection"]
  Check -->|Valid or first connection| Read["Read changed records in pages"]
  Read --> Compare["Compare browser, checkpoint and server"]
  Compare --> Clash{"Overlapping edits?"}
  Clash -->|Yes| Choose["Owner chooses a version"]
  Clash -->|No| Write["Send pending changes in batches"]
  Choose --> Write
  Write --> Match{"Revision still current?"}
  Match -->|No| Retry["Refresh before retrying"]
  Retry --> Status
  Match -->|Yes| Save["Verify counts and save a checkpoint"]
```

Activation requires explicit consent. On the first connection, an empty database can acquire its owner record. Later exchanges compare a generation identifier and a revision number. If another device has already written changes, Puls asks for a fresh comparison. A browser with no changes and a matching revision can skip the transfer entirely.

### Source guide

| Area | Source | Responsibility |
| --- | --- | --- |
| Startup | [page.tsx](app/page.tsx), [cadans.tsx](app/cadans.tsx) | Host identity, navigation, first run, persistence and refresh lifecycle |
| Data model | [core.ts](app/core.ts), [records.ts](app/records.ts) | Day and activity types, merging, synthetic demo and validation |
| Ingestion | [import.ts](app/import.ts), [garmin.ts](app/garmin.ts), [delta.ts](app/delta.ts) | Format detection, sensor normalization, missing details and refresh selection |
| Live refresh | [live-refresh.ts](app/live-refresh.ts), [live-sync.ts](app/live-sync.ts), [body-battery.ts](app/body-battery.ts) | Foreground events, optional streamed updates and Body Battery source selection |
| Browser state | [local-records.ts](app/local-records.ts), [store.ts](app/store.ts), [choice.ts](app/choice.ts), [locale.ts](app/locale.ts) | IndexedDB, local vault, backup envelope, preferences and language |
| Analytics | [personal.ts](app/personal.ts), [condition.ts](app/condition.ts), [insights.ts](app/insights.ts) | Comparisons, derived scale values and training curves |
| Cycling analytics | [cycling-analysis.ts](app/cycling-analysis.ts), [cycling-detail.tsx](app/cycling-detail.tsx) | Local climb detection/matching, route and effort summaries, best 20-minute power, report rendering |
| Timelines | [sleep-timeline.ts](app/sleep-timeline.ts), [route-data.ts](app/route-data.ts), [ride.ts](app/ride.ts) | Interval handling, playback, pauses, route comparison and weather |
| Server | [worker](worker/index.ts), [Garmin handler](app/sync.ts), [cloud handler](app/cloud-server.ts) | Request handling, validation, access controls and storage |
| Replication | [cloud-model.ts](app/cloud-model.ts), [cloud-client.ts](app/cloud-client.ts) | Record keys, changes, pagination and conflict handling |
| Database | [schema](db/schema.ts), [migrations](drizzle) | Application tables, unique links and revision indexes |

### HTTP and storage contracts

Both API routes receive same-origin JSON POST requests. The browser sends an operation header and the host supplies identity. The origin and operation checks complement host authentication. They cannot establish a trusted identity by themselves.

- `/api/garmin` uses `X-Cadans: sync`. The request chooses daily summaries, a selected night, VO₂max history, delta parts, an archive cursor or a numeric activity file ID. Identity and input checks precede the request to Garmin. Server diagnostics report the stage and status. Never include a key in a URL.
- `/api/cloud` uses `X-Puls: database`. Operations include status, activation, reading, writing, managing a track and confirmed removal. The separate viewer flow requires an authenticated visitor and a valid current link. The server projects permitted fields, including individual samples.
- Identifiers such as `cadans`, `X-Cadans` and the IndexedDB name are retained for compatibility. Renaming them can strand backups or local state.

### Database and encryption

The source contains only SQL schema migrations, schema snapshots and a migration journal. There is no database file, private deployment identity, seeded account or export of personal records in the repository. The public [.openai/hosting.json](.openai/hosting.json) declares only the generic D1 binding `DB` and an unused `r2` binding. The installer adds the new project's identity in the private Site checkout.

Each new database starts with the following seven empty application tables. The release audit creates an in-memory SQLite database, applies the migrations and asserts all seven row counts are zero. The same read-only verification should be performed against the newly provisioned hosted D1 database.

| Table | Purpose |
| --- | --- |
| puls_account | Single owner subject, generation, revision and update time |
| puls_days | Day records keyed by calendar date |
| puls_activities | Workouts keyed by Garmin ID or local ID |
| puls_preferences | Profile, favourite cards and last synchronization time |
| puls_tracks | Current activity links and the selected sharing mask |
| puls_garmin_job | Owner opt-in, encrypted credential, lease, retry deadline and scheduler status |
| puls_garmin_history | Encrypted observations and additions, one insert per successful ten-minute window |

Record contents are sealed on the server with AES-GCM using a fresh IV and the generation and record identity as associated data. The server can read them. Record IDs, dates in keys, revisions, owner binding and share metadata remain visible to the storage layer. A null record is a deletion marker so other devices can catch up. A new generation distinguishes a recreated account from an earlier copy. Writes use revision checks to prevent a stale device from silently replacing a newer version.

For a new database, verify these counts **before activation**. Run this read-only query on the new instance only. Every result should be zero. After activation an account row is expected. A scheduler check can also create a heartbeat row with no credential. This check is for new installations only. Existing Puls databases must be preserved during updates.

```sql
SELECT 'puls_account' AS table_name, COUNT(*) AS rows_found FROM puls_account
UNION ALL SELECT 'puls_days', COUNT(*) FROM puls_days
UNION ALL SELECT 'puls_activities', COUNT(*) FROM puls_activities
UNION ALL SELECT 'puls_preferences', COUNT(*) FROM puls_preferences
UNION ALL SELECT 'puls_tracks', COUNT(*) FROM puls_tracks
UNION ALL SELECT 'puls_garmin_job', COUNT(*) FROM puls_garmin_job
UNION ALL SELECT 'puls_garmin_history', COUNT(*) FROM puls_garmin_history;
```

## Troubleshooting

| Symptom | What to check in ChatGPT or Puls |
| --- | --- |
| I cannot find Sites | Start in ChatGPT on the web or desktop. Check account availability, workspace permissions and usage limits in the [Sites help article](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites). |
| ChatGPT cannot read the GitHub project | Download the clean source ZIP from an account with repository access and attach it. Do not send a GitHub access token. |
| I only received a preview or a code block | Return to the same conversation and ask for the private deployed Site URL and the installation checks. A static export cannot run the server routes. |
| The installation stopped during a build | Ask ChatGPT to inspect the failed step, keep the same Site and retry with the lockfile and optional dependencies. Do not create a second database. |
| I see a sign-in or activity-link message | Open the private link in a full browser with the original owner account. Ask ChatGPT to verify the owner setting privately and deploy any configuration fix. Leave the audience restricted. |
| The dashboard is empty | New installations start empty. Try the demo, check the selected day or import one activity. After switching devices, check online storage in the original browser first. |
| Online storage is unavailable | Ask ChatGPT to check the DB binding, migrations and presence of both protected settings without printing their values. Preserve the existing seal. |
| Garmin refuses a key or returns 429 | Check expiry or revocation at Garmin. Wait before retrying a rate-limited request. Avoid repeated reconnects. |
| Sleep totals appear without a graph | Request the night or import a daily wellness file with actual stage intervals. |
| My records disappeared after an update | Check the original Site address, browser profile and storage status. Avoid clearing the browser or resetting the database. Verify the backup before restoring anything. |

If you need help from ChatGPT, describe the screen, expected outcome and error code. Remove account names, coordinates and private links from examples. Never include a key, backup, raw activity file or an unedited screenshot.

## Development and tests

This section is for contributors and automated checks. ChatGPT handles the build when you install Puls through Sites.

Use Node.js 24 and fabricated data for development. No live Garmin account, production database or real user secrets are required for these checks.

```sh
npm ci --include=dev --include=optional
npm run verify
```

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | TypeScript contracts without writing application JavaScript |
| `npm test` | Node test runner with tsx and Europe/Brussels time, synthetic Garmin responses, simulated IndexedDB upgrades and in-memory SQLite |
| `npm run build` | Production Worker and client bundles |
| `npm run test:worker` | Compiled API routes inside workerd against an isolated service fixture. Build first. |
| `npm run verify` | Type check, tests, build and compiled Worker tests in sequence |
| `npm run check:release` | Git index review for private files, literal secrets, deployment identifiers, reviewed image hashes and empty migrations. Requires a Git checkout. |
| `npm run db:generate` | Generate a migration after an intentional schema edit. Inspect it before applying it anywhere. |

The test suite includes Node tests and a compiled Worker check. It covers automatic climb recognition, climb matching and stops, sparse or missing sensor data, continuous 20-minute power, steady-effort drift, cycling report rendering, late activity approvals, Body Battery changes, foreground refreshes, sleep intervals and clock changes, activity merging, map gaps, scale precedence, translations, offline reports, stale revisions, cloud deletion, authentication failures and all 32 activity sharing masks. HTTP errors in the Worker fixtures intentionally produce diagnostic codes. These tests do not certify every device, live Garmin availability or a particular host's configuration.

Before submitting a change, try a clean browser profile, enable and disable the demo, switch languages, reload, import a fabricated file and test a missing field. If changing storage, also exercise two independent browser profiles. The release scanner checks the staged snapshot. It cannot certify old commits or replace human review. Review all commits before pushing a branch.

## Community and licensing

Open a [bug report](.github/ISSUE_TEMPLATE/bug.md), propose a [feature](.github/ISSUE_TEMPLATE/feature.md) or submit a pull request. Explain the goal, current behaviour, proposed result, trade-offs and reproduction or verification steps. Include tests and use invented records. Read [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) before posting.

Puls is source-available under the [Puls Personal Use License 1.0](LICENSE). Personal copies, non-commercial forks and community contributions are welcome. Commercial exploitation, business use, paid coaching and running a service for other people are excluded. Third-party terms still apply, including those of Garmin, Leaflet, [shadcn](vendor/shadcn-tailwind-4.13.0.LICENSE.md) and the [Sites Vite plugin](scripts/vite/sites-vite-plugin.LICENSE). This is an independent community project. Garmin product names identify compatible data sources. No vendor endorsement is implied.

### Topics and search terms

**Devices and files** · Garmin Connect Personal API, Garmin CIRQA, Garmin watch dashboard, Garmin FIT SDK, FIT file viewer, GPX route player, TCX activity import, Garmin wellness export, activity CSV, workout archive.

**Training and wellness** · cycling analytics, running journal, strength training log, multisport calendar, training load, VO₂max trends, heart rate variability (HRV), resting heart rate, Body Battery, sleep tracking, REM sleep, recovery, skin temperature, body composition, activity heatmap, heart rate zones, GPS replay, automatic climb detection, elevation profile, cycling ride report, heart-rate drift and 20-minute power analysis.

**Software** · ChatGPT Sites fitness tracker, personal health dashboard, local-first web app, IndexedDB, React, TypeScript, Vinext, Vite, Cloudflare Workers, D1, SQLite, Drizzle ORM, ChatGPT Sites, OpenStreetMap and Leaflet.
