# Nyangkku behavior commands

Start `npm run simulator:build` and `npm run example:server`, then open
`http://127.0.0.1:8787/voice-simulator.html`. Choose **Connect text + voice**
for text input and Agora audio output without microphone capture.

The Agora agent calls the `controlCompanion` local tool after interpreting
natural Korean or English requests. This is not client-side keyword matching.
Supported intentions: approach, retreat, open umbrella, close umbrella, wait.

Try `가까이 와`, `우산 펴`, `거기서 기다려`. To interrupt movement, send
`조금 멀리 가줄래?` followed immediately by `잠깐, 거기서 멈춰`.
Transitions begin at the current pose. Waiting preserves position and umbrella
state until another command. Explicit commands take priority over forecast
choreography; weather questions still fetch real weather but do not override
an explicit held pose. Rain rehearsal explicitly resets manual control.

The home is a Rokid-inspired application screen, not a replacement system
launcher. In the foreground AIUI page, `onVoiceWakeup` replaces the default
wake action with the app's Agora voice session. The browser does not run
wake-word detection. The app does not read the built-in Rokid AI conversation.
Actual glasses wake-word recognition and microphone behavior need device testing.

Verified in the live browser: approach, open umbrella, wait, retreat interrupted
by wait; incoming Agora audio and action-tool receipts. All 166 automated tests,
type checking and the included `npm run example:pack` command passed.

Weather activity suggestions call getCurrentWeather before selecting picnic. The picnic action unrolls a checkered mat and settles the companion down. Wait preserves the resting pose; movement gets up and folds the mat. AIUI Global upload verified as version 1.0.17 (489.05 KB). Physical glasses validation is pending device connection.
