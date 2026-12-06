<script setup>
  import wx from 'wx';
  import { blend, CELL_H, FONT, moodFor, renderFrame, ROWS } from '../call/character.js';
  import { clockText, depthScale, H, pickTarget, TILES, W } from './home-logic.js';

  export default {
    data: {
      tiles: TILES,
      focus: 3,
      clock: '00:00',
      online: true,
      notice: '',
    },
    onLoad() {
      this.unloaded = false;
      this.pageHidden = false;
      this.refreshClock();
      this.clockTimer = setInterval(() => this.refreshClock(), 20000);
      const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      this.setData({ online });
    },
    onReady() {
      this.petStart = Date.now();
      this.petMood = moodFor('idle');
      this.pos = { x: 20, y: 150, z: 1 };
      this.target = pickTarget();
      this.nextPick = 4;
      this.petTimer = setInterval(() => this.drawPet(), 90);
    },
    refreshClock() {
      this.setData({ clock: clockText(new Date()) });
    },
    drawPet() {
      if (this.unloaded || this.pageHidden) return;
      const ctx = wx.createCanvasContext('pet');
      if (!ctx) return;
      const t = (Date.now() - this.petStart) / 1000;
      if (t > this.nextPick) {
        this.target = pickTarget();
        this.nextPick = t + 4 + Math.random() * 4;
      }
      const k = 0.05; // ease toward the target
      const p = this.pos;
      p.x += (this.target.x - p.x) * k;
      p.y += (this.target.y - p.y) * k;
      p.z += (this.target.z - p.z) * k;
      const s = depthScale(p.z + Math.sin(t * 0.8) * 0.15);
      this.petMood = blend(this.petMood, moodFor('idle'), 0.15);
      const rows = renderFrame(t, this.petMood, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(s, s);
      ctx.font = FONT;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#40ff5e';
      ctx.globalAlpha = 0.45 + 0.55 * s; // distance fade
      for (let r = 0; r < ROWS; r++) ctx.fillText(rows[r], 0, r * CELL_H);
      ctx.restore();
      ctx.flush();
    },
    onKeyUp(event) {
      if (this.unloaded || this.pageHidden) return;
      const n = this.data.tiles.length;
      if (event.code === 'ArrowLeft' || event.code === 'ArrowUp') {
        event.preventDefault();
        this.setData({ focus: (this.data.focus + n - 1) % n, notice: '' });
      } else if (event.code === 'ArrowRight' || event.code === 'ArrowDown') {
        event.preventDefault();
        this.setData({ focus: (this.data.focus + 1) % n, notice: '' });
      } else if (event.code === 'Enter') {
        event.preventDefault();
        this.openTile(this.data.focus);
      }
    },
    tapTile(event) {
      const index = Number(event.currentTarget?.dataset?.index);
      if (Number.isInteger(index)) {
        this.setData({ focus: index });
        this.openTile(index);
      }
    },
    openTile(index) {
      const tile = this.data.tiles[index];
      if (!tile) return;
      if (!tile.url) {
        this.setData({ notice: `${tile.label} 준비 중` });
        return;
      }
      wx.navigateTo({ url: tile.url });
    },
    onShow() {
      this.pageHidden = false;
    },
    onHide() {
      this.pageHidden = true;
    },
    onUnload() {
      this.unloaded = true;
      if (this.petTimer != null) clearInterval(this.petTimer);
      if (this.clockTimer != null) clearInterval(this.clockTimer);
      this.petTimer = null;
      this.clockTimer = null;
    },
  };
</script>
<page>
  <view class="screen">
    <canvas id="pet" class="pet" width="480" height="352"></canvas>
    <view class="statusbar">
      <text class="clock">{{clock}}</text>
      <view class="status-right">
        <text class="net">{{online ? 'ONLINE' : 'OFFLINE'}}</text>
      </view>
    </view>
    <view class="tiles">
      <view ink:for="{{tiles}}" class="tile {{index === focus ? 'tile-focus' : ''}}" data-index="{{index}}" bindtap="tapTile">
        <image class="tile-icon" src="{{item.icon}}" mode="aspectFit"></image>
        <text class="tile-label">{{item.label}}</text>
      </view>
    </view>
    <text class="notice">{{notice}}</text>
  </view>
</page>
<style>
  :root {
    --color-background: #000000;
    --color-text-primary: rgba(64, 255, 94, 0.72);
    --color-text-secondary: rgba(64, 255, 94, 0.48);
  }
  .screen {
    width: 100%;
    height: 100vh;
    box-sizing: border-box;
    padding: 6px 16px;
    flex-direction: column;
    justify-content: space-between;
    background-color: var(--color-background);
    color: var(--color-text-primary);
  }
  .pet { position: absolute; left: 0; top: 0; width: 480px; height: 352px; }
  .statusbar { width: 100%; flex-direction: row; align-items: center; justify-content: space-between; height: 22px; }
  .clock { font-size: 18px; font-weight: 600; color: #40ff5e; }
  .status-right { flex-direction: row; gap: 8px; }
  .net { font-size: 11px; letter-spacing: 0.08em; color: var(--color-text-secondary); }
  .tiles { width: 100%; flex-direction: row; gap: 10px; justify-content: center; }
  .tile {
    width: 100px;
    height: 78px;
    box-sizing: border-box;
    border: 1px solid rgba(64, 255, 94, 0.24);
    border-radius: 6px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    --image-svg-tint: rgba(64, 255, 94, 0.72);
  }
  .tile-focus {
    border: 2px solid #40ff5e;
    background-color: rgba(64, 255, 94, 0.12);
    --image-svg-tint: #40ff5e;
  }
  .tile-icon { width: 30px; height: 30px; }
  .tile-label { font-size: 13px; color: var(--color-text-primary); }
  .notice { width: 100%; height: 18px; font-size: 13px; color: var(--color-text-secondary); text-align: center; }
</style>
