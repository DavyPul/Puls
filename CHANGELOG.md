# Puls changelog

Each release records new features, changes to existing behaviour and upgrade notes. See the [version history](README.md#version-history) for the full timeline.

## Unreleased

- Body Battery keeps Garmin's original measurement times across partial responses, duplicate updates and cloud sync. New readings and corrections are merged by timestamp. A daily summary can still change the dial without adding a measurement to the chart.
- Both day charts use the time of each sample and show the count and latest measurement. Gaps over 15 minutes break the line. The 15-minute threshold is a display choice, independent of how often the device syncs.
- Multi-day imports include earlier Body Battery timelines. Opening a previous day with missing detail can request it again, subject to the existing daily retry limit. Older ten-minute values remain available while detail is missing. No D1 migration is needed.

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
