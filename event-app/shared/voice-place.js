// Pull the place name out of a spoken request ("서울역까지 안내해줘", "take me to Seoul Station").
// Pure text handling: the backend search does the actual lookup.
const EN_LEAD =
  /^(?:please\s+)?(?:(?:take|bring|guide|walk|lead)\s+me\s+to|navigate\s+to|directions?\s+to|go\s+to|walk\s+to|how\s+(?:do\s+i|can\s+i|to)\s+get\s+to|i\s+(?:want|need)\s+to\s+go\s+to)\s+/i;
const KO_TAIL =
  /\s*(?:(?:으로|로|까지|에)\s*)?(?:(?:가는\s*길(?:을)?|길(?:을)?)\s*)?(?:좀\s*)?(?:안내|길안내|가자|가줘|가고\s*싶어|갈래|가는\s*법|찾아|알려|데려다|데려가)\S*(?:\s*줘요?|\s*주세요)?\s*$/;
const KO_PARTICLE = /(?:으로|로|까지|에서|에)$/;

export function extractPlace(text) {
  if (typeof text !== 'string') return '';
  let t = text.replace(/[.!?。！？"'“”‘’]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  t = t.replace(/^(?:좀|저기|그|음|어)\s+/, '').replace(/\s*해\s*(?=줘|주세요)/g, '').replace(EN_LEAD, '');
  for (let i = 0; i < 3; i++) {
    const next = t.replace(KO_TAIL, '').trim();
    if (next === t) break;
    t = next;
  }
  t = t.replace(KO_PARTICLE, '').trim();
  return t.length >= 2 && t.length <= 80 ? t : '';
}
