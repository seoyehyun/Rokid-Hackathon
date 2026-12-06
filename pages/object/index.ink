<script setup>
  import { createAgoraVoiceSession, createHttpVoiceBackend } from '../../lib/agora-aiui/voice.js';
  import { getCallCopy } from '../call/copy.js';
  import { createCallTools } from './tools.js';
  import wx from 'wx';
  import { captureInkPhoto, capturePhoto } from '../call/photo.js';
  import configuration from '../../configuration.js';
  import { changedFields, createCaptionReader, presentCall } from '../call/presentation.js';
  import { blend, CELL_H, FONT, moodFor, renderFrame, ROWS } from '../call/character.js';

  import { motion, drawPet as drawLowPoly } from '../../lib/familiar/renderer.js';
  import { defaultPet } from '../../lib/familiar/pet.js';
  import { createFamiliarClient } from '../call/familiar.js';
  const copy = { ...getCallCopy(configuration.provider), name: 'FAMILIAR' };

  // Give the mounted camera a short warm-up before asking the native context for one still.
  function waitForCamera(signal) {
    return new Promise((resolve) => {
      const cancel = () => {
        clearTimeout(timer);
        resolve(false);
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', cancel);
        resolve(true);
      }, 700);
      signal.addEventListener('abort', cancel, { once: true });
    });
  }

  export default {
    data: {
      ...presentCall({}, false, {}, configuration.provider),
      copy,
      petName: defaultPet.name, visitorName: '', pairCode: '', syncStatus: 'Connecting profile…', petWidth: 448, petHeight: 190,
      photoFirstTrial: configuration.photoFirstTrial === true,
      inkCamera: configuration.cameraCapture === 'ink-camera' && !configuration.photoFirstTrial,
      cameraOpen: false,
      closing: false,
      trialStartLabel: 'Take photo & talk',
      micMuted: false,
      micSuppressed: false,
      speakerMuted: false,
      clock: '00:00',
      orbColor: 'default',
      objectHint: configuration.localTools ? 'Start, then ask: What is this?' : 'Off: set localTools to true',
      focusStyle: '', focusLabel: '', focusPoly: false, focusW: 480, focusH: 352, labelStyle: '', petPos: '',
      pressed: '',
      captionSpeaker: '',
      captionLines: [],
      readingCaptions: false,
      controlFocus: 'photo',
      voiceFocus: 'end',
      captionPage: 0,
      captionTotal: 0,
      captionFollowing: true,
      reviewAfterCall: false,
      captionStatus: '',
      photoReady: false,
      photoBusy: false,
      photoStatus: '',
    },
    onLoad() {
      this.unloaded = false;
      this.petProfile = defaultPet;
      this.familiar = createFamiliarClient(configuration.backendURL, (state) => {
        if(this.unloaded) return;
        this.petProfile = state.profile; this.visitor = state.visitor;
        this.setData({petName:state.profile.name, visitorName:state.visitor?.name || '', pairCode:state.code, syncStatus:state.status || '', copy:{...copy,name:state.profile.name}});
      });
      this.familiar.start();
      this.readWindowInfo();
      this.nextStartAt = 0;
      this.nextControlAt = 0;
      this.readerClock = setInterval(() => {
        if (this.unloaded || this.pageHidden) return;
        const now = Date.now();
        if (this.photoNoticeUntil && now >= this.photoNoticeUntil) {
          this.photoNoticeUntil = 0;
          if (!this.data.photoBusy) this.setData({ photoStatus: '' });
        }
        if ((this.data.canControl || this.data.reviewAfterCall) && !this.data.cameraOpen && this.reader) this.renderCaptions(now);
      }, 100);
      this.backend = createHttpVoiceBackend({
        baseURL: configuration.backendURL,
        allowPrivateHttp: true,
        authorization: this.familiar.authorization,
      });
    },
    previewRain() { window.open('widgets/notice/index?kind=rain', '_widget'); },
    onKeyUp(event) {
      if (this.unloaded || this.pageHidden) return;
      if (this.data.closing) {
        if (event.code !== 'Backspace' || this.closeThroughWindow) event.preventDefault();
        return;
      }
      if (event.code === 'Backspace') {
        // At the root Ink closes on an unhandled Back. Keep the JS context alive
        // while an active call releases its microphone, WHIP and cloud session.
        if (this.data.active || this.photoController || this.data.photoBusy) {
          this.closeThroughWindow = typeof window !== 'undefined' && typeof window.close === 'function';
          if (this.closeThroughWindow) event.preventDefault();
          this.setData({ closing: true });
          this.releaseForExit().then(() => {
            if (this.closeThroughWindow && !this.unloaded) window.close();
          });
        }
        return;
      }
      if ((event.code === 'ArrowUp' || event.code === 'ArrowDown') && this.reader && !this.data.cameraOpen &&
          ((this.data.canControl && this.data.photoReady) || this.data.reviewAfterCall)) {
        event.preventDefault();
        if (this.data.photoBusy) return;
        if (this.data.readingCaptions) {
          const now = Date.now();
          this.reader.move(event.code === 'ArrowUp' ? -1 : 1, now);
          this.renderCaptions(now);
        } else {
          const controls = this.data.reviewAfterCall ? ['start', 'captions'] : ['photo', 'captions', 'end'];
          const delta = event.code === 'ArrowUp' ? -1 : 1;
          const index = controls.indexOf(this.data.controlFocus);
          this.setData({ controlFocus: controls[(index + delta + controls.length) % controls.length] });
        }
        return;
      }
      if (this.data.active && !this.data.reviewAfterCall && !(this.data.canControl && this.data.photoReady)) {
        if ((event.code === 'ArrowUp' || event.code === 'ArrowDown') && this.data.canControl) {
          event.preventDefault();
          const controls = this.voiceControls();
          const delta = event.code === 'ArrowUp' ? -1 : 1;
          const index = controls.indexOf(this.data.voiceFocus);
          this.setData({ voiceFocus: controls[(index + delta + controls.length) % controls.length] });
          return;
        }
        if (event.code === 'Enter') {
          event.preventDefault();
          this.activateVoiceControl(this.data.voiceFocus);
          return;
        }
      }
      // GlobalHook also occurs for gestures other than confirmation.
      if (!this.data.inkCamera && !this.data.photoFirstTrial && event.code === 'GlobalHook' && ['idle', 'failed'].includes(this.data.phase)) {
        void this.connect();
        return;
      }
      if (event.code !== 'Enter') return;
      if (this.data.readingCaptions || this.data.reviewAfterCall || (this.data.canControl && this.data.photoReady)) {
        event.preventDefault();
        this.activateSelection();
      } else if (!this.data.active && !this.data.busy) {
        event.preventDefault();
        void this.connect();
      }
    },
    activateSelection(requested) {
      if (this.unloaded || this.pageHidden || this.data.closing || this.data.cameraOpen || this.data.photoBusy || this.data.busy) return;
      if (Date.now() < this.nextControlAt || Date.now() < this.nextStartAt) return;
      if (this.data.readingCaptions) {
        this.leaveReading();
        return;
      }
      if (!this.data.reviewAfterCall && !(this.data.canControl && this.data.photoReady)) return;
      const control = typeof requested === 'string' ? requested : this.data.controlFocus;
      if (control === 'captions' && this.reader) {
        const now = Date.now();
        this.nextControlAt = now + 350;
        this.reader.hold(now);
        this.setData({ readingCaptions: true, controlFocus: 'captions' });
        this.renderCaptions(now);
      } else if (control === 'start' && !this.data.active) {
        void this.connect();
      } else if (control === 'end' && this.data.active) {
        this.nextControlAt = Date.now() + 350;
        this.stop();
      } else if (control === 'photo' && this.data.canControl) {
        if (this.data.controlFocus !== 'photo') this.setData({ controlFocus: 'photo' });
        this.activatePhotoControl();
      }
    },
    voiceControls() {
      if (!this.data.canControl) return ['end'];
      return this.data.micSuppressed ? ['end', 'sound'] : ['microphone', 'end', 'sound'];
    },
    activateVoiceControl(control) {
      const now = Date.now();
      if (this.unloaded || this.pageHidden || this.data.closing || !this.data.active || this.data.phase === 'stopping' ||
          now < this.nextStartAt || now < this.nextControlAt || !this.voiceControls().includes(control)) return;
      this.nextControlAt = now + 350;
      this.setData({ voiceFocus: control });
      if (control === 'end') this.stop();
      else if (control === 'microphone') this.toggleMicrophone();
      else if (this.data.canResume) void this.resumeAudio();
      else this.toggleSpeaker();
    },
    selectVoiceEnd() { this.activateVoiceControl('end'); },
    selectVoiceMic() { this.activateVoiceControl('microphone'); },
    selectVoiceSound() { this.activateVoiceControl('sound'); },
    selectEnd() { this.activateSelection('end'); },
    selectPhoto() { this.activateSelection('photo'); },
    selectCaptions() { this.activateSelection('captions'); },
    selectStart() { this.activateSelection('start'); },
    leaveReading() {
      const now = Date.now();
      this.nextControlAt = now + 350;
      if (this.data.canControl) this.reader.jumpToLatest(now);
      this.setData({ readingCaptions: false, controlFocus: 'captions' });
      this.renderCaptions(now);
    },
    activatePhotoControl() {
      if (this.unloaded || this.pageHidden || this.data.closing || !this.data.canControl || !this.data.photoReady) return;
      const now = Date.now();
      if (now < this.nextControlAt || now < this.nextStartAt || this.data.photoBusy) return;
      // A host can deliver both the confirmation key and a completed tap.
      this.nextControlAt = now + 450;
      if (this.data.canResume) void this.resumeAudio();
      else if (this.data.speakerMuted) this.toggleSpeaker();
      else void this.takePhoto();
    },
    closeViewfinder() {
      if (!this.unloaded && this.data.cameraOpen) this.setData({ cameraOpen: false });
    },
    readWindowInfo() {
      if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) return;
      try {
        if (typeof wx !== 'undefined') this.windowInfo = wx.getWindowInfo?.();
      } catch {
        // Some hosts expose neither window size API.
      }
    },
    onReady() {
      // Shared low-poly character with ASCII fallback; redrawn at ~11 fps while the page is visible.
      const w = typeof window !== 'undefined' ? window.innerWidth : this.windowInfo?.windowWidth;
      const h = typeof window !== 'undefined' ? window.innerHeight : this.windowInfo?.windowHeight;
      this.setData({petWidth:Math.max(160,(w || 480)-32),petHeight:Math.max(100,Math.min(210,(h || 352)-142))});
      this.petStart = Date.now();
      this.petMood = moodFor('idle');
      this.petTimer = setInterval(() => this.drawPet(), 90);
    },
    // The character walks next to the object the voice agent just described and outlines it.
    // Box values are fractions of the shared photo; the lens is assumed to match the camera view.
    // Place the outline and the character for a box (fractions of the photo). The box is padded a
    // little so the outline still covers the object if the wearer's head moved.
    showFocus(box, label) {
      const W = (typeof window !== 'undefined' ? window.innerWidth : this.windowInfo?.windowWidth) || 480;
      const H = (typeof window !== 'undefined' ? window.innerHeight : this.windowInfo?.windowHeight) || 352;
      const padX = box.width * 0.08 + 0.012, padY = box.height * 0.08 + 0.012;
      const px = Math.max(0, box.x - padX), py = Math.max(0, box.y - padY);
      const left = Math.round(px * W), top = Math.round(py * H);
      const width = Math.round(Math.min(1 - px, box.width + 2 * padX) * W);
      const height = Math.round(Math.min(1 - py, box.height + 2 * padY) * H);
      const reach = 56; // pet half-size, so it stands beside the box instead of covering it
      const side = left - reach >= 16 ? left - reach : Math.min(W - reach, left + width + reach);
      const homeX = 16 + this.data.petWidth / 2, homeY = 59 + this.data.petHeight / 2;
      this.petTarget = {
        x: Math.max(-homeX + reach, Math.min(side - homeX, W - reach - homeX)),
        y: Math.max(-homeY + reach, Math.min(top + height / 2 - homeY, H - reach - homeY)),
      };
      const data = {
        focusW: W, focusH: H,
        focusStyle: `left:${left}px;top:${top}px;width:${width}px;height:${height}px;`,
        labelStyle: `left:${left}px;top:${Math.max(0, top - 22)}px;`,
      };
      if (label !== undefined) data.focusLabel = label;
      this.setData(data);
    },
    // The character walks next to the object the voice agent just described and outlines it.
    focusObject(label, box) {
      clearTimeout(this.focusTimer);
      clearTimeout(this.trackTimer);
      this.trackController?.abort();
      this.focusTimer = setTimeout(() => this.clearFocus(), 20000);
      this.focusPolygon = null;
      this.focusBox = box;
      const token = (this.focusToken = (this.focusToken || 0) + 1);
      this.setData({ focusPoly: false });
      this.showFocus(box, String(label || ''));
      // Upgrade the box to the object's real outline when the backend has a segmentation model.
      const sessionId = this.photoSessionId;
      if (sessionId && this.backend?.outline) {
        this.backend.outline({ sessionId, box })
          .then((result) => result?.polygon && this.applyOutline(result.polygon, token))
          .catch(() => {});
      }
      this.scheduleTrack(token, 0);
    },
    applyOutline(polygon, token) {
      if (this.unloaded || this.focusToken !== token) return;
      const xs = polygon.map((p) => p[0]), ys = polygon.map((p) => p[1]);
      const x = Math.min(...xs), y = Math.min(...ys);
      const bounds = { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
      this.focusPolygon = polygon;
      this.focusBox = bounds; // the next refresh looks for the object where it was last seen
      this.showFocus(bounds);
      this.setData({ focusPoly: true });
      setTimeout(() => this.drawFocus(token), 60);
    },
    // While the character explains, re-photograph the scene a few times so the outline follows the
    // object if the wearer turned their head. These photos go to the backend only, not the voice agent.
    scheduleTrack(token, count) {
      if (configuration.objectTracking === false || !this.data.inkCamera || count >= 4) return;
      clearTimeout(this.trackTimer);
      this.trackTimer = setTimeout(() => void this.refreshFocus(token, count), 4000);
    },
    async refreshFocus(token, count) {
      this.trackTimer = null;
      if (this.unloaded || this.pageHidden || this.focusToken !== token || !this.photoSessionId) return;
      if (this.photoController || this.data.photoBusy || this.trackController) return this.scheduleTrack(token, count + 1);
      const controller = new AbortController();
      this.trackController = controller;
      try {
        this.setData({ cameraOpen: true });
        if (!(await waitForCamera(controller.signal))) return;
        const image = await captureInkPhoto(wx, controller.signal);
        this.closeViewfinder();
        if (this.focusToken !== token) return;
        const result = await this.backend.track({ sessionId: this.photoSessionId, image, box: this.focusBox, signal: controller.signal });
        if (result?.polygon) this.applyOutline(result.polygon, token);
      } catch {
        // Keep the previous outline; the next refresh may succeed.
      } finally {
        if (this.trackController === controller) this.trackController = null;
        this.closeViewfinder();
        // The outline canvas is recreated when the viewfinder closes, so draw it again.
        if (this.focusToken === token) {
          setTimeout(() => this.drawFocus(token), 80);
          this.scheduleTrack(token, count + 1);
        }
      }
    },
    async captureSurroundings() {
      if (this.unloaded || this.pageHidden || !this.data.canControl || !this.photoSessionId)
        return { captured: false, reason: 'camera unavailable' };
      if (this.photoController || this.data.photoBusy) return { captured: false, reason: 'camera busy' };
      this.lastPhotoOk = false;
      // The tool call must answer within a few seconds, so stop waiting after 7 s.
      await Promise.race([this.takePhoto(), new Promise((resolve) => setTimeout(resolve, 7000))]);
      return this.lastPhotoOk ? { captured: true } : { captured: false, reason: 'photo failed or timed out' };
    },
    drawFocus(token) {
      if (this.unloaded || this.focusToken !== token || !this.focusPolygon) return;
      const ctx = wx.createCanvasContext('focus');
      if (!ctx) return;
      const { focusW: W, focusH: H } = this.data;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = '#40ff5e'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.beginPath();
      this.focusPolygon.forEach(([x, y], i) => (i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)));
      ctx.closePath(); ctx.stroke(); ctx.flush();
    },
    clearFocus() {
      clearTimeout(this.focusTimer);
      clearTimeout(this.trackTimer);
      this.focusTimer = this.trackTimer = null;
      this.trackController?.abort();
      this.petTarget = { x: 0, y: 0 };
      this.focusToken = (this.focusToken || 0) + 1;
      this.focusPolygon = null;
      if (!this.unloaded && this.data.focusStyle) this.setData({ focusStyle: '', focusLabel: '', focusPoly: false });
    },
    drawPet() {
      if (this.unloaded || this.pageHidden) return;
      const ctx = wx.createCanvasContext('pet');
      if (!ctx) return;
      const t = (Date.now() - this.petStart) / 1000;
      const phase = this.visitor ? 'encounter' : this.data.phase === 'failed' ? 'error' : this.data.micMuted ? 'muted' : this.data.phase;
      const width = this.data.petWidth, height = this.data.petHeight;
      const dt=Math.min(1,(Date.now()-(this.petLast || Date.now()))/1000); this.petLast=Date.now();
      const off = this.petOff || (this.petOff = { x: 0, y: 0 }), goal = this.petTarget || { x: 0, y: 0 };
      const k = 1 - Math.exp(-dt * 4);
      off.x += (goal.x - off.x) * k; off.y += (goal.y - off.y) * k;
      if (Math.abs(off.x - (this.petShown?.x ?? 0)) > 1 || Math.abs(off.y - (this.petShown?.y ?? 0)) > 1) {
        this.petShown = { x: off.x, y: off.y };
        this.setData({ petPos: `left:${Math.round(16 + off.x)}px;top:${Math.round(59 + off.y)}px;` });
      }
      this.pose=blend(this.pose,motion(phase,t,this.petSpeech || 0,this.petProfile?.behavior?.energy ?? .5),1-Math.exp(-dt*12));
      try {
        if(configuration.renderer === 'ascii') throw Error('ASCII selected');
        drawLowPoly(ctx,this.petProfile,{width,height,time:t,state:phase,pose:this.pose,level:this.petSpeech || 0,green:true,x:this.visitor?width*.28:width*.5,scale:this.visitor?height/4.5:height/3.6});
        if(this.visitor) drawLowPoly(ctx,this.visitor,{width,height,time:t,state:'encounter',green:true,x:width*.73,scale:height/4.5,clear:false});
      } catch {
        this.petMood = blend(this.petMood,moodFor(phase),.15);
        const rows = renderFrame(t,this.petMood,this.petSpeech || 0);
        ctx.clearRect(0,0,width,height); ctx.font=FONT;ctx.textBaseline='top';ctx.fillStyle='#40ff5e';
        for(let r=0;r<ROWS;r++)ctx.fillText(rows[r],0,r*CELL_H);
      }
      ctx.flush();
    },
    onShow() {
      this.readWindowInfo();
      this.pageHidden = false;
      this.resumePhoto?.();
    },
    onHide() {
      // The native viewfinder or permission dialog can temporarily cover this page.
      this.pageHidden = true;
      if (this.data.inkCamera && (this.data.cameraOpen || this.photoController)) this.cancelPhoto();
    },
    onUnload() {
      this.unloaded = true;
      this.familiar?.stop();
      clearTimeout(this.focusTimer);
      clearTimeout(this.trackTimer);
      this.trackController?.abort();
      if (this.petTimer != null) clearInterval(this.petTimer);
      this.petTimer = null;
      void this.releaseForExit();
    },
    releaseForExit() {
      if (this.readerClock != null) clearInterval(this.readerClock);
      this.readerClock = null;
      this.reader = null;
      this.clearLevelTimer();
      if (this.pressTimer != null) clearTimeout(this.pressTimer);
      this.pressTimer = null;
      this.detachVoice();
      return this.stopVoice();
    },
    stopVoice() {
      if (!this.voice) return Promise.resolve();
      if (this.stoppingVoice !== this.voice) {
        this.stoppingVoice = this.voice;
        this.voiceCleanup = (async () => {
          try { await this.voice.stop(); } catch { /* The host must still be able to close. */ }
        })();
      }
      return this.voiceCleanup;
    },
    detachVoice() {
      if (this.voice && this.update) this.voice.removeEventListener('statechange', this.update);
    },
    clearLevelTimer(keepPhoto = false) {
      if (!keepPhoto) this.cancelPhoto();
      this.photoSessionId = null;
      if (this.levelTimer != null) clearInterval(this.levelTimer);
      this.levelTimer = null;
      this.captionController?.abort();
      this.captionController = null;
      if (this.captionTimer != null) clearInterval(this.captionTimer);
      if (this.captionRetry != null) clearTimeout(this.captionRetry);
      this.captionTimer = this.captionRetry = null;
    },
    photoNotice(message) {
      this.photoNoticeUntil = Date.now() + 4500;
      this.setData({ photoStatus: message });
    },
    cancelPhoto() {
      this.closeViewfinder();
      this.preCallImage = null;
      this.photoController?.abort();
      this.resumePhoto?.();
      this.resumePhoto = null;
      this.photoController = null;
      if (this.photoTimer != null) clearTimeout(this.photoTimer);
      this.photoTimer = null;
      if (!this.unloaded && this.data.photoBusy) this.setData({ photoBusy: false, photoStatus: '' });
    },
    async takePhoto(beforeCall = false) {
      if (this.unloaded || this.pageHidden || this.data.closing || this.photoController) return;
      if (beforeCall ? (!this.data.photoFirstTrial || this.data.active) : (!this.data.canControl || !this.photoSessionId)) return;
      let sessionId = this.photoSessionId;
      const useInk = this.data.inkCamera && !beforeCall;
      const controller = new AbortController();
      this.photoController = controller;
      const signal = controller.signal;
      this.lastPhotoOk = false;
      this.press('photo');
      this.photoNoticeUntil = 0;
      this.clearFocus();
      this.setData({ photoBusy: true, cameraOpen: useInk, photoStatus: 'Taking photo…' });
      this.photoTimer = setTimeout(() => {
        if (this.photoController !== controller) return;
        this.cancelPhoto();
        if (beforeCall && this.voice?.getState().lifecycle === 'starting') void this.stopVoice();
        this.photoNotice('Photo timed out. Try again.');
      }, 45000);
      let sending = false;
      try {
        if (useInk) {
          if (!await waitForCamera(signal) || signal.aborted) return;
          if (this.unloaded || this.pageHidden || !this.data.canControl || this.photoSessionId !== sessionId) {
            this.photoNotice('Photo cancelled.');
            return;
          }
        }
        let image = useInk ? await captureInkPhoto(wx, signal) : await capturePhoto(signal);
        if (signal.aborted) return;
        if (useInk) {
          if (this.pageHidden || !this.data.canControl || this.photoSessionId !== sessionId) {
            this.photoNotice('Photo cancelled.');
            return;
          }
          this.closeViewfinder();
        }
        if (beforeCall) {
          // capturePhoto has released its video track. Only now may the voice session acquire audio.
          this.preCallImage = image;
          image = null;
          if (this.pageHidden) {
            await new Promise((resolve) => { this.resumePhoto = resolve; });
            if (signal.aborted) return;
            this.resumePhoto = null;
          }
          await this.startVoice(controller);
          if (signal.aborted) return;
          sessionId = this.photoSessionId;
          if (!sessionId) {
            this.photoNotice('Could not start a photo-enabled call.');
            return;
          }
          image = this.preCallImage;
          this.preCallImage = null;
        }
        sending = true;
        this.setData({ photoStatus: 'Sending photo…' });
        await this.backend.sendPhoto({
          sessionId, image, signal,
          ...(useInk ? { capturePhase: 'ink-camera' } : this.data.photoFirstTrial ? { capturePhase: beforeCall ? 'before-call' : 'during-call' } : {}),
        });
        if (!signal.aborted) {
          this.lastPhotoOk = true;
          this.photoNotice('Photo received. Ask your question.');
        }
      } catch (error) {
        if (signal.aborted) return;
        let message = sending ? 'Could not send photo. Try again.' : 'Could not take photo. Try again.';
        if (useInk && error?.code === 'PHOTO_DARK') message = 'Photo is too dark. Try again.';
        else if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError')
          message = 'Allow camera access and try again.';
        else if (!sending && error?.name === 'AbortError')
          message = 'Photo cancelled.';
        else if (!sending && ['Photo too large. Try again.', 'Unsupported photo format.', 'Camera unavailable on this device.', 'Rokid camera unavailable.'].includes(error?.message))
          message = error.message;
        this.photoNotice(message);
      } finally {
        if (this.photoController === controller) {
          if (useInk) this.closeViewfinder();
          this.preCallImage = null;
          clearTimeout(this.photoTimer);
          this.photoTimer = null;
          this.photoController = null;
          // Ignore the gesture that dismissed the system viewfinder.
          this.nextControlAt = Date.now() + 450;
          this.setData({ photoBusy: false });
        }
      }
    },
    showCaptions(messages, source) {
      if (!this.reader || !messages.length) return;
      this.reader.ingest(messages, source);
      if (this.data.captionStatus !== source && (source === 'live' || !this.relayLive))
        this.setData({ captionStatus: source });
      if (!this.pageHidden && !this.data.cameraOpen) this.renderCaptions(Date.now());
    },
    renderCaptions(now) {
      const width = typeof window !== 'undefined' && window.innerWidth || this.windowInfo?.windowWidth || 448;
      const height = typeof window !== 'undefined' && window.innerHeight || this.windowInfo?.windowHeight || 170;
      if (this.captionWidth !== width || this.captionHeight !== height) {
        this.captionWidth = width;
        this.captionHeight = height;
        // The header, controls, padding and gaps take 62px. Each caption row takes 25px.
        this.reader.setLayout({
          columns: Math.max(8, Math.floor((width - 32) / 13)),
          lines: Math.max(1, Math.floor((height - 62) / 25)),
        });
      }
      const { speaker, lines, page, total, following } = this.reader.tick(now);
      const patch = changedFields(this.data, {
        captionSpeaker: speaker,
        captionPage: page,
        captionTotal: total,
        captionFollowing: following,
      });
      const displayed = this.data.captionLines;
      if (lines.length !== displayed.length || lines.some((line, index) => line !== displayed[index]))
        patch.captionLines = lines;
      if (Object.keys(patch).length) this.setData(patch);
    },
    async checkCaptionHistory(voice, signal) {
      if (signal.aborted || this.relayLive || this.captionRequest === voice) return;
      this.captionRequest = voice;
      try {
        const messages = await voice.getTranscripts({ signal });
        if (!signal.aborted) this.showCaptions(messages, 'history');
      } catch {
        if (!signal.aborted && !this.relayLive && !this.data.captionPage &&
            this.data.captionStatus !== 'Captions unavailable') {
          this.setData({ captionStatus: 'Captions unavailable' });
        }
      } finally {
        if (this.captionRequest === voice) this.captionRequest = null;
      }
    },
    async pollCaptions(sessionId, after, signal) {
      if (signal.aborted) return;
      let delay = 0;
      try {
        const frame = await this.backend.getCaptions({ sessionId, after, signal });
        if (signal.aborted) return;
        if (frame.revision > after && frame.messages.length) {
          this.liveRevision = frame.revision;
          this.showCaptions(frame.messages, 'live');
        }
        after = frame.revision;
        this.relayLive = this.liveRevision > 0 && frame.status === 'connected';
        if (frame.status === 'disconnected' || frame.status === 'failed') delay = 1000;
      } catch {
        if (signal.aborted) return;
        this.relayLive = false;
        delay = 1000;
      }
      // Keep just one request open. A new word returns immediately; silence returns a heartbeat.
      this.captionRetry = setTimeout(() => void this.pollCaptions(sessionId, after, signal), delay);
    },
    renderCall(state, speaking = false) {
      const elapsed = this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0;
      const minutes = String(Math.floor(elapsed / 60)).padStart(2, '0');
      const seconds = String(elapsed % 60).padStart(2, '0');
      const patch = changedFields(this.data, {
        ...presentCall(state, speaking, {}, configuration.provider),
        micMuted: state.microphoneMuted,
        micSuppressed: state.microphoneSuppressed,
        speakerMuted: state.speakerMuted,
        clock: `${minutes}:${seconds}`,
      });
      if (patch.canControl === false || (state.microphoneSuppressed && this.data.voiceFocus === 'microphone'))
        patch.voiceFocus = 'end';
      if (Object.keys(patch).length) this.setData(patch);
    },
    async connect() {
      const now = Date.now();
      if (this.unloaded || this.pageHidden || this.data.closing || this.data.active || this.data.busy || this.photoController || now < this.nextStartAt || now < this.nextControlAt) return;
      // Some hosts deliver both a temple key and a tap for one press.
      this.nextStartAt = now + 350;
      if (this.data.photoFirstTrial) return this.takePhoto(true);
      return this.startVoice();
    },
    async startVoice(preCallController) {
      this.press('start');
      this.clearLevelTimer(Boolean(preCallController));
      this.detachVoice();
      this.liveRevision = 0;
      this.reader = createCaptionReader();
      this.captionWidth = this.captionHeight = 0;
      this.photoNoticeUntil = 0;
      this.relayLive = false;
      this.setData({
        captionSpeaker: '', captionLines: [], captionPage: 0, readingCaptions: false, controlFocus: 'photo', voiceFocus: 'end',
        captionTotal: 0, captionFollowing: true, reviewAfterCall: false, captionStatus: '', photoReady: false,
        photoStatus: preCallController ? 'Starting voice…' : '',
      });
      this.startedAt = 0;
      this.speakingUntil = 0;
      const backend = this.backend;
      let captionSessionId;
      const voice = createAgoraVoiceSession({
        backend: {
          ...backend,
          async createSession(options) {
            const reservation = await backend.createSession({ ...options, captionMode: 'relay' });
            if (reservation.captionMode === 'relay') captionSessionId = reservation.id;
            return reservation;
          },
        },
        timeout: 45000,
        microphoneMode: configuration.microphoneMode ?? 'full-duplex',
        ...(configuration.localTools
          ? {
              tools: createCallTools(
                (color) => {
                  if (!this.unloaded && this.voice === voice) this.setData({ orbColor: color });
                },
                (label, box) => {
                  if (!this.unloaded && this.voice === voice) this.focusObject(label, box);
                },
                () => this.captureSurroundings(),
              ),
            }
          : {}),
      });
      this.voice = voice;
      this.update = () => {
        if (this.unloaded || this.voice !== voice) return;
        const state = voice.getState();
        if (state.lifecycle !== 'running') {
          this.clearLevelTimer(state.lifecycle === 'starting' && preCallController != null && this.photoController === preCallController);
          this.speakingUntil = 0;
        }
        this.renderCall(state, Date.now() < this.speakingUntil);
      };
      voice.addEventListener('statechange', this.update);
      try {
        await voice.start();
        if (this.unloaded || this.voice !== voice || voice.getState().lifecycle !== 'running') return;
        this.startedAt = Date.now();
        this.levelTimer = setInterval(() => this.refreshAudio(voice), 160);
        this.captionController = new AbortController();
        const signal = this.captionController.signal;
        if (captionSessionId) {
          this.photoSessionId = captionSessionId;
          this.setData({ photoReady: true });
          void this.pollCaptions(captionSessionId, 0, signal);
        }
        this.captionTimer = setInterval(() => void this.checkCaptionHistory(voice, signal), 3000);
        this.refreshAudio(voice);
      } catch {
        if (this.voice === voice) this.update();
      }
    },
    refreshAudio(voice) {
      if (this.unloaded || this.voice !== voice) return;
      const state = voice.getState();
      const audible = state.audio === 'running' && state.media === 'connected';
      const levels = audible ? voice.getAudioLevels() : { local: -60, remote: -60 };
      this.petSpeech = audible && !state.speakerMuted ? Math.max(0,Math.min(1,(levels.remote+55)/40)) : 0;
      if (audible && !state.speakerMuted && levels.remote > -46)
        this.speakingUntil = Date.now() + 450;
      if (!audible || state.speakerMuted) this.speakingUntil = 0;
      const speaking = Date.now() < this.speakingUntil;
      this.renderCall(state, speaking);
    },

    press(control) {
      if (this.pressTimer != null) clearTimeout(this.pressTimer);
      this.setData({ pressed: control });
      this.pressTimer = setTimeout(() => {
        this.pressTimer = null;
        if (!this.unloaded) this.setData({ pressed: '' });
      }, 220);
    },
    // The primary button also serves clients that bind the SDK’s original action.
    activateOrb() {
      if (this.data.canControl && this.data.photoReady) {
        this.activatePhotoControl();
        return;
      }
      const action = this.data.orbAction;
      if (!action || this.unloaded || this.data.closing) return;
      if (action === 'start') void this.connect();
      else if (action === 'resume') void this.resumeAudio();
      else if (action === 'soundOn') this.toggleSpeaker();
      else this.toggleMicrophone();
      this.press('orb');
    },
    toggleMicrophone() {
      if (!this.data.canControl || this.data.micSuppressed) return;
      this.press('microphone');
      this.voice?.setMicrophoneMuted(!this.data.micMuted);
    },
    toggleSpeaker() {
      if (!this.data.canControl) return;
      this.press('speaker');
      this.voice?.setSpeakerMuted(!this.data.speakerMuted);
    },
    async resumeAudio() {
      const voice = this.voice;
      if (!this.data.canResume || !voice) return;
      this.press('resume');
      try {
        await voice.resumeAudio();
      } catch {
        if (!this.unloaded && this.voice === voice && this.data.canResume)
          this.setData({ hint: copy.resumeHint });
      }
    },
    stop() {
      if (this.data.captionPage || this.data.readingCaptions) {
        this.setData({ reviewAfterCall: this.data.captionPage > 0, readingCaptions: false, controlFocus: 'start' });
      }
      this.press('end');
      this.clearLevelTimer();
      void this.stopVoice();
    },
  };
</script>
<page>
  <view ink:if="{{closing}}" class="screen closing-screen"><text class="prompt">Closing…</text></view>
  <view ink:else class="screen tone-{{orbColor}}" bindtap="activateSelection">
    <canvas id="pet" class="pet {{(readingCaptions || cameraOpen) ? 'pet-hidden' : ''}}" width="{{petWidth}}" height="{{petHeight}}" style="width: {{petWidth}}px; height: {{petHeight}}px; {{petPos}}"></canvas>
    <canvas ink:if="{{focusPoly && !cameraOpen}}" id="focus" class="focus-canvas" width="{{focusW}}" height="{{focusH}}" style="width: {{focusW}}px; height: {{focusH}}px;"></canvas>
    <view ink:if="{{focusStyle && !focusPoly && !cameraOpen}}" class="focus-box" style="{{focusStyle}}"></view>
    <text ink:if="{{focusStyle && !cameraOpen}}" class="focus-label" style="{{labelStyle}}">{{focusLabel}}</text>
    <view ink:if="{{!active && !reviewAfterCall}}" class="home-heading">
      <view class="home-title">
        <text class="name">Object guide</text>
        <text class="state">{{objectHint}}</text>
      </view>
      <text class="version">FAMILIAR</text>
    </view>
    <view ink:else class="header">
      <text ink:if="{{!cameraOpen && active && photoStatus}}" class="state">{{photoStatus}}</text>
      <text ink:else class="speaker">{{!cameraOpen && captionPage && (canControl || reviewAfterCall) ? (captionSpeaker === 'user' ? 'You' : copy.name) : copy.name}}</text>
      <text ink:if="{{!cameraOpen && !readingCaptions && !photoStatus && ((canControl && photoReady) || reviewAfterCall)}}" class="hint">Swipe to select</text>
      <view class="agent-state">
        <text class="state">{{title}}</text>
      </view>
    </view>

    <view class="body {{readingCaptions ? 'caption-body' : ''}}">
      <view ink:if="{{cameraOpen}}" class="camera-preview"></view>
      <view ink:elif="{{readingCaptions && captionPage}}" class="reader">
        <text ink:for="{{captionLines}}" class="caption-line">{{item}}</text>
      </view>
      <view ink:elif="{{pairCode && !active}}" class="pairing"><text class="pair-code">Pair · {{pairCode}}</text><text class="state">Enter this code on your phone</text></view>
      <view ink:elif="{{!active && phase !== 'failed' && !photoStatus}}" class="pairing"><text class="prompt">Your little companion.</text><text class="state">{{syncStatus}}</text></view>
      <text ink:elif="{{readingCaptions}}" class="prompt">Waiting for captions…</text>
      <text ink:elif="{{!active && photoStatus}}" class="prompt">{{photoStatus}}</text>
      <text ink:elif="{{canControl && captionStatus === 'Captions unavailable'}}" class="prompt">{{copy.transcriptFailed}}</text>
      <text ink:else class="prompt">{{photoFirstTrial && !active && phase !== 'failed' ? 'Take one photo before starting voice.' : hint}}</text>
    </view>

    <view ink:if="{{cameraOpen}}" class="controls call-footer">
      <text>Taking photo…</text>
      <text class="hint">Double-tap to exit</text>
    </view>
    <view ink:elif="{{readingCaptions}}" class="controls call-footer">
      <view class="action" catchtap="activateSelection">
        <text class="cursor">&gt;</text>
        <text class="action-label">{{active ? 'Back to live' : 'Back'}}</text>
      </view>
      <view class="page-info">
        <text class="hint">Swipe to read</text>
        <text ink:if="{{captionPage}}" class="page-number">{{captionPage}} / {{captionTotal}}</text>
      </view>
      <text class="hint">Double-tap to exit</text>
    </view>
    <view ink:elif="{{(canControl && photoReady) || (reviewAfterCall && !active)}}" class="controls call-footer">
      <view class="action-strip">
        <view ink:if="{{active}}" class="action" catchtap="selectPhoto">
          <text class="cursor">{{controlFocus === 'photo' ? '>' : ''}}</text>
          <text class="action-label">{{canResume || speakerMuted ? 'Resume sound' : 'Take photo'}}</text>
        </view>
        <view ink:else class="action" catchtap="selectStart">
          <text class="cursor">{{controlFocus === 'start' ? '>' : ''}}</text>
          <text class="action-label">{{copy.restart}}</text>
        </view>
        <view class="action" catchtap="selectCaptions">
          <text class="cursor">{{controlFocus === 'captions' ? '>' : ''}}</text>
          <text class="action-label">Captions</text>
        </view>
        <view ink:if="{{active}}" class="action" catchtap="selectEnd">
          <text class="cursor">{{controlFocus === 'end' ? '>' : ''}}</text>
          <text class="action-label">{{copy.end}}</text>
        </view>
      </view>
      <text class="hint">Double-tap to exit</text>
    </view>
    <view ink:elif="{{active}}" class="controls">
      <view ink:if="{{canControl}}" class="action" catchtap="selectVoiceMic">
        <text class="cursor">{{voiceFocus === 'microphone' ? '>' : ''}}</text>
        <text class="action-label">{{micSuppressed ? copy.suppressed : micMuted ? copy.unmute : copy.mute}}</text>
      </view>
      <view class="action" catchtap="selectVoiceEnd">
        <text class="cursor">{{voiceFocus === 'end' ? '>' : ''}}</text>
        <text class="action-label">{{phase === 'connecting' ? copy.cancel : copy.end}}</text>
      </view>
      <view ink:if="{{canControl}}" class="action" catchtap="selectVoiceSound">
        <text class="cursor">{{voiceFocus === 'sound' ? '>' : ''}}</text>
        <text class="action-label">{{canResume ? copy.resume : speakerMuted ? copy.soundOn : copy.sound}}</text>
      </view>
      <text class="hint exit-hint">Double-tap to exit</text>
    </view>
    <view ink:else class="controls call-footer">
      <view class="action" catchtap="activateOrb">
        <text class="cursor">&gt;</text>
        <text class="action-label">{{photoFirstTrial ? trialStartLabel : phase === 'failed' ? copy.retry : phase === 'stopped' ? copy.restart : copy.start}}</text>
      </view>
      <view class="action" catchtap="previewRain"><text class="action-label">Rain demo</text></view>
      <text class="hint">Double-tap to exit</text>
    </view>
  </view>
</page>
<style>
  :root {
    --color-background: #000000;
    --color-text-primary: rgba(64, 255, 94, 0.72);
    --color-text-secondary: rgba(64, 255, 94, 0.48);
    --color-text-tertiary: rgba(64, 255, 94, 0.24);
  }
  .screen {
    width: 100%;
    height: 100vh;
    box-sizing: border-box;
    padding: 10px 16px;
    gap: 3px;
    flex-direction: column;
    background-color: var(--color-background);
    color: var(--color-text-primary);
    --tower-tint: var(--color-text-primary);
  }
  .tone-blue { --tower-tint: rgba(64, 255, 94, 0.48); }
  .tone-green { --tower-tint: rgba(64, 255, 94, 0.72); }
  .tone-purple { --tower-tint: rgba(64, 255, 94, 0.9); }
  .tone-orange { --tower-tint: rgba(64, 255, 94, 0.6); }
  .home-heading, .header, .agent-state, .controls, .page-info, .action-strip {
    flex-direction: row;
    align-items: center;
  }
  .home-heading, .header, .controls { width: 100%; flex-shrink: 0; }
  .home-heading { gap: 10px; height: 48px; border-bottom-width: 1px; border-bottom-style: solid; border-bottom-color: rgba(64,255,94,0.24); }
  .home-title { flex: 1; }
  .home-tower, .status-tower { flex-shrink: 0; --image-svg-tint: var(--tower-tint); }
  .home-tower { width: 38px; height: 52px; }
  .status-tower { width: 16px; height: 22px; }
  .name { font-size: 24px; line-height: 28px; font-weight: 600; }
  .version, .hint, .state { font-size: 14px; color: var(--color-text-secondary); }
  .version { align-self: flex-start; padding-top: 4px; font-size: 12px; color: rgba(64,255,94,0.72); }
  .header { height: 48px; justify-content: space-between; }
  .speaker { font-size: 16px; font-weight: 600; }
  .agent-state { gap: 5px; }
  .body { width: 100%; flex: 1; min-height: 0; justify-content: flex-end; }
  .pet { position: absolute; left: 16px; top: 59px; }
  .focus-box { position: absolute; box-sizing: border-box; border-width: 2px; border-style: solid; border-color: #40ff5e; border-radius: 8px; }
  .focus-canvas { position: absolute; left: 0; top: 0; }
  .focus-label { position: absolute; font-size: 14px; line-height: 18px; color: #40ff5e; }
  .pet-hidden { display: none; }
  .body { justify-content: flex-end; padding-bottom: 10px; }
  .caption-body { justify-content: flex-start; }
  .pairing { width: 100%; gap: 2px; }
  .pair-code { font-size: 22px; line-height: 26px; color: #40ff5e; }
  .reader { width: 100%; }
  .caption-line { width: 100%; font-size: 19px; line-height: 25px; }
  .prompt { width: 100%; font-size: 17px; line-height: 22px; }
  .camera-preview { width: 100%; height: 100%; }
  .controls { min-height: 26px; gap: 8px; }
  .action-strip { gap: 8px; }
  .call-footer, .page-info { justify-content: space-between; }
  .page-info { gap: 10px; }
  .page-number { font-size: 15px; }
  .exit-hint { flex: 1; text-align: right; }
  .closing-screen { justify-content: center; }
  .action {
    position: relative; min-height: 26px; padding: 0 15px; border-radius: 4px;
    flex-direction: row; align-items: center; justify-content: center;
    border-width: 1px; border-style: solid; border-color: var(--color-text-secondary);
    background-color: transparent;
  }
  .action-label, .cursor { color: var(--color-text-primary); font-size: 14px; line-height: 18px; text-align: center; }
  .cursor { position: absolute; left: 3px; top: 3px; width: 10px; font-weight: 700; }
</style>
