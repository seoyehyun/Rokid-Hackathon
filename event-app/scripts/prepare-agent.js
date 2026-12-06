import './build-rtm.js';
import { copyFile, mkdir, readdir } from 'node:fs/promises';

const source = new URL('../src/', import.meta.url);
const target = new URL('../examples/agent/lib/agora-aiui/', import.meta.url);
await mkdir(target, { recursive: true });
// Studio retains app-local modules when rebuilding the glasses package.
for (const name of await readdir(source)) {
  if (name.endsWith('.js')) await copyFile(new URL(name, source), new URL(name, target));
}
await copyFile(new URL('../LICENSE', import.meta.url), new URL('LICENSE', target));

const sharedTarget = new URL('../examples/agent/lib/familiar/', import.meta.url);
await mkdir(sharedTarget, { recursive: true });
for (const name of [
  'pet.js',
  'renderer.js',
  'studio-engine.js',
  'scenes.js',
  'travel.js',
  'live-home.js',
  'rain-watch.js',
  'weather-voice.js',
  'behavior.js',
  'nav3d.js',
  'voice-place.js',
])
  await copyFile(new URL('../shared/' + name, import.meta.url), new URL(name, sharedTarget));
