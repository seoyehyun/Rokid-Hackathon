# FAMILIAR — A softer way to see the world

This implementation extends the existing backend and preserves its `/voice/sessions` WHIP contract. The reference AIUI page and ASCII renderer came from `seoyehyun/Rokid-Hachathon` main at `05c0b556d515b1f3c962858dcef2033e74ba7127`. That repository has the agent at its root, not under `agent/`. Shared pet geometry uses Canvas 2D triangles on both platforms. No WebGL or system overlay is assumed.

## Run

- `npm ci`
- `npm run familiar:test-server`: mobile maker, real persistent profiles/pairing/encounters on port 8788. Clearly TEST; voice returns 503 and no Agora calls occur.
- `npm run example:server`: LIVE backend and maker on port 8787. Set Agora credentials in `examples/server/.env` (see its example). Open the server's reachable URL on the phone.
- `npm run test:familiar`, `npm test`, `npm run typecheck`.
- `npm run example:pack -- familiar.aix`: prepares bundled SDK and shared modules, then creates the glasses package with the included AIX CLI.

Set `examples/agent/configuration.local.js` backendURL to the same server reachable from the glasses. LAN HTTP is a development option; deploy behind HTTPS for public use. The Studio simulator uses its own runtime proxy and cannot be assumed to reach a private LAN endpoint. Do not package server secrets or the old BACKEND_API_TOKEN. FAMILIAR obtains scoped device credentials at runtime. Retain `examples/agent/.aix/agent-id` for future updates.

## Pair and demonstrate

1. Open the maker in a phone browser. Create cat, bunny or blob; configure appearance, personality and name. Save.
2. Open FAMILIAR on glasses. A six-digit pairing code is displayed. Enter it in the maker's Connect screen within five minutes. Codes are single-use.
3. The glasses polls every three seconds and caches the last profile. Edit and save the phone profile to update the glasses without repackaging.
4. Start a call. The existing WHIP session carries microphone/speaker audio; the server resolves the paired owner and applies the saved persona to the real Agora join payload. Changes apply on the next call. Mouth movement derives from remote playback level, while thinking is the existing presentation heuristic, not a verified cloud thinking event.
5. In a second browser profile and on a second device, create a different pet. Turn discoverability on for both users. Create a room, join by code, and explicitly accept on both phones. Only then does the two-pet encounter become active. End on either phone to restore normal views.
6. Reopen the app to verify profile restoration. Device credentials expire in 24 hours and require re-pairing. Owner demo credentials expire in 30 days and are kept in that browser; this is not a production account recovery system.

The only exposed voice is the existing Minimax `English_captivating_female1` preset, labelled gentle English. There is no fabricated voice preview or alternate-voice simulation. Photos use the existing explicit user capture path; hardware voice/camera concurrency is not newly verified. ASCII fallback is available with `renderer: 'ascii'` in local configuration; its original cat shape does not implement all low-poly customization.

## Storage and security

One Node process owns a JSON store at `.local/familiar.json` (override FAMILIAR_STORE). Mutations are synchronous and atomically renamed. Run only one writer; multi-process hosting requires a database. Tokens are hashed at rest, owner IDs are enforced server-side, and public encounter payloads contain only pet name/ID/appearance. Six-digit code attempts and public account creation are rate-limited per IP. Requests are capped at 8 KiB. Same-origin mobile API requests are required; terminate TLS at a reverse proxy retaining the original Host header. This local hackathon identity flow is not production authentication.

## Device acceptance checklist — still required

- Confirm bidirectional WHIP enablement and AP endpoint with Agora support.
- Import/upload `familiar.aix` to Global Studio and verify the package includes `lib/agora-aiui`, `lib/familiar`, and `pages/call/index`.
- Use the same Global Rokid account in Hi Rokid; sync to actual glasses.
- Check viewport, readability and performance at the target firmware version; polygon loop starts near 11 fps.
- Test on-screen confirmation and temple tap independently; hear the real greeting; talk and interrupt; mute/unmute/speaker/end/retry.
- Check live captions and dedicated reading mode without hiding the companion during ordinary conversation.
- Pair two devices, update distinct pets, test reconnect/cache, mutual consent and encounter termination.
- Test explicit camera capture after working voice; no background capture.
- Close/hide/reopen the page and verify timers/audio/session cleanup.

Hardware voice, camera, device rendering, and two-glasses encounters have NOT been verified. BLE scanning/advertising and automatic physical proximity are future work. Room codes are explicit network invitations, not proximity detection. Store review submission is not part of this local build.

## Studio screen verification (2026-12-06)

Uploaded `familiar-rokid.aix` as Studio debug version 1.0.4. The simulator visibly renders the green low-poly cat, Momo name, FAMILIAR branding, offline status, and talk control. Replaced unsupported WXSS calc width with bound pixel dimensions. The cloud simulator cannot reach the private LAN backend, so live pairing and voice remain unverified there. The Studio code tree is an older whole-workspace import; use the self-uploaded package, not Repackage and Save. Hardware sync and device testing remain required.

## Repository provenance and interface

The workspace origin remains `shczhen/rokid-agora-seoul-guide` on `my-agent`. This is an integration project, not an identical checkout of `seoyehyun/Rokid-Hachathon`. The latter supplied the call page and ASCII character reference at commit `05c0b55`. The mobile maker, shared low-poly engine, profile/pairing backend and encounters are local additions. No changes have been pushed to either repository.

The mobile maker now opens directly into a companion editor with species cards, color swatches, appearance controls and direct personality/name/connect tabs. Save applies from any tab. The Rokid view toggle uses the shared renderer and is explicitly a display preview, not proof of device connectivity.

## Upstream five companions and contextual motion

Refetched origin/main at `24a2b3c` and found the newly added `character-studio.html`. The exact five presets are 몽이, 냥꾸, 토리, 쫑, 개굴. Their part definitions, assembly and depth rasterizer are extracted into `shared/studio-engine.js`, with DOM canvas allocation replaced by documented Canvas ImageData APIs. The previous three-species renderer remains only for existing saved profiles. Select an original preset to replace a legacy profile.

The editor is simplified to presets, coat color, accessories and save. Weather/navigation buttons are explicitly labelled motion previews, not live weather or navigation. The rain scene approaches with an umbrella, displays text, then retreats; navigation follows a screen-space arrow. These do not speak through Agora or reflect real route coordinates yet.

`app.json` now declares a persistent 1x2 companion Widget and a temporary overlay notice Widget using documented AIUI contracts. The call page has a Rain demo action. Adding the persistent Widget to the device home grid depends on the Rokid host UI and firmware. It is not an unrestricted OS-wide overlay and does not attach itself to another navigation application. Current widgets read the cached paired profile and use manual demo triggers. Actual weather provider, permitted location, route-event adapter, automatic triggers, cross-app display policy and on-device Widget testing remain pending.

## Nyangkku home prototype

Open `/rokid.html` on the LIVE local server for a standalone FAMILIAR home concept using the exact upstream 냥꾸 preset. It includes clock, home, illustrative weather, route motion and conversation screen controls. This web prototype does not reuse or replace the Rokid system shell, does not receive actual navigation or weather events, and does not initiate voice calls. `familiar-nyangkku.aix` is the latest local build with 냥꾸 as the unpaired default. Studio last confirmed uploaded version is 1.0.6 (`familiar-widget.aix`); on-device Widget execution remains unverified.

## Live home update — 2026-12-06 (supersedes earlier package status)

`familiar-live.aix` (482.22 KB) was built using `npm run example:pack -- familiar-live.aix` and uploaded to Global Studio as debug version **1.0.7**. After reloading Studio, Run Agent Directly visibly rendered the original 냥꾸, home clock and Home / Weather / Navigation / Talk controls. The Studio simulator displays Offline because its runtime cannot connect to the private LAN backend; successful native rendering is not proof of hardware GPS, pairing or audio operation.

The entry page is now `pages/home/index`. It uses the shared live controller and device geolocation for current-location Open-Meteo forecasts and a walking route to **서울 종합운동장역** (37.5113357, 127.0763422). Authenticated `/api/weather` and `/api/route` endpoints call Open-Meteo and FOSSGIS OSRM walking services. Location coordinates are shared with those providers for the requested feature, not persisted as location history by this server. Route instructions update from device positions; inaccurate/stale positions and off-route states are surfaced rather than replaced with simulated results. Rain approach animation is conditional on forecast data. Weather text is not spoken aloud. Widgets and `/rokid.html` remain explicit manual demonstrations; this app does not replace the system shell or overlay other apps.

The public routing provider failed through IPv6 on this network. Requests to the two fixed external provider endpoints now use scoped IPv4 HTTPS connections with timeouts, without changing global network settings. Verified live weather and a 1,792 m walking route with eight steps from a public COEX-area sample origin; that sample is not the user's location. Full suite: 148 tests passed; typecheck passed. After the IPv4 adjustment, the focused travel/profile suite passed all ten tests.

For hardware acceptance: keep `npm run example:server` running, connect the glasses/companion network to the same reachable LAN, sync Studio debug version 1.0.7 with the same Global account, pair via the maker's Connect view, and allow location when requested. Check actual weather, walking route updates and stop/hide cleanup on the device. The current packaged backend is `http://172.16.0.218:8787`; a changed laptop address requires updating local configuration and repackaging. `/rokid-live.html` is the browser view for real services, while `/rokid.html` is the visual demo. Hardware GPS, walking guidance, speech and Widget behavior still require physical-device testing. No GitHub push has been performed.
