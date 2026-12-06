<script setup>
  import wx from 'wx';
  import configuration from '../../configuration.js';
  import { defaultPet } from '../../lib/familiar/pet.js';
  import { drawPet } from '../../lib/familiar/renderer.js';
  import { destinations } from '../../lib/familiar/travel.js';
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
    roadSegments,
  } from '../../lib/familiar/nav3d.js';

  const VW = 960; // virtual drawing width; everything is scaled to the real canvas

  export default {
    data: {
      phase: 'pick',
      choices: destinations.map((d) => d.name),
      pick: 0,
      title: '',
      message: '',
      detail: '',
      toTurn: '',
      error: false,
      busy: false,
      bubble: '',
      width: 320,
      height: 214,
      displayWidth: 448,
      displayHeight: 300,
    },
    onLoad() {
      this.dead = false;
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
            next.toTurn = next.guide && next.guide.kind !== 'arrived' ? next.guide.toTurn + ' m' : '';
            delete next.guide;
          }
          this.setData(next);
        },
      });
    },
    onReady() {
      const w = Math.max(240, window.innerWidth);
      const h = Math.max(160, window.innerHeight);
      this.vh = Math.round((VW * h) / w);
      this.camera = makeCamera(VW, this.vh);
      this.setData({ width: 320, height: Math.round((320 * h) / w), displayWidth: w, displayHeight: h });
      this.timer = setInterval(() => this.draw(), 120);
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
      road.lineWidth = 1;
      for (const [a, b, al] of roadSegments(t)) {
        const p = this.camera.project(a),
          q = this.camera.project(b);
        if (!p || !q) continue;
        road.strokeStyle = `rgba(64,255,94,${al * 0.7})`;
        road.beginPath();
        road.moveTo(p.x * k, p.y * k);
        road.lineTo(q.x * k, q.y * k);
        road.stroke();
      }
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
        this.setData({ bubble: '이 길이야!' });
        clearTimeout(this.bubbleTimer);
        this.bubbleTimer = setTimeout(() => !this.dead && this.setData({ bubble: '' }), 2100);
      }
    },
    start() {
      const d = destinations[this.data.pick];
      this.guide = null;
      this.arrow = null;
      this.setData({ phase: 'guide', error: false, toTurn: '', message: '', detail: '', title: d.name });
      void this.live.navigate(d.id);
    },
    back() {
      this.live.stop();
      this.guide = null;
      this.arrow = null;
      this.setData({ phase: 'pick', error: false, bubble: '', toTurn: '' });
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
      if (this.data.phase === 'guide') {
        if (event.code === 'Backspace' || event.code === 'Enter') {
          event.preventDefault();
          this.back();
        }
        return;
      }
      const n = destinations.length;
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
      if (this.data.phase === 'guide') this.setData({ phase: 'pick', bubble: '', toTurn: '' });
    },
    onUnload() {
      this.dead = true;
      clearInterval(this.timer);
      clearTimeout(this.bubbleTimer);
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
    </view>
    <view ink:else class="guide">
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
      <view class="info">
        <text class="title">{{title}}</text>
        <text ink:if="{{toTurn}}" class="turn">{{toTurn}}</text>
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
  .hint { font-size: 11px; color: rgba(64, 255, 94, 0.48); }
  .guide { width: 100%; height: 100vh; position: relative; }
  .layer { position: absolute; left: 0; top: 0; }
  .back { z-index: 1; }
  .front { z-index: 3; }
  .info { position: absolute; left: 16px; bottom: 12px; z-index: 2; gap: 3px; width: 70%; }
  .title { font-size: 12px; color: rgba(64, 255, 94, 0.72); }
  .turn { font-size: 38px; line-height: 42px; }
  .message { font-size: 15px; line-height: 20px; }
  .detail { font-size: 11px; color: rgba(64, 255, 94, 0.72); }
  .bubble { position: absolute; z-index: 4; left: 40%; top: 18%; font-size: 16px; padding: 6px 12px; border-radius: 10px; border-width: 1px; border-style: solid; border-color: #40ff5e; background-color: #031a08; }
</style>
