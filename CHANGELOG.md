# Puls changelog

Each release records new features, changes to existing behaviour and upgrade notes. See the [version history](README.md#version-history) for the full timeline.

## v27 · 29 December 2026

One goal: a thorough insight into your daily health as an athlete, that you understand in ten seconds and can check in detail.

### Two homes, one codebase

- **Puls runs in Claude.** A private page with its own private database, your own Garmin connector and questions to Claude about your day. See [Install in Claude](README.md#install-in-claude).
- **ChatGPT Sites keeps working** with the same screens and calculations. Everything that differs sits behind one interface, [host.ts](client/host.ts).
- **Your devices stay equal in Claude** without a button. Changes are merged field by field and a phone reads only the months that changed.

### New screens

- Four tabs: Today, Recovery, Training and Trends. Every screen opens with one sentence that says what you see.
- **One verdict a day**, everywhere the same, with every reason and its points behind **Why?**. It follows the clock: before training, after training, in the evening and after midnight.
- Sleep as a rhythm of seven nights with your bedtime for tonight, sleep debt, regularity and weekend shift.
- Body Battery through the day with what charged you and what each workout cost.
- Training that fits today in minutes per sport, load per week against your usual week, a race goal with training paces and a safe next long run.
- Trends for every measurement with your own normal as a band, a weekly report and an overview of 30 days as pdf.
- The map draws open street map data itself, in the colours of Puls, with a replay of your route.
- New in both themes: larger touch areas, readable contrast, keyboard and screen reader support, and complete English, German and French.

### New calculation core

- One definition of normal for every screen: the median of 28 days with a personal margin. A provisional band after seven nights, the full one after fourteen.
- Warning signs look at four night signals together and name a likely cause from your diary.
- HRV is judged over a week, with the smallest change that research on training by HRV acts on.
- Patterns use a permutation test and correct for many questions at once, so chance no longer looks like an insight.
- The advice after a hard day and the suggested minutes agree with each other.

### Corrected

- **Weigh-ins from Garmin never arrived.** Puls asked an address that always answered with an error.
- **Steps, floors and intensity minutes of earlier days were missing**, because Garmin nests them deeper than Puls expected.
- **Heart rate during sleep was missing** through a wrong field name, and stress during sleep was not used.
- The end of the Body Battery curve and the number on the dial now always agree.
- Heart rate drift is only shown when both halves of a workout were equally hard.
- Pauses no longer count as time or distance in splits and best efforts.

### Removed

- The classic dashboard, the comparison tools of v26 and Ask Puls with its fixed questions. In Claude you ask Claude itself.
- Weekly goals in kilometres and minutes. Training is compared with your own usual week and with the guideline of 150 active minutes.
- The map library Leaflet. No new library came in its place.

### Upgrading from v26

1. Make a backup in v26. Keep the same Site, owner, database and secrets.
2. Open the updated Site in the same browser. The local database, the D1 schema and existing share links stay as they are. Old addresses such as `?view=slaap` open the matching new screen.
3. The first refresh reads Garmin's history again and fills in the steps, intensity minutes and weigh-ins that were missing.
4. **To move to Claude**, install Puls there and read the backup under **Settings → Your data → Read files**.

A backup made in v27 can hold fields that v26 does not know. Keep your v26 backup until you are sure you stay.

## v26 · 29 December 2026

### Added

- **Named climbs.** Compare an ascent with five uphill reference paths in Flanders, including the Paterberg. Matching uses position and direction. Add a personal name or reuse it on a later pass. Where a match is uncertain, Puls distinguishes a nearby place from a confirmed name or keeps a numbered climb.
- **Optional map lookup.** For personal rides, choose a single lookup or opt in for subsequent rides in the current tab. The browser requests vector tiles from [OpenFreeMap](https://openfreemap.org/). The provider sees the requested area and IP address. Puls does not submit the activity file or sensor history to the map provider. Opening the five reference rides requests tiles for those public examples. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, via [OpenMapTiles](https://openmaptiles.org/).
- **Seasonal backgrounds.** Eight photos cover the four seasons, with daylight scenes in light mode and evening scenes in dark mode. Follow the season automatically, pin a season or restore the original track in Settings.
- **Running analysis.** Estimated kilometre splits and best continuous 1, 5 and 10 km efforts are available when the speed series is sufficiently complete and agrees with the recorded distance.
- **Check-in and release notes.** Add a quick daily rating. Open **Wat is nieuw?** in the footer or use `?view=nieuw` to see the changes, compare recovery scores for one day or explore the five example climbs.

### Changed

- The classic dashboard, navigation and settings remain in place. Recovery now compares each available signal with a personal baseline using the previous 28 days, a median and a scaled median absolute deviation. HRV is compared on the log scale. Each signal needs at least 14 valid days. The experimental score requires at least three eligible signals covering 65% of the weight. A same-day change from v25 reflects the new scale. It cannot establish a change in health.
- Automatic training-load selection requires at least 90% coverage and at least one positive Garmin score. Otherwise the chart shows minutes. Users can override the source.
- Garmin requests can reuse an encrypted ticket bound to the visitor and tab, held in memory for up to 24 hours. Rate-limit pauses, authentication failures and malformed requests are handled separately. No additional key or paid service is required.
- Local persistence separates days, activities, tracks, settings and pending changes. Unrelated edits from different tabs can merge. Conflicting edits require review. Personal backups retain the Puls JSON envelope, process data in chunks and exclude session and profile settings. Demo exports are identified separately.

### Upgrading from v25

1. Keep the existing private Site, origin, owner, database binding and secrets. Export a backup before updating. See the [update guide](README.md#update-an-existing-installation).
2. Open the updated app in the same browser profile. Close other v25 windows if the upgrade waits. Each browser upgrades its own IndexedDB database from version 1 to 2 on first use.
3. Check one familiar activity, a daily measurement and your favourites. Profile, archive progress, pending sync changes and the local vault stay on that device. The upgrade retires the old snapshot inside the same transaction as the new records after verifying counts. A failed upgrade rolls back. Keep the browser data intact if storage cannot open.

The D1 schema is unchanged. No demo history, account data or test database is bundled with this release. The regression suite uses synthetic data, simulated IndexedDB and a compiled Worker with a local upstream fixture.

## v25 · 28 December 2026

[Source at v25](https://github.com/DavyPul/Puls/commit/3dbfb4a11c74764e246d918b4822287c532e432d) · Cycling reports, climb detection, elevation profiles and comparisons with previous ascents.

See [version history](README.md#version-history) for earlier releases.
