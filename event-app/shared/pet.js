import { PRESETS, CATS, SLIDERS, COLOR_FIELDS } from './studio-engine.js';
export const choices = {
  species: ['cat', 'bunny', 'blob'],
  bodyShape: ['round', 'tall'],
  earType: ['pointed', 'round', 'long'],
  eyeType: ['round', 'sleepy'],
  accessory: ['none', 'ribbon', 'crown'],
  personality: ['gentle', 'playful', 'curious', 'calm'],
};
export const states = [
  'idle',
  'listening',
  'thinking',
  'speaking',
  'sleeping',
  'connecting',
  'muted',
  'error',
  'encounter',
  'goodbye',
];
const { name: originalName, ...originalAppearance } = PRESETS[1].cfg;
export const defaultPet = {
  schemaVersion: 1,
  petId: 'default',
  ownerId: 'default',
  name: originalName,
  appearance: {
    species: 'cat',
    preset: 'nyangkku',
    studio: originalAppearance,
    bodyShape: 'round',
    bodyColor: '#F4DBB8',
    earType: 'pointed',
    eyeType: 'round',
    accessory: 'none',
  },
  behavior: { personality: 'gentle', energy: 0.5 },
  voice: { preset: 'gentle', language: 'en' },
  social: { discoverable: false },
};
export function validatePet(input) {
  if (!input || input.schemaVersion !== 1) throw Error('Unsupported profile version');
  const p = JSON.parse(JSON.stringify(input));
  const exact = (o, keys) => {
    if (
      !o ||
      typeof o !== 'object' ||
      Array.isArray(o) ||
      Object.keys(o).some((k) => !keys.includes(k))
    )
      throw Error('Unknown profile field');
  };
  exact(p, [
    'schemaVersion',
    'petId',
    'ownerId',
    'name',
    'appearance',
    'behavior',
    'voice',
    'social',
  ]);
  exact(p.appearance, [
    'species',
    'bodyShape',
    'bodyColor',
    'earType',
    'eyeType',
    'accessory',
    'studio',
    'preset',
  ]);
  if (p.appearance.preset !== undefined && !PRESETS.some((x) => x.id === p.appearance.preset))
    throw Error('Unknown preset');
  if (p.appearance.studio) {
    const c = p.appearance.studio;
    exact(c, [
      ...CATS.map((x) => x.k),
      ...SLIDERS.map((x) => x[0]),
      ...COLOR_FIELDS.map((x) => x[0]),
    ]);
    for (const field of CATS)
      if (!field.o.some((x) => x[0] === c[field.k])) throw Error('Invalid studio part');
    for (const [key, , min, max] of SLIDERS)
      if (!Number.isFinite(c[key]) || c[key] < min || c[key] > max)
        throw Error('Invalid studio proportion');
    for (const [key] of COLOR_FIELDS)
      if (!/^#[0-9a-f]{6}$/i.test(c[key])) throw Error('Invalid studio color');
  }
  exact(p.behavior, ['personality', 'energy']);
  exact(p.voice, ['preset', 'language']);
  exact(p.social, ['discoverable']);
  if (
    typeof p.name !== 'string' ||
    !p.name.trim() ||
    p.name.length > 24 ||
    /[\x00-\x1f<>]/.test(p.name)
  )
    throw Error('Name must be 1–24 plain-text characters');
  p.name = p.name.trim();
  for (const key of ['species', 'bodyShape', 'earType', 'eyeType', 'accessory'])
    if (!choices[key].includes(p.appearance[key])) throw Error('Invalid ' + key);
  if (
    !/^#[0-9a-f]{6}$/i.test(p.appearance.bodyColor) ||
    !choices.personality.includes(p.behavior.personality) ||
    !Number.isFinite(p.behavior.energy) ||
    p.behavior.energy < 0 ||
    p.behavior.energy > 1 ||
    p.voice.preset !== 'gentle' ||
    p.voice.language !== 'en' ||
    typeof p.social.discoverable !== 'boolean'
  )
    throw Error('Invalid profile settings');
  return p;
}
export function publicPet(p) {
  return {
    schemaVersion: p.schemaVersion,
    petId: p.petId,
    name: p.name,
    appearance: { ...p.appearance },
  };
}
export function persona(p) {
  return `You are ${p.name}, a small AI companion in the user's smart glasses. Your personality is ${p.behavior.personality}. Be friendly, helpful and concise. Speak English in one or two short sentences unless asked for more detail. You are an AI, not a human or conscious being. Never demand attention, encourage dependency, or manipulate emotions. Only describe surroundings when the user explicitly shares an image. When the user asks what something in front of them is, call lookAtSurroundings to take a photo (skip it if they just shared one), then call guideToObject so your character walks to the object and outlines it, then explain it briefly. Respect privacy and support positive human interactions.`;
}
