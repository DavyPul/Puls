# Contributing to Puls

Feature proposals, bug reports, translations, documentation and fixes are welcome.
A small improvement with a clear example is easier to review than a large rewrite.

1. Search the issues. For a substantial change, describe who needs it, what happens today, the intended result, a concrete example and how you will measure success. Discuss new external services and storage changes early.
2. Fork the repository, create a branch from main and follow the local setup in [README.md](README.md). Use a new browser profile and synthetic records. Keep private installations separate.
3. For a bug, describe exact reproduction steps and add a failing regression test before the fix. For a feature, cover a normal case, an empty state and any relevant boundary. Consider time zones, missing sensors and offline behavior.
4. Keep focused commits. Document unit conversions, assumptions, external requests and retention. Avoid new dependencies unless their cost and license make sense. Write new sentences in Dutch inside t('…'), add the other three languages in ui/words.ts and run `npm run words`. Keep keyboard controls and both themes working, and try your change in both homes: `npm run dev` for a Site and the stand-in for Claude.
5. For database changes, add a new migration. Test both a fresh database and an upgrade from fabricated records. Preserve existing backups or describe the migration and rollback.
6. Run `npm run verify`. Stage only intended files, run `npm run check:release` and inspect `git diff --cached`. Review personal Git author settings before pushing. Use a GitHub no-reply address if desired.
7. Open a pull request against main. Fill out the template. Explain what you intend to achieve, alternatives considered, how to test the result and any limitations. For visible changes, a screenshot of synthetic demo data is welcome.

Never attach credentials, actual activity files, medical details, routes, device identifiers, private links, network traces or production database copies. Replace identifying examples with invented values. See [SECURITY.md](SECURITY.md) for private reporting.

By contributing you confirm you have the right to submit your changes under the [Puls Personal Use License](LICENSE). Keep third-party notices intact.
