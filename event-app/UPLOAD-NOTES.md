# FAMILIAR event app — isolated addition

This folder is an independent event integration. All pre-existing repository files outside `event-app/` are preserved. Do not overwrite the repository-root AIUI project with this directory.

- Base destination repository: seoyehyun/Rokid-Hachathon at a466a4c.
- SDK integration source: shczhen/rokid-agora-seoul-guide, plus local FAMILIAR changes.
- Original five companion models: character-studio.html at 24a2b3c.
- Ready-to-upload package: releases/familiar-depth-online.aix (Studio debug 1.0.8).
- Validation: 150 tests passed, TypeScript checks passed, AIX packaging passed. Studio displayed a pairing code over HTTPS; physical glasses remain disconnected and unverified.
- New motion: approach/recede across text, running along directional arrows, articulated steps and arms, blinking, ear/tail motion, greeting, peek, jump, wave, sleep and arrival.

## Run

Use Node.js 22+ in this directory. Run `npm ci`. Copy `examples/server/.env.example` to `examples/server/.env` and supply your own server credentials. Run `npm run example:server`. Set `examples/agent/configuration.local.js` to your reachable backend (copy configuration.js and keep credentials on the server). Package with `npm run example:pack -- familiar.aix`.

The included AIX uses a temporary Cloudflare HTTPS URL. That URL only works while the original laptop server and tunnel run, and is not permanent hosting. To use a new server, configure and rebuild. Weather uses Open-Meteo; walking routes use FOSSGIS/OSM with device location and pairing. Destination is Seoul Sports Complex Station. Real GPS walking tests, Hi Rokid synchronization and location consent are still required.

No .env credentials, local pairing stores, node_modules, CLI authentication data or AIX signing identity are included. Existing repository files were not edited. GitHub upload does not install the app on physical glasses.
