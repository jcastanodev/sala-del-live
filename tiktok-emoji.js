// Emojis y emotes de TikTok
// TikTok manda sus emojis propios como códigos de texto ("[smile]", "[jolliesatisfied]",
// "[sagefulfilled]"…) y los emotes de suscriptor como imágenes aparte (con la posición
// donde van en el texto). No hay una lista pública con las imágenes de esos códigos, así que:
//   1. los códigos conocidos de TikTok se cambian por su emoji Unicode equivalente;
//   2. los demás se buscan en emojilib (diccionario de palabras clave -> emoji que usan
//      GitHub, Slack, etc.), probando también sin el prefijo del pack ("jollie", "sage"…);
//   3. si no hay suerte, se pone 😊 para no mostrar el código entre corchetes.
// Los emotes con imagen se marcan en el texto con un carácter privado (U+E000 + n)
// y su url viaja en `emotes[n]` (ver public/emotes.js).
const emojilib = require('emojilib');

// Emojis de TikTok (los de la app y los de los packs del live)
const TIKTOK = {
  smile: '🙂', happy: '😄', angry: '😠', cry: '😢', embarrassed: '😳', surprised: '😮',
  wronged: '🥺', shout: '😫', flushed: '😳', yummy: '😋', complacent: '😌', drool: '🤤',
  scream: '😱', weep: '😭', speechless: '😑', funnyface: '🤪', laughwithtears: '😂',
  wicked: '😈', facewithrollingeyes: '🙄', sulk: '😒', thinking: '🤔', lovely: '🥰',
  greedy: '🤑', wow: '🤩', joyful: '😁', hehe: '😆', slap: '🤚', tears: '🥲', stun: '😵',
  cute: '🥹', blink: '😉', disdain: '😏', astonish: '😲', rage: '😡', cool: '😎',
  excited: '🤩', proud: '😤', smileface: '😊', evil: '👿', angel: '😇', laugh: '🤣',
  pride: '😤', nap: '😴', loveface: '😍', awkward: '😅', shock: '😨', funny: '😆',
  // estados de los packs del live (Jollie, Sage, …)
  satisfied: '😌', fulfilled: '😌', content: '😌', relaxed: '😌', calm: '😌', chill: '😎',
  heart: '❤️', love: '😍', loving: '🥰', inlove: '😍', kiss: '😘', sad: '😞', upset: '😟',
  sleepy: '😪', sleep: '😴', tired: '😫', sweat: '😓', shy: '😊', wink: '😉', clap: '👏',
  thumbsup: '👍', like: '👍', ok: '👌', fire: '🔥', party: '🥳', celebrate: '🎉',
  hello: '👋', hi: '👋', bye: '👋', wave: '👋', hug: '🤗', dance: '💃', confused: '😕',
  scared: '😨', nervous: '😬', bored: '🥱', yawn: '🥱', shh: '🤫', peace: '✌️', strong: '💪',
  pray: '🙏', thanks: '🙏', thankful: '🙏', grateful: '🙏', amazed: '🤩', shocked: '😱',
  curious: '🧐', mischievous: '😜', playful: '😜', silly: '🤪', crazy: '🤪', joy: '😂',
  lol: '😂', haha: '😂', cheer: '🥳', cheers: '🥂', gg: '🏆', win: '🏆', victory: '✌️',
  hungry: '🤤', yum: '😋', sick: '🤒', dizzy: '😵‍💫', cringe: '😬', annoyed: '😒',
  furious: '😡', mad: '😠', sob: '😭', crying: '😭', pleading: '🥺', blush: '😊',
};
// prefijos de packs de TikTok que se prueban a quitar
const PACKS = ['jollie', 'jolly', 'sage', 'tiktok', 'live', 'tt', 'emote', 'sticker'];

// Índice palabra -> emoji a partir de emojilib, prefiriendo el emoji cuyo nombre es la palabra
const INDEX = (() => {
  const best = {};
  for (const [emoji, keys] of Object.entries(emojilib)) {
    const name = keys[0] || '', parts = name.split('_');
    keys.forEach((k, i) => {
      const w = k.toLowerCase().replace(/[^a-z]/g, '');
      if (!w) return;
      const score = w === name.replace(/_/g, '') ? 0 : parts.includes(w) ? 1 : i + 2;
      if (!best[w] || score < best[w].score) best[w] = { emoji, score };
    });
  }
  const out = {};
  for (const w in best) out[w] = best[w].emoji;
  return out;
})();

// "laughing"/"cried"/"hearts" -> formas base para buscar
function stems(w) {
  const out = [w];
  if (w.endsWith('ing')) out.push(w.slice(0, -3), w.slice(0, -3) + 'e');
  if (w.endsWith('ed')) out.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith('ied')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  return out;
}
const lookup = w => { for (const s of stems(w)) { if (TIKTOK[s]) return TIKTOK[s]; if (INDEX[s]) return INDEX[s]; } return null; };

const FALLBACK = '😊';
function tiktokEmoji(code) {
  const c = code.toLowerCase().replace(/[^a-z]/g, '');
  if (!c) return null;
  const direct = lookup(c);
  if (direct) return direct;
  for (const p of PACKS) if (c.startsWith(p) && c.length > p.length) { const e = lookup(c.slice(p.length)); if (e) return e; }
  // pack desconocido: probar cada final de la palabra, del más largo al más corto
  for (let i = 1; i <= c.length - 3; i++) { const e = lookup(c.slice(i)); if (e) return e; }
  return FALLBACK;
}

const EMOTE_BASE = 0xE000, MAX_EMOTES = 64;
// emotes = [{ index, url }] -> { text (para pintar), plain (para el registro), emotes: [url] }
function normalizeChat(text, emotes = []) {
  const chars = Array.from(String(text || ''));
  const urls = [];
  emotes.filter(e => e && e.url).slice(0, MAX_EMOTES)
    .map((e, n) => ({ ...e, n }))
    .sort((a, b) => (b.index ?? chars.length) - (a.index ?? chars.length))   // de atrás hacia delante
    .forEach(e => {
      const at = Math.max(0, Math.min(chars.length, Number.isFinite(e.index) ? e.index : chars.length));
      chars.splice(at, 0, String.fromCodePoint(EMOTE_BASE + e.n));
      urls[e.n] = e.url;
    });
  // solo códigos que parecen de TikTok: [palabra] en minúsculas, sin espacios
  const out = chars.join('').replace(/\[([a-z][a-z_]{1,39})\]/gi, (m, code) => tiktokEmoji(code) || m);
  const plain = out.replace(/[-]/g, '[emote]');
  return { text: out, plain, emotes: urls };
}

module.exports = { normalizeChat, tiktokEmoji };
