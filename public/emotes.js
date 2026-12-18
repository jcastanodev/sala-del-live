// Texto con emotes de TikTok para dibujar en un <canvas>.
// El servidor marca cada emote (imagen) en el texto con un carácter privado U+E000 + n,
// y manda sus urls en `emotes[n]`. Los emojis normales (Unicode) los dibuja el navegador.
(function () {
  const BASE = 0xE000, LAST = 0xE03F;
  const cache = {};
  function image(url) {
    if (!url) return null;
    let i = cache[url];
    if (!i) { i = cache[url] = new Image(); i.referrerPolicy = 'no-referrer'; i.src = url; }
    return i.complete && i.naturalWidth ? i : null;
  }
  const fontPx = c => Number((/(\d+(?:\.\d+)?)px/.exec(c.font) || [])[1]) || 16;
  const isEmote = ch => { const n = ch.codePointAt(0); return n >= BASE && n <= LAST; };

  // Parte el texto en trozos: { text } o { emote: n }
  function runs(str) {
    const out = []; let cur = '';
    for (const ch of String(str)) {
      if (isEmote(ch)) { if (cur) out.push({ text: cur }); cur = ''; out.push({ emote: ch.codePointAt(0) - BASE }); }
      else cur += ch;
    }
    if (cur) out.push({ text: cur });
    return out;
  }
  const emoteSize = c => Math.round(fontPx(c) * 1.15);

  function measure(c, str) {
    let w = 0;
    for (const r of runs(str)) w += r.text != null ? c.measureText(r.text).width : emoteSize(c) + 2;
    return w;
  }

  // Igual que fillText, respetando textAlign (left/center/right) y textBaseline (top/middle/alphabetic)
  function fill(c, str, x, y, emotes) {
    const parts = runs(str);
    if (!parts.some(r => r.emote != null)) return c.fillText(str, x, y);
    const total = measure(c, str), align = c.textAlign, size = emoteSize(c), fs = fontPx(c);
    let cx = align === 'center' ? x - total / 2 : (align === 'right' || align === 'end') ? x - total : x;
    const base = c.textBaseline;
    const top = base === 'top' ? y + (fs - size) / 2 : base === 'middle' ? y - size / 2 : y - fs * 0.85 - (size - fs) / 2;
    c.save(); c.textAlign = 'left';
    for (const r of parts) {
      if (r.text != null) { c.fillText(r.text, cx, y); cx += c.measureText(r.text).width; continue; }
      const im = image(emotes && emotes[r.emote]);
      if (im) c.drawImage(im, cx + 1, top, size, size);
      cx += size + 2;
    }
    c.restore();
  }

  // Precarga las imágenes de un mensaje (para que estén listas al dibujar)
  function preload(emotes) { (emotes || []).forEach(image); }

  // Divide un texto en caracteres sin romper emojis (pares sustitutos, ZWJ, variantes)
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const graphemes = s => seg ? Array.from(seg.segment(String(s)), x => x.segment) : Array.from(String(s));

  window.EmoteText = { measure, fill, preload, graphemes };
})();
