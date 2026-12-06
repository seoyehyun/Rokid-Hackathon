import { createBehavior, createBehaviorTool } from '../shared/behavior.js';
import AgoraRTC from 'agora-rtc-sdk-ng';
import AgoraRTM from 'agora-rtm';
import { AgoraVoiceAI, ChatMessageType, ChatMessagePriority } from 'agora-agent-client-toolkit';
import { createHttpVoiceBackend } from '../src/http-backend.js';
import { localTools, connectLocalTools } from '../src/local-tools.js';
import { createRainWatch } from '../shared/rain-watch.js';
import { createWeatherTool } from '../shared/weather-voice.js';
import { defaultPet } from '../shared/pet.js';
import { drawPet } from '../shared/renderer.js';
import { sceneFrame, idleFrame } from '../shared/scenes.js';
const $ = (id) => document.getElementById(id),
  ctx = $('pet').getContext('2d');
AgoraRTC.setLogLevel(2);
let owner = localStorage.getItem('familiar-voice-owner'),
  call,
  scene,
  last = 0;
const behavior = createBehavior();
function currentFrame() {
  const f = scene ? sceneFrame(scene.kind, (Date.now() - scene.start) / 1000) : null;
  return f && !f.done ? f : idleFrame(Date.now() / 1000);
}
async function api(path, body, signal) {
  const r = await fetch('/api/' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(owner ? { Authorization: 'Bearer ' + owner } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || 'Request failed');
  return d;
}
const geo = {
  getCurrentPosition(ok, fail, options) {
    if ($('venue').checked)
      ok({
        coords: { latitude: 37.51234, longitude: 127.059996, accuracy: 5 },
        timestamp: Date.now(),
      });
    else navigator.geolocation.getCurrentPosition(ok, fail, options);
  },
};
function showWeather(w) {
  $('weather').textContent = Math.round(w.temperature) + '° · ' + w.probability + '% rain';
  $('caption').textContent = w.message;
  if (!behavior.active) scene = { kind: w.rainSoon ? 'rain' : 'sunny', start: Date.now() };
  $('evidence').textContent =
    'Live weather received · Open-Meteo · ' + new Date(w.observedAt).toLocaleTimeString();
}
function draw(t) {
  requestAnimationFrame(draw);
  if (t - last < 100) return;
  last = t;
  const f = scene ? sceneFrame(scene.kind, (Date.now() - scene.start) / 1000) : null;
  const frame = behavior.frame() || (f && !f.done ? f : idleFrame(t / 1000));
  ctx.clearRect(0, 0, 640, 340);
  if (frame.visible === false) return;
  const pet = frame.accessory
    ? {
        ...defaultPet,
        appearance: {
          ...defaultPet.appearance,
          studio: { ...defaultPet.appearance.studio, acc: frame.accessory },
        },
      }
    : defaultPet;
  const level = call?.rtc?.remoteUsers?.[0]?.audioTrack?.getVolumeLevel() || 0;
  if (call && level > 0.01) {
    call.lastAudio = Date.now();
    $('audio-proof').textContent = 'Agora audio received · ' + new Date().toLocaleTimeString();
  }
  drawPet(ctx, pet, {
    width: 640,
    height: 340,
    time: t / 1000,
    green: true,
    outline: false,
    ...frame,
    state:
      level > 0.015 ? 'speaking' : call?.thinking && !behavior.active ? 'listening' : frame.state,
    level,
  });
  $('date').textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  $('clock').textContent = new Date().toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
requestAnimationFrame(draw);
async function stop() {
  const c = call;
  call = null;
  if (!c) return;
  c.abort.abort();
  c.rainWatch?.stop();
  clearTimeout(c.history);
  clearTimeout(c.rainTimer);
  clearTimeout(c.rainEnd);
  clearTimeout(c.renew);
  c.ai?.destroy();
  c.mic?.close();
  await Promise.allSettled([
    c.rtc?.leave(),
    c.rtm?.logout(),
    c.id ? c.backend.stopSession({ sessionId: c.id }) : null,
  ]);
  $('connect').disabled = false;
  $('textconnect').disabled = false;
  $('stop').disabled = true;
  $('send').disabled = true;
  $('rain').disabled = true;
  $('activity').disabled = true;
  $('status').textContent = 'Ready';
}
async function start(textOnly = false) {
  if (call) return;
  $('connect').disabled = true;
  $('textconnect').disabled = true;
  $('stop').disabled = false;
  $('caption').textContent = 'Connecting to Nyangkku…';
  $('status').textContent = 'Connecting…';
  const c = { abort: new AbortController() };
  call = c;
  try {
    if (!owner) {
      owner = (await api('users', {})).token;
      localStorage.setItem('familiar-voice-owner', owner);
    }
    c.backend = createHttpVoiceBackend({
      baseURL: location.origin,
      allowPrivateHttp: true,
      authorization: async () => 'Bearer ' + owner,
    });
    const tool = createWeatherTool({ geo, api, onWeather: showWeather });
    const registry = localTools([
      tool,
      createBehaviorTool({
        controller: behavior,
        currentFrame,
        onAction: (result) => {
          clearTimeout(c.rainTimer);
          clearTimeout(c.rainEnd);
          c.rainPlaying = false;
          scene = null;
          $('evidence').textContent =
            'AI action · ' + result.action + ' · ' + new Date().toLocaleTimeString();
        },
      }),
    ]);
    const r = await c.backend.createSession({
      tools: registry.definitions,
      signal: c.abort.signal,
    });
    c.id = r.id;
    c.bot = r.rtm.agentUserId;
    const token = await r.rtm.token({ signal: c.abort.signal });
    c.rtc = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
    c.rtc.on('user-published', async (user, kind) => {
      await c.rtc.subscribe(user, kind);
      if (kind === 'audio') {
        user.audioTrack.play();
        $('evidence').textContent = 'Agora remote audio subscribed · ' + user.uid;
      }
    });
    await c.rtc.join(r.rtm.appId, r.rtm.channel, token, r.rtm.userId);
    if (call !== c) throw Error('Connection cancelled.');
    if (!textOnly) {
      let permissionTimer;
      try {
        c.mic = await Promise.race([
          AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true }).then((track) => {
            if (call !== c || c.abort.signal.aborted) {
              track.close();
              throw Error('Connection cancelled.');
            }
            return track;
          }),
          new Promise((_, reject) => {
            permissionTimer = setTimeout(
              () =>
                reject(
                  Error(
                    'Microphone permission is still pending. Allow microphone access, or choose Test voice reply.',
                  ),
                ),
              12000,
            );
          }),
        ]);
      } finally {
        clearTimeout(permissionTimer);
      }
      await c.rtc.publish([c.mic]);
    }
    c.rtm = new AgoraRTM.RTM(r.rtm.appId, r.rtm.userId, {
      cloudProxy: true,
      useStringUserId: true,
      logLevel: 'warn',
    });
    await c.rtm.login({ token });
    c.ai = await AgoraVoiceAI.init({ rtcEngine: c.rtc, rtmEngine: c.rtm, enableLog: false });
    c.ai.subscribeMessage(r.rtm.channel);
    c.tools = connectLocalTools({
      registry,
      backend: c.backend,
      sessionId: c.id,
      signal: c.abort.signal,
      endConversation: stop,
      onState: () => {},
    });
    await c.backend.startAgent({ sessionId: c.id, signal: c.abort.signal });
    if (call !== c) return;
    $('status').textContent = textOnly
      ? 'Connected · text input / voice reply'
      : 'Listening · Agora';
    $('stop').disabled = false;
    $('send').disabled = false;
    $('rain').disabled = false;
    $('activity').disabled = false;
    const renew = async (lease) => {
      c.renew = setTimeout(async () => {
        try {
          const next = await c.backend.renewSession({ sessionId: c.id, signal: c.abort.signal });
          if (call === c) await renew(next.lease);
        } catch (e) {
          if (call === c) {
            await stop();
            $('caption').textContent = e.message;
          }
        }
      }, lease.renewAfterMs);
    };
    await renew(r.lease);
    c.rainWatch = createRainWatch({
      geo,
      api,
      storage: localStorage,
      onAlert: (alert) => playRainNotice(alert.message, false),
    });
    c.rainWatch.start();
    const history = async () => {
      if (call !== c) return;
      try {
        const rows = await c.backend.getTranscripts({ sessionId: c.id, signal: c.abort.signal });
        if (call !== c) return;
        const answer = rows.filter((x) => x.role === 'assistant').pop();
        if (answer && !c.rainPlaying) {
          $('caption').textContent = answer.text;
          c.thinking = false;
        }
      } catch {}
      if (call === c) c.history = setTimeout(history, 1200);
    };
    void history();
  } catch (e) {
    await stop();
    $('status').textContent = 'Connection failed';
    $('caption').textContent = e.message;
    $('evidence').textContent = 'No simulated voice response was substituted.';
  }
}
$('connect').onclick = () => start(false);
$('textconnect').onclick = () => start(true);
$('stop').onclick = stop;
$('send').onclick = async () => {
  const c = call;
  if (!c?.ai) return;
  try {
    c.thinking = true;
    $('status').textContent = 'Thinking…';
    await c.ai.sendText(c.bot, {
      messageType: ChatMessageType.TEXT,
      text: $('query').value.trim(),
      priority: ChatMessagePriority.INTERRUPTED,
      responseInterruptable: true,
    });
    $('status').textContent = c.mic ? 'Listening · Agora' : 'Connected · text input / voice reply';
  } catch (e) {
    $('status').textContent = 'Message failed';
    $('caption').textContent = e.message;
  }
};
window.addEventListener('pagehide', () => void stop());

function playRainNotice(notice, simulated) {
  const c = call;
  if (!c?.id) return;
  if (behavior.active && !simulated) return;
  behavior.reset();
  clearTimeout(c.rainTimer);
  clearTimeout(c.rainEnd);
  c.rainPlaying = true;
  scene = { kind: 'rain', start: Date.now() };
  $('weather').textContent = simulated ? 'Rain rehearsal' : 'Rain forecast';
  $('caption').textContent = '';
  $('evidence').textContent = simulated
    ? 'SIMULATED rain forecast · real Agora voice'
    : 'Live rain forecast · Open-Meteo · Agora voice';
  c.rainTimer = setTimeout(async () => {
    if (call !== c) return;
    const text = notice;
    try {
      await c.backend.speak({ sessionId: c.id, text, signal: c.abort.signal });
      if (call === c) $('caption').textContent = text;
    } catch (e) {
      if (call === c) $('caption').textContent = 'Voice notice failed: ' + e.message;
    }
  }, 9400);
  c.rainEnd = setTimeout(() => {
    if (call === c) {
      c.rainPlaying = false;
      $('weather').textContent = '';
      $('caption').textContent = "I'm right here.";
    }
  }, 28000);
}

$('rain').onclick = () =>
  playRainNotice(
    'This is a rain rehearsal. It might rain soon. Take an umbrella, just in case.',
    true,
  );

$('activity').onclick = () => {
  $('query').value = '오늘 같은 날씨에는 뭘 하는 게 좋을까?';
  void $('send').onclick();
};
