<script setup>
  import wx from 'wx';
  import configuration from '../../configuration.js';
  import { defaultPet } from '../../lib/familiar/pet.js';
  import { drawPet } from '../../lib/familiar/renderer.js';
  import { destinations, findDestination } from '../../lib/familiar/travel.js';
  import { extractPlace } from '../../lib/familiar/voice-place.js';
  import { createLiveHome } from '../../lib/familiar/live-home.js';
  import { createFamiliarClient } from '../call/familiar.js';
  import {
    ARROW_COLORS,
    arrowStart,
    buildArrow,
    catPose,
    catWidth,
    makeCamera,
    projectArrow,
  } from '../../lib/familiar/nav3d.js';

  const VW = 960; // virtual drawing width; everything is scaled to the real canvas

  // Destination presets shown in the list (the Tutorial entry replaces the Sports Complex preset).
  const PRESETS = destinations.filter((d) => d.id !== 'sports-complex');
  // Tutorial: every guidance kind in turn, no GPS needed.
  const TUTORIAL = [
    { kind: 'forward', toTurn: 200, text: 'Continue straight for 200 m' },
    { kind: 'left', toTurn: 80, text: 'In 80 m, Turn left' },
    { kind: 'right', toTurn: 60, text: 'In 60 m, Turn right' },
    { kind: 'uturn', toTurn: 40, text: 'In 40 m, Turn around' },
    { kind: 'arrived', toTurn: 0, text: 'You have arrived' },
  ];

  export default {
    data: {
      phase: 'pick',
      // First entry: speak a destination. The rest are presets.
      choices: ['Say a destination', 'Tutorial', ...PRESETS.map((d) => d.name)],
      pick: 0,
      title: '',
      message: '',
      detail: '',
      toTurn: '',
      error: false,
      busy: false,
      bubble: '',
      clock: '',
      remain: '',
      hint: '',
      hasGuide: false,
      note: '',
      heard: '',
      width: 320,
      height: 214,
      displayWidth: 448,
      displayHeight: 300,
    },
    onLoad(query) {
      this.dead = false;
      this.query = query;
      this.hidden = false;
      this.pet = defaultPet;
      this.guide = null;
      this.familiar = createFamiliarClient(configuration.backendURL, (s) => {
        if (!this.dead) this.pet = s.profile;
      });
      this.familiar.start();
      // OSM walking route through the backend. (System navigation, which exposes no turn data,
      // is intentionally not used here: the 3D arrow needs the route's own turn information.)
      this.live = createLiveHome({
        geo: navigator.geolocation,
        api: async (path, body, signal) => {
          const auth = await this.familiar.authorization();
          const timeout = new AbortController();
          const cancel = () => timeout.abort();
          signal?.addEventListener('abort', cancel, { once: true });
          const timer = setTimeout(cancel, 18000);
          try {
            const r = await fetch(configuration.backendURL + '/api/' + path, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: auth },
              body: JSON.stringify(body),
              signal: timeout.signal,
            });
            const data = await r.json();
            if (!r.ok) throw Error(data.error || 'Cannot connect to the server.');
            return data;
          } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
          }
        },
        onUpdate: (patch) => {
          if (this.dead || this.hidden) return;
          const next = { ...patch };
          delete next.scene;
          delete next.arrow;
          if ('guide' in next) {
            this.setGuide(next.guide);
            const g = next.guide;
            next.hasGuide = !!g;
            next.toTurn = g ? (g.kind === 'arrived' ? '◎' : g.toTurn + ' m') : '';
            next.remain = g ? `${g.remaining} m · ${g.minutes} min` : '';
            delete next.guide;
          }
          this.setData(next);
        },
      });
    },
    onReady() {
      // Opened by voice ("take me to …"): start straight away with the place found by the backend.
      const spoken = this.spokenDestination(this.query);
      if (spoken) this.startWith(spoken);
      const w = Math.max(240, window.innerWidth);
      const h = Math.max(160, window.innerHeight);
      this.vh = Math.round((VW * h) / w);
      this.camera = makeCamera(VW, this.vh);
      this.setData({ width: 320, height: Math.round((320 * h) / w), displayWidth: w, displayHeight: h });
      this.timer = setInterval(() => this.draw(), 120);
      this.updateClock();
      this.clockTimer = setInterval(() => this.updateClock(), 20000);
    },
    updateClock() {
      if (this.dead) return;
      const d = new Date(Date.now() + 9 * 3600000);
      this.setData({ clock: String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') });
    },
    spokenDestination(query) {
      if (!query?.dest) return null;
      try {
        let raw = query.dest;
        try {
          raw = decodeURIComponent(raw);
        } catch {
          /* already decoded */
        }
        return findDestination(JSON.parse(raw));
      } catch {
        return null;
      }
    },
    startWith(d) {
      this.tutorial = null;
      this.guide = null;
      this.arrow = null;
      this.setData({ phase: 'guide', error: false, toTurn: '', remain: '', hint: '', hasGuide: false, message: '', detail: '', title: d.name });
      void this.live.navigate(d.id && d.id !== 'custom' ? d.id : d);
    },
    // New guidance: rebuild the 3D arrow; a different kind restarts the companion's flight.
    setGuide(guide) {
      if (!guide) {
        this.guide = null;
        this.arrow = null;
        return;
      }
      if (!this.guide || this.guide.kind !== guide.kind) this.flightStart = Date.now();
      this.guide = guide;
      this.arrow = buildArrow(guide.kind, arrowStart(guide.toTurn));
    },
    draw() {
      if (this.dead || this.hidden || !this.camera || this.data.phase !== 'guide') return;
      const road = wx.createCanvasContext('nav-road');
      const pet = wx.createCanvasContext('nav-pet');
      if (!road || !pet) return;
      const cw = this.data.width,
        ch = this.data.height,
        k = cw / VW,
        now = Date.now(),
        t = now / 1000;
      road.clearRect(0, 0, cw, ch);
      if (this.arrow) {
        const proj = projectArrow(this.arrow, this.camera, 0.04 + 0.05 * Math.sin(t * 2.4));
        for (const [list, color] of [
          [proj.walls, ARROW_COLORS.wall],
          [proj.tops, ARROW_COLORS.top],
        ]) {
          road.fillStyle = color;
          road.strokeStyle = color; // same colour: closes anti-aliasing seams, never an outline
          road.lineWidth = 1;
          for (const T of list) {
            road.beginPath();
            road.moveTo(T.q[0].x * k, T.q[0].y * k);
            road.lineTo(T.q[1].x * k, T.q[1].y * k);
            road.lineTo(T.q[2].x * k, T.q[2].y * k);
            road.closePath();
            road.fill();
            road.stroke();
          }
        }
      }
      road.flush();
      // Companion: separate layer, placed and scaled with the same perspective.
      const pose = this.arrow
        ? catPose(this.arrow, (now - this.flightStart) / 1000, { W: VW, H: this.vh, camera: this.camera })
        : null;
      if (!pose) {
        pet.clearRect(0, 0, cw, ch);
        pet.flush();
        return;
      }
      const hpx = catWidth(this.camera, pose.z) * 0.75;
      drawPet(pet, this.pet, {
        width: cw,
        height: ch,
        time: t,
        state: pose.state,
        yaw: pose.yaw,
        green: true,
        outline: false,
        zoom: (hpx * k) / ch,
        shift: (pose.x * k - cw / 2) / cw,
        lift: (pose.y * k - ch / 2) / ch,
      });
      pet.flush();
      if (pose.takeoff && this.lastBubble !== pose.cycle + ':' + this.flightStart) {
        this.lastBubble = pose.cycle + ':' + this.flightStart;
        this.say('이 길이야!');
        clearTimeout(this.bubbleTimer);
        this.bubbleTimer = setTimeout(() => !this.dead && this.setData({ bubble: '' }), 2100);
      }
    },
    start() {
      if (this.data.pick === 0) return this.listen();
      if (this.data.pick === 1) return this.startTutorial();
      this.startWith(PRESETS[this.data.pick - 2]);
    },
    // Tutorial: each tap / Enter shows the next guidance kind (arrow, distance and the companion's flight).
    startTutorial() {
      this.stopListening();
      this.live.stop();
      this.tutorial = -1;
      this.guide = null;
      this.arrow = null;
      this.setData({ phase: 'guide', error: false, title: 'TUTORIAL', hint: '', note: '', bubble: '' });
      this.advance();
    },
    advance() {
      if (this.tutorial == null || this.tutorial < -1) return;
      this.tutorial = (this.tutorial + 1) % TUTORIAL.length;
      const step = TUTORIAL[this.tutorial];
      this.setGuide({
        kind: step.kind,
        toTurn: step.toTurn,
        remaining: 310,
        minutes: 5,
      });
      this.setData({
        title: `TUTORIAL ${this.tutorial + 1}/${TUTORIAL.length}`,
        hint: 'tap or Enter: next · Back: exit',
        message: step.text,
        hasGuide: true,
        toTurn: step.kind === 'arrived' ? '◎' : step.toTurn + ' m',
        remain: step.kind === 'arrived' ? '0 m' : '310 m · 5 min',
        error: false,
      });
    },
    // Speech output through the runtime's TTS; the caption bubble is only a fallback.
    say(text) {
      let spoken = false;
      try {
        if (typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
          const u = new SpeechSynthesisUtterance(text);
          try {
            u.lang = 'ko-KR';
          } catch {
            /* default language */
          }
          speechSynthesis.speak(u, 'immediate');
          spoken = true;
        }
      } catch {
        /* fall back to the caption */
      }
      if (spoken) return;
      this.setData({ bubble: text });
      clearTimeout(this.bubbleTimer);
      this.bubbleTimer = setTimeout(() => !this.dead && this.setData({ bubble: '' }), 2100);
    },
    // Voice destination: listen, pull the place out of the sentence, search it, then navigate.
    listen() {
      const Recognition = typeof SpeechRecognition !== 'undefined' ? SpeechRecognition : null;
      if (!Recognition) return this.endListen('Voice input is not available on this device.');
      this.stopListening();
      this.setData({ phase: 'listen', title: 'Listening…', message: 'Say where you want to go.', heard: '', note: '' });
      let heard = false;
      let rec;
      try {
        rec = new Recognition();
        rec.lang = 'ko-KR';
        rec.continuous = false;
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (event) => {
          const best = event.results?.[event.resultIndex ?? 0]?.[0] ?? event.results?.[0]?.[0];
          const text = best?.transcript;
          if (this.rec !== rec || !text) return;
          heard = true;
          this.rec = null;
          void this.heardText(String(text));
        };
        rec.onerror = (event) => {
          if (this.rec === rec) this.endListen(`Could not hear you (${event?.error || 'error'}).`);
        };
        rec.onend = () => {
          if (this.rec === rec && !heard) this.endListen('Did not catch that. Try again.');
        };
        this.rec = rec;
        rec.start();
      } catch {
        this.rec = null;
        this.endListen('Voice input is unavailable right now.');
      }
    },
    stopListening() {
      const rec = this.rec;
      this.rec = null;
      try {
        rec?.abort();
      } catch {
        /* already stopped */
      }
    },
    endListen(note) {
      this.stopListening();
      if (!this.dead) this.setData({ phase: 'pick', note, error: false });
    },
    async heardText(text) {
      const place = extractPlace(text);
      if (!place) return this.endListen(`I could not tell the place from “${text}”.`);
      this.setData({ heard: text, message: `Searching “${place}”…` });
      try {
        const response = await fetch(configuration.backendURL + '/api/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: await this.familiar.authorization() },
          body: JSON.stringify({ query: place }),
        });
        const data = await response.json();
        if (this.dead || this.data.phase !== 'listen') return;
        if (!response.ok) throw Error(data.error || 'Place search failed.');
        const found = data.results?.[0];
        if (!found) return this.endListen(`No place found for “${place}”.`);
        this.say(`${found.name}까지 안내할게요`);
        this.startWith(findDestination(found));
      } catch (error) {
        if (!this.dead) this.endListen(error.message);
      }
    },
    back() {
      this.tutorial = null;
      this.live.stop();
      this.guide = null;
      this.arrow = null;
      this.setData({ phase: 'pick', error: false, bubble: '', toTurn: '', remain: '', hint: '', hasGuide: false });
    },
    choose(event) {
      const index = Number(event.currentTarget?.dataset?.index);
      if (Number.isInteger(index)) {
        this.setData({ pick: index });
        this.start();
      }
    },
    onKeyUp(event) {
      if (this.dead || this.hidden) return;
      if (this.data.phase === 'listen') {
        if (event.code === 'Backspace' || event.code === 'Enter') {
          event.preventDefault();
          this.endListen('');
        }
        return;
      }
      if (this.data.phase === 'guide') {
        if (event.code === 'Enter' && this.tutorial != null) {
          event.preventDefault();
          this.advance();
          return;
        }
        if (event.code === 'Backspace' || event.code === 'Enter') {
          event.preventDefault();
          this.back();
        }
        return;
      }
      const n = this.data.choices.length;
      if (event.code === 'ArrowUp' || event.code === 'ArrowLeft') {
        event.preventDefault();
        this.setData({ pick: (this.data.pick + n - 1) % n });
      } else if (event.code === 'ArrowDown' || event.code === 'ArrowRight') {
        event.preventDefault();
        this.setData({ pick: (this.data.pick + 1) % n });
      } else if (event.code === 'Enter') {
        event.preventDefault();
        this.start();
      }
    },
    onShow() {
      this.hidden = false;
    },
    onHide() {
      this.hidden = true;
      this.live?.stop();
      this.stopListening();
      if (this.data.phase !== 'pick') this.setData({ phase: 'pick', bubble: '', toTurn: '' });
    },
    onUnload() {
      this.dead = true;
      clearInterval(this.timer);
      clearInterval(this.clockTimer);
      clearTimeout(this.bubbleTimer);
      this.stopListening();
      this.familiar?.stop();
      this.live?.stop();
    },
  };
</script>
<page>
  <view class="screen">
    <view ink:if="{{phase === 'pick'}}" class="pick">
      <text class="hud">Walk to…</text>
      <view
        ink:for="{{choices}}"
        class="choice {{index === pick ? 'selected' : ''}}"
        data-index="{{index}}"
        bindtap="choose"
      >
        <text>{{item}}</text>
      </view>
      <text class="hint">Select a destination · Enter to start</text>
      <text ink:if="{{note}}" class="note">{{note}}</text>
    </view>
    <view ink:elif="{{phase === 'listen'}}" class="pick">
      <text class="hud">{{title}}</text>
      <text class="listen">{{message}}</text>
      <text ink:if="{{heard}}" class="note">“{{heard}}”</text>
      <text class="hint">Try “Take me to Seoul Station” · Enter to cancel</text>
    </view>
    <view ink:else class="guide" bindtap="advance">
      <canvas
        id="nav-road"
        class="layer back"
        width="{{width}}"
        height="{{height}}"
        style="width:{{displayWidth}}px;height:{{displayHeight}}px;"
      ></canvas>
      <canvas
        id="nav-pet"
        class="layer front"
        width="{{width}}"
        height="{{height}}"
        style="width:{{displayWidth}}px;height:{{displayHeight}}px;"
      ></canvas>
      <text class="clock">{{clock}}</text>
      <view class="tr">
        <text class="tr1">{{title}}</text>
        <text ink:if="{{hint}}" class="tr2">{{hint}}</text>
      </view>
      <view ink:if="{{hasGuide}}" class="bl">
        <text class="big">{{toTurn}}</text>
        <text class="lab">NEXT TURN</text>
        <text class="cue">{{message}}</text>
      </view>
      <view ink:if="{{hasGuide}}" class="br">
        <text class="mid">{{remain}}</text>
        <text class="lab">REMAINING · WALKING</text>
      </view>
      <view ink:if="{{!hasGuide}}" class="status">
        <text class="message">{{message}}</text>
        <text class="detail">{{detail}}</text>
      </view>
      <text ink:if="{{bubble}}" class="bubble">{{bubble}}</text>
    </view>
  </view>
</page>
<style>
  .screen { width: 100%; height: 100vh; background-color: #000; color: #40ff5e; position: relative; }
  .pick { width: 100%; padding: 16px; gap: 10px; }
  .hud { font-size: 14px; color: rgba(64, 255, 94, 0.72); }
  .choice { padding: 10px 14px; font-size: 18px; color: rgba(64, 255, 94, 0.72); border-radius: 6px; border-width: 1px; border-style: solid; border-color: rgba(64, 255, 94, 0.24); }
  .selected { color: #40ff5e; border-color: #40ff5e; background-color: rgba(64, 255, 94, 0.12); }
  .listen { font-size: 20px; line-height: 26px; }
  .note { font-size: 13px; color: rgba(64, 255, 94, 0.72); }
  .hint { font-size: 11px; color: rgba(64, 255, 94, 0.48); }
  .guide { width: 100%; height: 100vh; position: relative; }
  .layer { position: absolute; left: 0; top: 0; }
  .back { z-index: 1; }
  .front { z-index: 3; }
  .clock { position: absolute; left: 14px; top: 10px; z-index: 2; font-size: 18px; font-weight: 600; color: rgba(64, 255, 94, 0.72); }
  .tr { position: absolute; right: 14px; top: 12px; z-index: 2; align-items: flex-end; gap: 2px; max-width: 55%; }
  .tr1 { font-size: 11px; color: rgba(64, 255, 94, 0.48); }
  .tr2 { font-size: 10px; color: rgba(64, 255, 94, 0.48); }
  .bl { position: absolute; left: 16px; bottom: 12px; z-index: 2; gap: 4px; }
  .br { position: absolute; right: 16px; bottom: 12px; z-index: 2; align-items: flex-end; gap: 4px; }
  .big { font-size: 40px; line-height: 46px; font-weight: 600; color: #40ff5e; }
  .mid { font-size: 20px; line-height: 26px; font-weight: 600; color: rgba(64, 255, 94, 0.72); }
  .lab { font-size: 10px; line-height: 14px; letter-spacing: 0.08em; color: rgba(64, 255, 94, 0.48); }
  .cue { margin-top: 6px; font-size: 14px; line-height: 20px; color: rgba(64, 255, 94, 0.72); }
  .status { position: absolute; left: 16px; bottom: 12px; z-index: 2; gap: 6px; width: 80%; }
  .message { font-size: 15px; line-height: 22px; }
  .detail { font-size: 11px; line-height: 16px; color: rgba(64, 255, 94, 0.72); }
  .bubble { position: absolute; z-index: 4; left: 40%; top: 18%; font-size: 16px; padding: 6px 12px; border-radius: 10px; border-width: 1px; border-style: solid; border-color: #40ff5e; background-color: #031a08; }
</style>
