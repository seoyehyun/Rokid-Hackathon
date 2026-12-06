# FAMILIAR event app — isolated addition

This folder is an independent event integration. All pre-existing repository files outside `event-app/` are preserved. Do not overwrite the repository-root AIUI project with this directory.

- Base destination repository: seoyehyun/Rokid-Hachathon at a466a4c.
- SDK integration source: shczhen/rokid-agora-seoul-guide, plus local FAMILIAR changes.
- Original five companion models: character-studio.html at 24a2b3c.
- Ready-to-upload package: releases/familiar-english-final.aix (English UI; supersedes the earlier packages).
- Validation: 150 tests passed, TypeScript checks passed, AIX packaging passed. Studio displayed a pairing code over HTTPS; physical glasses remain disconnected and unverified.
- New motion: approach/recede across text, running along directional arrows, articulated steps and arms, blinking, ear/tail motion, greeting, peek, jump, wave, sleep and arrival.

## Run

Use Node.js 22+ in this directory. Run `npm ci`. Copy `examples/server/.env.example` to `examples/server/.env` and supply your own server credentials. Run `npm run example:server`. Set `examples/agent/configuration.local.js` to your reachable backend (copy configuration.js and keep credentials on the server). Package with `npm run example:pack -- familiar.aix`.

The included AIX uses a temporary Cloudflare HTTPS URL. That URL only works while the original laptop server and tunnel run, and is not permanent hosting. To use a new server, configure and rebuild. Weather uses Open-Meteo; walking routes use FOSSGIS/OSM with device location and pairing. Destination is Seoul Sports Complex Station. Real GPS walking tests, Hi Rokid synchronization and location consent are still required.

No .env credentials, local pairing stores, node_modules, CLI authentication data or AIX signing identity are included. Existing repository files were not edited. GitHub upload does not install the app on physical glasses.


## Final handoff — 2026-12-06

Continue development on the `weather` branch, inside `event-app/`. The root AIUI project belongs to the existing team project and is unchanged by this update.

All active FAMILIAR UI, preset labels, notices, navigation instructions and API errors are English. Existing user-entered names remain user data; the test profile is saved as Nyangkku. The archived upstream reference-studio.html is provenance material, not the active editor.

Verified in AIUI Studio with simulated GPS and real provider responses:
- HTTPS pairing succeeded and Nyangkku rendered.
- Weather: 11 degrees C, 6 percent rain chance in three hours.
- Walking route: approximately 1,790 m / 24 minutes to Sports Complex Station (Seoul); initial instruction: turn right in 81 m.
- Updating simulated GPS to the route endpoint displayed arrival and the celebration animation.
- A native runtime timeout during high-resolution close-up rasterization was reproduced and fixed by using a 320-pixel-wide buffer, disabling costly native outlines and rendering at a bounded cadence. Navigation, arrival and weather ran after the fix.
- Full suite: 150 passed; typecheck passed. The final forecast-label compatibility adjustment passed all six focused travel/scene tests and packaging.

Physical glasses are not connected and actual walking GPS has not been tested. The simulated coordinates were public test locations, not the user's actual location. Current weather is fetched on demand, not an always-on background alert. Forecast speech is not implemented. Hosting still depends on the laptop server and temporary tunnel.

### Weather development entry points

- `examples/server/travel.js`: weather provider, caching, request validation.
- `shared/travel.js`: forecast interpretation and rain criteria.
- `shared/live-home.js`: location, requests and UI state.
- `examples/agent/pages/home/index.ink`: native home and controls.
- `shared/scenes.js`: approach, retreat and umbrella choreography.
- `web/rokid-live.html`: real-data browser view; `web/rokid.html`: motion-only demo.

Run from this folder: `npm ci`, `npm run example:server`, `npm test`, `npm run typecheck`, and `npm run example:pack -- familiar.aix`. Configure your own ignored `.env` and `configuration.local.js`; credentials are not committed. The included AIX contains the temporary HTTPS server URL, which must be replaced and repackaged for permanent deployment.
