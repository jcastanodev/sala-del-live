// Servidor del overlay "Sala del Live" para TikTok LIVE.
// Uso:  node server.js tu_usuario_de_tiktok     (sin usuario = solo modo prueba)
//   Overlay: http://localhost:3000        Panel: http://localhost:3000/panel
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { TikTokLiveConnection, WebcastEvent, ControlEvent } = require('tiktok-live-connector');
const { normalizeChat } = require('./tiktok-emoji');

const PORT = Number(process.env.PORT) || 3000;
const USERNAME = (process.argv[2] || process.env.TIKTOK_USER || '').replace(/^@/, '').trim();
const MIN_ROWS = 1, MAX_ROWS = 10;
const MIN_COLS = 2, MAX_COLS = 8;               // sillas por fila

// ---------- Configuración guardada (filas y bloqueados) ----------
const CONFIG_FILE = path.join(__dirname, 'config.json');
let config = { rows: 3, cols: 3, blocked: {}, autoFit: false };   // autoFit: ajustar la sala a los espectadores          // blocked: id -> nombre
try { config = { ...config, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) }; } catch {}
const saveConfig = () => fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2), () => {});

// Quién está en cada silla (lo informa el overlay). Se guarda en room.json para
// que la sala se recupere al actualizar la página o reiniciar el servidor.
const ROOM_FILE = path.join(__dirname, 'room.json');
let roster = [];
try { roster = JSON.parse(fs.readFileSync(ROOM_FILE, 'utf8')); if (!Array.isArray(roster)) roster = []; } catch {}
let roomTimer = null;
const saveRoom = () => { clearTimeout(roomTimer); roomTimer = setTimeout(() =>
  fs.writeFile(ROOM_FILE, JSON.stringify(roster), () => {}), 1000); };
let tiktokStatus = USERNAME ? 'Conectando…' : 'Modo prueba (sin usuario de TikTok)';
const events = [];                              // últimos eventos, para el panel
const MAX_EVENTS = 150;                        // el panel muestra los últimos 100

function logEvent(type, id, name, text) {
  const ev = { time: Date.now(), type, id, name, text: text || '' };
  events.push(ev);
  if (events.length > MAX_EVENTS) events.shift();
  send('panel', { type: 'event', event: ev });
}


// ---------- Apariencia de cada usuario ----------
// Se recuerda la apariencia de los últimos MAX_LOOKS usuarios (los más recientes).
// Así, si alguien sale y vuelve a entrar, conserva su aspecto, pero la memoria
// nunca crece sin límite aunque entren miles de personas.
const MAX_LOOKS = 100;
const PALETTES = {
  skin:  ['#f6d3b3', '#e8b48f', '#c98d62', '#9a6440', '#6e4428'],
  hair:  ['#2b1d14', '#5a3a1f', '#c8913c', '#e8d27a', '#b1372a', '#1d1d2b', '#7b4fb8', '#3fa7a0', '#e6e6e6'],
  shirt: ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ff6fa8', '#ecf0f1', '#34495e'],
  pants: ['#2c3e50', '#34495e', '#4a3b2a', '#22313f', '#5d6d7e', '#6b2d2d'],
  style: [0, 1, 2, 3],   // peinados: corto, patillas, largo, copete
};
const LOOKS_FILE = path.join(__dirname, 'looks.json');
const looks = new Map();                        // id -> apariencia (orden = uso más reciente al final)
try { for (const [id, l] of JSON.parse(fs.readFileSync(LOOKS_FILE, 'utf8'))) looks.set(id, l); } catch {}
let looksTimer = null;
const saveLooks = () => { clearTimeout(looksTimer); looksTimer = setTimeout(() =>
  fs.writeFile(LOOKS_FILE, JSON.stringify([...looks]), () => {}), 2000); };

const pickOf = a => a[Math.floor(Math.random() * a.length)];
function randomLook(prev) {
  let l;
  do {
    l = { skin: pickOf(PALETTES.skin), hair: pickOf(PALETTES.hair), shirt: pickOf(PALETTES.shirt),
          pants: pickOf(PALETTES.pants), style: pickOf(PALETTES.style) };
  } while (prev && l.hair === prev.hair && l.shirt === prev.shirt);   // que se note el cambio
  return l;
}

function validLook(l) {
  if (!l || typeof l !== 'object') return null;
  const out = {};
  for (const k of Object.keys(PALETTES)) {
    if (!PALETTES[k].includes(l[k])) return null;
    out[k] = l[k];
  }
  return out;
}

// Devuelve la apariencia del usuario (creándola si no existe) y la marca como reciente
function lookOf(id, newLook) {
  let l = newLook || looks.get(id) || randomLook();
  looks.delete(id); looks.set(id, l);
  // olvidar a los más antiguos, pero nunca a quien está sentado en la sala
  if (looks.size > MAX_LOOKS) {
    const seated = new Set(roster.map(p => p.id));
    for (const key of looks.keys()) {
      if (looks.size <= MAX_LOOKS) break;
      if (!seated.has(key)) looks.delete(key);
    }
  }
  saveLooks();
  return l;
}

// Cambiar la apariencia (comando "cambio" o desde el panel)
function changeLook(id, name, look, reason) {
  const l = lookOf(id, look || randomLook(looks.get(id)));
  logEvent('look', id, name, reason);
  send('overlay', { type: 'look', id, look: l });
  sendState(); scheduleBanner();
  return l;
}
const isChangeCommand = text => /^[!/]?cambio[!.]*$/i.test(String(text).trim());


// ---------- Puntos (para el top del banner) ----------
const POINTS = {
  comment: 1,          // por cada comentario
  like: 1,             // por cada corazón (tap tap)
  perDiamond: 10,      // regalos: 10 puntos por cada diamante (Rosa = 10, Galaxia = 10.000)
};
const MAX_SCORES = 500;                          // usuarios con puntos que se recuerdan
const TOP_SIZE = 5;                              // cuántos se muestran en el banner
const SCORES_FILE = path.join(__dirname, 'scores.json');
let scores = new Map();                          // id -> { name, points, comments, likes, diamonds }
let lastJoin = null;                             // { id, name, time }
try {
  const d = JSON.parse(fs.readFileSync(SCORES_FILE, 'utf8'));
  scores = new Map(d.scores || []); lastJoin = d.lastJoin || null;
} catch {}
let scoresTimer = null;
const saveScores = () => { clearTimeout(scoresTimer); scoresTimer = setTimeout(() =>
  fs.writeFile(SCORES_FILE, JSON.stringify({ scores: [...scores], lastJoin }), () => {}), 2000); };

function addPoints(id, name, kind, amount) {
  let s = scores.get(id);
  if (!s) {
    s = { name, points: 0, comments: 0, likes: 0, diamonds: 0 };
    scores.set(id, s);
    if (scores.size > MAX_SCORES) {            // olvidar al que tenga menos puntos
      let minId = null, min = Infinity;
      for (const [k, v] of scores) if (k !== id && v.points < min) { min = v.points; minId = k; }
      scores.delete(minId);
    }
  }
  s.name = name || s.name;
  if (kind === 'comment') { s.comments += amount; s.points += amount * POINTS.comment; }
  if (kind === 'like')    { s.likes += amount;    s.points += amount * POINTS.like; }
  if (kind === 'gift')    { s.diamonds += amount; s.points += amount * POINTS.perDiamond; }
  saveScores(); scheduleBanner();
}

function topScores(n) {
  return [...scores].filter(([id]) => !config.blocked[id])
    .sort((a, b) => b[1].points - a[1].points).slice(0, n)
    .map(([id, s]) => ({ id, ...s, look: looks.get(id) || null }));
}

function resetScores() {
  scores.clear(); saveScores();
  logEvent('scores', '', '', 'Puntos reiniciados');
  scheduleBanner(); sendState();
}

function removeScore(id) {
  const s = scores.get(id);
  if (!s) return;
  scores.delete(id); saveScores();
  logEvent('scores', id, s.name, `Quitado del top (${s.points} puntos)`);
  scheduleBanner(); sendState();
}

// El banner se actualiza como mucho ~3 veces por segundo (los corazones llegan en ráfagas)
let bannerTimer = null;
function scheduleBanner() {
  if (bannerTimer) return;
  bannerTimer = setTimeout(() => { bannerTimer = null; sendBanner(); sendState(); }, 300);
}
function bannerData() {
  return {
    type: 'banner', points: POINTS,
    last: lastJoin && !config.blocked[lastJoin.id] ? { ...lastJoin, look: looks.get(lastJoin.id) || null } : null,
    top: topScores(TOP_SIZE),
  };
}
const sendBanner = () => { send('banner', bannerData()); sendSimpsons(); };

// ---------- Banner 16:9 "/simpsons" (sala con sofá y personajes) ----------
// Los personajes se definen en public/simpsons/characters.json (nombre, alias, frases y
// sprites opcionales). Cada usuario recibe un personaje; si comenta el nombre (o un alias)
// de otro personaje, cambia a ese personaje.
const CHARS_FILE = path.join(__dirname, 'public', 'simpsons', 'characters.json');
const SIMP_FILE = path.join(__dirname, 'simpsons.json');
const SIMP_DEFAULTS = {
  showJoin: true, showChat: true, showLikes: true, showGifts: true, switchByName: true,
  sound: true, peekSeconds: 6, welcomeSeconds: 7, textScale: 1, sofaSeats: 3,
};
const MAX_ASSIGN = 2000;
let simp = { settings: { ...SIMP_DEFAULTS }, assign: {} };            // assign: id -> id de personaje
try { const d = JSON.parse(fs.readFileSync(SIMP_FILE, 'utf8'));
      simp = { settings: { ...SIMP_DEFAULTS, ...d.settings }, assign: d.assign || {} }; } catch {}
let simpTimer = null;
const saveSimp = () => { clearTimeout(simpTimer); simpTimer = setTimeout(() =>
  fs.writeFile(SIMP_FILE, JSON.stringify(simp, null, 2), () => {}), 1000); };

let charsDoc = { scene: {}, characters: [] };
function loadChars() {
  try { charsDoc = JSON.parse(fs.readFileSync(CHARS_FILE, 'utf8')); }
  catch (e) { console.log('No se pudo leer characters.json:', e.message); }
  if (!Array.isArray(charsDoc.characters)) charsDoc.characters = [];
}
loadChars();
// Si editas characters.json a mano, se recarga solo
fs.watchFile(CHARS_FILE, { interval: 1500 }, () => { loadChars(); sendSimpsons(); sendState(); });
const saveChars = () => fs.writeFile(CHARS_FILE, JSON.stringify(charsDoc, null, 2), () => {});

const enabledChars = () => charsDoc.characters.filter(c => c.enabled !== false);
const charById = id => charsDoc.characters.find(c => c.id === id);
const recentUsers = [];                       // últimos usuarios vistos, para el panel
function seenUser(id, name) {
  const i = recentUsers.findIndex(u => u.id === id);
  if (i >= 0) recentUsers.splice(i, 1);
  recentUsers.unshift({ id, name, time: Date.now() });
  if (recentUsers.length > 40) recentUsers.pop();
}

function setAssign(id, charId) {
  delete simp.assign[id]; simp.assign[id] = charId;               // al final = más reciente
  const keys = Object.keys(simp.assign);
  if (keys.length > MAX_ASSIGN) delete simp.assign[keys[0]];
  saveSimp();
}
// Personaje del usuario; si no tiene, se le asigna el menos usado entre los recientes
function charOf(id) {
  const cur = simp.assign[id];
  if (cur && charById(cur) && charById(cur).enabled !== false) return cur;
  const list = enabledChars();
  if (!list.length) return null;
  const recent = Object.values(simp.assign).slice(-12);
  const uses = c => recent.filter(x => x === c.id).length;
  const min = Math.min(...list.map(uses));
  const pick = pickOf(list.filter(c => uses(c) === min)).id;
  setAssign(id, pick);
  return pick;
}

// "homero", "!homero", "soy homero", "quiero ser homero"… (sin tildes ni mayúsculas)
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
function matchCharacter(text) {
  const t = norm(text).replace(/^(soy|quiero ser|ahora soy|cambio a|cambiar a) /, '');
  if (!t) return null;
  return enabledChars().find(c => [c.name, ...(c.aliases || [])].some(n => n && norm(n) === t)) || null;
}

function simpEvent(kind, id, name, extra = {}) {
  send('simpsons', { type: 'sevent', kind, id, name, char: charOf(id), ...extra });
}
function simpData() {
  return {
    type: 'sstate', settings: simp.settings, scene: charsDoc.scene || {}, characters: charsDoc.characters,
    top: topScores(simp.settings.sofaSeats).map(u => ({ id: u.id, name: u.name, points: u.points, char: charOf(u.id) })),
  };
}
function sendSimpsons() { send('simpsons', simpData()); }
function simpPanelState() {
  return {
    settings: simp.settings, characters: charsDoc.characters, scene: charsDoc.scene || {},
    recent: recentUsers.map(u => ({ ...u, char: charOf(u.id) })),
    sofa: simpData().top,
    screens: [...wss.clients].filter(c => c.role === 'simpsons').length,
  };
}

function simpSettings(s) {
  if (!s || typeof s !== 'object') return;
  for (const k of Object.keys(SIMP_DEFAULTS)) {
    if (!(k in s)) continue;
    if (typeof SIMP_DEFAULTS[k] === 'boolean') simp.settings[k] = !!s[k];
    else { const n = Number(s[k]); if (Number.isFinite(n)) simp.settings[k] = n; }
  }
  const S = simp.settings;
  S.peekSeconds = Math.max(2, Math.min(30, S.peekSeconds));
  S.welcomeSeconds = Math.max(2, Math.min(30, S.welcomeSeconds));
  S.textScale = Math.max(0.6, Math.min(1.6, S.textScale));
  S.sofaSeats = Math.max(1, Math.min(3, Math.round(S.sofaSeats)));
  saveSimp(); sendSimpsons(); sendState();
}

// Edición de un personaje desde el panel (nombre, alias, activo)
function simpEditChar(m) {
  const c = charById(m.charId);
  if (!c) return;
  if (typeof m.name === 'string' && m.name.trim()) c.name = m.name.trim().slice(0, 40);
  if (Array.isArray(m.aliases)) c.aliases = m.aliases.map(a => String(a).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
  if (typeof m.enabled === 'boolean') c.enabled = m.enabled;
  saveChars(); sendSimpsons(); sendState();
}

function simpSwitch(id, name, ch, reason) {
  if (simp.assign[id] === ch.id) return false;
  setAssign(id, ch.id);
  logEvent('look', id, name, `cambió a ${ch.name}${reason ? ' (' + reason + ')' : ''}`);
  simpEvent('switch', id, name, { charName: ch.name });
  sendSimpsons(); sendState();
  return true;
}

// ---------- Ajustar la sala al número de espectadores ----------
// TikTok no avisa quién sale, pero sí cuántos espectadores hay. Con la opción activa,
// si hay más personas sentadas que espectadores, se saca (de una en una) a la que lleva
// más tiempo sin actividad. Siempre queda al menos una persona en la sala.
let viewers = null;                      // espectadores en vivo (según TikTok)
const lastActive = new Map();            // id -> última vez que entró, comentó, regaló o dio corazones
const autoKicked = new Set();            // ids ya enviados a salir (hasta que el overlay lo confirme)
let fitTimer = null;
const FIT_INTERVAL = 2500;               // ms entre una salida y la siguiente

function touch(id) {
  lastActive.delete(id); lastActive.set(id, Date.now());
  if (lastActive.size > 1000) lastActive.delete(lastActive.keys().next().value);
}

function setViewers(n) {
  n = Math.round(Number(n));
  if (!Number.isFinite(n) || n < 0 || n === viewers) return;
  viewers = n;
  sendState(); scheduleFit();
}

function setAutoFit(on) {
  config.autoFit = !!on; saveConfig();
  logEvent('rows', '', '', on ? 'Ajustar a espectadores: activado' : 'Ajustar a espectadores: desactivado');
  sendState(); scheduleFit();
}

function scheduleFit(delay = 0) {
  if (!fitTimer) fitTimer = setTimeout(() => { fitTimer = null; fitToViewers(); }, delay);
}

function fitToViewers() {
  if (!config.autoFit || viewers === null) return;
  const present = roster.filter(p => !autoKicked.has(p.id));
  const target = Math.max(1, viewers);
  if (present.length <= target) return;
  // el que lleva más tiempo sin actividad; a igualdad, el de la silla más alejada de la entrada
  const victim = present.slice().sort((a, b) =>
    ((lastActive.get(a.id) || 0) - (lastActive.get(b.id) || 0)) || (b.seat - a.seat))[0];
  autoKicked.add(victim.id);
  logEvent('kick', victim.id, victim.name, `auto: ${viewers} espectador${viewers === 1 ? '' : 'es'}`);
  send('overlay', { type: 'kick', id: victim.id });
  if (present.length - 1 > target) scheduleFit(FIT_INTERVAL);
}

// ---------- Acciones ----------
function userJoined(id, name) {
  if (config.blocked[id]) return logEvent('join-blocked', id, name);
  touch(id); autoKicked.delete(id);
  logEvent('join', id, name);
  send('overlay', { type: 'join', id, name, look: lookOf(id) });
  seenUser(id, name);
  if (simp.settings.showJoin) simpEvent('join', id, name);
  lastJoin = { id, name, time: Date.now() }; saveScores(); scheduleBanner();
}

// emotes = [{ index, url }] (imágenes de emotes de TikTok, opcional)
function userChat(id, name, rawText, rawEmotes = []) {
  const { text, plain, emotes } = normalizeChat(rawText, rawEmotes);
  if (!text.trim()) return;
  if (config.blocked[id]) return logEvent('chat-blocked', id, name, plain);
  logEvent('chat', id, name, plain);
  touch(id); autoKicked.delete(id);
  // el overlay lo hace entrar si no está sentado
  send('overlay', { type: 'chat', id, name, text, emotes, look: lookOf(id) });
  // comentar "cambio" le da una apariencia nueva
  if (isChangeCommand(text)) changeLook(id, name, null, 'comentó "cambio"');
  seenUser(id, name);
  // banner /simpsons: comentar el nombre de un personaje cambia al usuario a ese personaje
  // "cambio" = personaje aleatorio (distinto al actual); el nombre de un personaje = ese personaje
  let ch = simp.settings.switchByName && matchCharacter(text);
  if (!ch && simp.settings.switchByName && isChangeCommand(text)) {
    const cur = charOf(id), others = enabledChars().filter(c => c.id !== cur);
    if (others.length) ch = pickOf(others);
  }
  if (!(ch && simpSwitch(id, name, ch, `comentó "${plain}"`)) && simp.settings.showChat) simpEvent('chat', id, name, { text, emotes });
  addPoints(id, name, 'comment', 1);
}

// gift = { name, diamonds, count, image (url de TikTok) o emoji (simulación) }
function userGift(id, name, gift) {
  const desc = `${gift.name}${gift.count > 1 ? ' x' + gift.count : ''} (${gift.diamonds * gift.count} 💎)`;
  if (config.blocked[id]) return logEvent('gift-blocked', id, name, desc);
  logEvent('gift', id, name, desc);
  touch(id); autoKicked.delete(id);
  // el overlay lo hace entrar si no está sentado
  send('overlay', { type: 'gift', id, name, gift, look: lookOf(id) });
  seenUser(id, name);
  if (simp.settings.showGifts) simpEvent('gift', id, name, { gift });
  addPoints(id, name, 'gift', gift.diamonds * gift.count);
}

// Si no está en la sala, entra (igual que al comentar o regalar).
// El overlay ignora el aviso si ya está sentado.
function ensureInRoom(id, name) {
  if (config.blocked[id]) return;
  touch(id); autoKicked.delete(id);
  if (!roster.some(p => p.id === id)) send('overlay', { type: 'join', id, name, look: lookOf(id) });
}

// Corazones (tap tap): suman puntos, suenan y, si no está en la sala, lo hacen entrar
function userLike(id, name, count) {
  if (config.blocked[id] || !(count > 0)) return;
  ensureInRoom(id, name);
  send('overlay', { type: 'like', id, count });   // solo para el sonido
  seenUser(id, name);
  if (simp.settings.showLikes) simpEvent('like', id, name, { count });
  addPoints(id, name, 'like', count);
}

function kick(id, name) {
  logEvent('kick', id, name);
  send('overlay', { type: 'kick', id });
}

function block(id, name) {
  config.blocked[id] = name || id; saveConfig();
  logEvent('block', id, name);
  send('overlay', { type: 'kick', id });
  sendState(); scheduleBanner();
}

function unblock(id) {
  const name = config.blocked[id];
  delete config.blocked[id]; saveConfig();
  logEvent('unblock', id, name);
  sendState(); scheduleBanner();
}

// La sala es una matriz de filas × columnas
const clamp = (v, min, max, def) => Math.max(min, Math.min(max, Math.round(Number(v) || def)));
function setLayout(rows, cols) {
  rows = clamp(rows, MIN_ROWS, MAX_ROWS, config.rows);
  cols = clamp(cols, MIN_COLS, MAX_COLS, config.cols);
  if (rows === config.rows && cols === config.cols) return;
  config.rows = rows; config.cols = cols; saveConfig();
  logEvent('rows', '', '', `${rows} filas × ${cols} columnas (${rows * cols} sillas)`);
  send('overlay', { type: 'config', rows, cols });
  sendState();
}

// ---------- Servidor web ----------
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
               '.json': 'application/json; charset=utf-8', '.gif': 'image/gif', '.webp': 'image/webp',
               '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };

const safeDecode = p => { try { return decodeURIComponent(p); } catch { return null; } };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const q = k => url.searchParams.get(k);
  const reply = text => { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(text); };

  // Rutas de prueba (simulan lo que llega de TikTok)
  if (url.pathname === '/test') {                     // /test?name=Pepito
    const name = q('name') || 'invitado' + Math.floor(Math.random() * 1000);
    userJoined('test-' + name, name);
    return reply('Entró: ' + name);
  }
  if (url.pathname === '/test/chat') {                // /test/chat?name=Pepito&text=hola[smile]&emote=https://…png
    const emote = q('emote');
    userChat('test-' + q('name'), q('name'), q('text') || (emote ? '' : 'hola!'), emote ? [{ url: emote }] : []);
    return reply('Comentó: ' + q('name'));
  }

  const route = { '/': 'index.html', '/panel': 'panel.html', '/banner': 'banner.html',
                  '/simpsons': 'simpsons/index.html', '/simpsons/': 'simpsons/index.html',
                  '/simpsons/panel': 'simpsons/panel.html' }[url.pathname] || safeDecode(url.pathname);
  if (route === null) { res.writeHead(400); return res.end(); }
  const file = path.normalize(path.join(PUBLIC, route));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// ---------- WebSocket: overlay y panel ----------
const wss = new WebSocketServer({ server });

function send(role, msg) {
  const text = JSON.stringify(msg);
  for (const c of wss.clients) if (c.readyState === 1 && c.role === role) c.send(text);
}

function sendState() {
  send('panel', {
    type: 'state', rows: config.rows, cols: config.cols, minRows: MIN_ROWS, maxRows: MAX_ROWS,
    minCols: MIN_COLS, maxCols: MAX_COLS, autoFit: config.autoFit, viewers,
    blocked: Object.entries(config.blocked).map(([id, name]) => ({ id, name })),
    roster: roster.map(p => ({ id: p.id, name: p.name, seat: p.seat, look: looks.get(p.id) || p.look || null })), tiktok: tiktokStatus,
    palettes: PALETTES, remembered: looks.size, maxRemembered: MAX_LOOKS,
    top: topScores(10), scored: scores.size, maxScored: MAX_SCORES, points: POINTS,
    banners: [...wss.clients].filter(c => c.role === 'banner').length,
    overlays: [...wss.clients].filter(c => c.role === 'overlay').length,
    simpsons: simpPanelState(),
  });
}

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'hello') {
      ws.role = ['panel', 'banner', 'simpsons'].includes(m.role) ? m.role : 'overlay';
      if (ws.role === 'overlay') {
        ws.send(JSON.stringify({ type: 'config', rows: config.rows, cols: config.cols }));
        ws.send(JSON.stringify({ type: 'restore', people: roster }));   // recuperar la sala
      }
      else if (ws.role === 'banner') ws.send(JSON.stringify(bannerData()));
      else if (ws.role === 'simpsons') ws.send(JSON.stringify(simpData()));
      else ws.send(JSON.stringify({ type: 'events', events }));
      return sendState();
    }
    if (ws.role === 'overlay' && m.type === 'roster') {
      roster = Array.isArray(m.people) ? m.people.slice(0, MAX_ROWS * MAX_COLS) : [];
      for (const id of autoKicked) if (!roster.some(p => p.id === id)) autoKicked.delete(id);
      saveRoom(); scheduleFit(FIT_INTERVAL);
      return sendState();
    }
    if (ws.role !== 'panel') return;
    // órdenes del panel
    if (m.type === 'setLayout') setLayout(m.rows, m.cols);
    if (m.type === 'kick') kick(m.id, m.name);
    if (m.type === 'setAutoFit') setAutoFit(m.on);
    if (m.type === 'testViewers') setViewers(m.count);
    if (m.type === 'block') block(m.id, m.name);
    if (m.type === 'unblock') unblock(m.id);
    if (m.type === 'resetScores') resetScores();
    if (m.type === 'removeScore' && m.id) removeScore(m.id);
    if (m.type === 'randomLook' && m.id) changeLook(m.id, m.name, null, 'aspecto aleatorio (panel)');
    // banner /simpsons
    if (m.type === 'sSettings') simpSettings(m.settings);
    if (m.type === 'sEditChar') simpEditChar(m);
    if (m.type === 'sAssign' && m.id) { const c = charById(m.charId); if (c) simpSwitch(m.id, m.name || m.id, c, 'panel'); }
    if (m.type === 'setLook' && m.id) { const l = validLook(m.look); if (l) changeLook(m.id, m.name, l, 'aspecto editado (panel)'); }
    // herramientas de desarrollador (pasan por los mismos filtros que TikTok)
    if (m.type === 'testJoin' && m.name) userJoined(m.id || 'test-' + m.name, m.name);
    if (m.type === 'testChat' && m.name) userChat(m.id || 'test-' + m.name, m.name, m.text || 'hola!');
    if (m.type === 'testLike' && m.name) userLike(m.id || 'test-' + m.name, m.name, Math.max(1, Math.min(9999, Math.round(Number(m.count) || 1))));
    if (m.type === 'testGift' && m.name && m.gift) {
      const g = m.gift;
      userGift(m.id || 'test-' + m.name, m.name, {
        name: String(g.name || 'Regalo'), emoji: String(g.emoji || '🎁'),
        diamonds: Math.max(1, Number(g.diamonds) || 1),
        count: Math.max(1, Math.min(999, Math.round(Number(g.count) || 1))),
      });
    }
  });
  ws.on('close', sendState);
});

server.listen(PORT, () => {
  console.log(`\nOverlay: http://localhost:${PORT}`);
  console.log(`Panel:   http://localhost:${PORT}/panel\n`);
});

// ---------- Conexión con TikTok LIVE ----------
function setStatus(s) { tiktokStatus = s; console.log(s); sendState(); }

if (!USERNAME) console.log('Sin usuario de TikTok: modo prueba.');
else connectTikTok();

let retryTimer = null;
function retry(msg) {
  if (retryTimer) return;
  setStatus(msg + ' Reintentando en 30 s…');
  retryTimer = setTimeout(() => { retryTimer = null; connectTikTok(); }, 30000);
}

// TikTok cambia los nombres de los campos según la versión del protocolo:
// se aceptan el formato antiguo (uniqueId, comment, likeCount, giftDetails)
// y el nuevo (displayId/id, content, count, gift).
const userOf = data => {
  const u = data.user || {};
  const id = u.uniqueId || u.displayId || u.userId || u.idStr || u.id;
  if (!id || id === '0') return null;
  return { id: String(id), name: u.nickname || u.uniqueId || u.displayId || String(id) };
};
// Al conectarse, TikTok reenvía mensajes recientes: se ignoran los ya vistos (por su id)
const seenMsgs = new Set();
function isDuplicate(data) {
  const id = data.common && (data.common.msgId || data.common.messageId);
  if (!id || id === '0') return false;
  if (seenMsgs.has(String(id))) return true;
  seenMsgs.add(String(id));
  if (seenMsgs.size > 2000) seenMsgs.delete(seenMsgs.values().next().value);
  return false;
}
const firstUrl = img => img && ((img.url && img.url[0]) || (img.urlList && img.urlList[0])) || '';

function connectTikTok() {
  const conn = new TikTokLiveConnection(USERNAME);
  setStatus(`Conectando al live de @${USERNAME}…`);

  conn.connect()
    .then(() => setStatus(`Conectado al live de @${USERNAME}`))
    .catch(err => retry('No se pudo conectar (¿estás en vivo?): ' + (err.message || err) + '.'));

  conn.on(WebcastEvent.MEMBER, data => {
    if (isDuplicate(data)) return;
    const u = userOf(data);
    if (u) userJoined(u.id, u.name);
  });

  // Número de espectadores en vivo (formato nuevo: total; antiguo: viewerCount)
  conn.on(WebcastEvent.ROOM_USER, data => setViewers(data.total ?? data.viewerCount));

  conn.on(WebcastEvent.LIKE, data => {
    if (isDuplicate(data)) return;
    const u = userOf(data);
    if (u) userLike(u.id, u.name, Number(data.likeCount || data.count) || 1);
  });

  conn.on(WebcastEvent.CHAT, data => {
    if (isDuplicate(data)) return;
    const u = userOf(data);
    const text = data.comment || data.content || '';
    // emotes de suscriptor: formato nuevo { index, emote: { image } }, antiguo { placeInComment, image }
    const emotes = (data.emotes || []).map(e => ({
      index: Number(e.index ?? e.placeInComment),
      url: firstUrl((e.emote || e).image) || (e.emote || e).emoteImageUrl,
    }));
    if (u && (text || emotes.length)) userChat(u.id, u.name, text, emotes);
  });

  // Mensajes que son solo stickers/emotes (sin texto)
  conn.on(WebcastEvent.EMOTE, data => {
    if (isDuplicate(data)) return;
    const u = userOf(data);
    const list = data.emoteList || (data.emote ? [data.emote] : []);
    const emotes = list.map(e => ({ url: firstUrl(e.image) || e.emoteImageUrl }));
    if (u && emotes.length) userChat(u.id, u.name, '', emotes);
  });

  conn.on(WebcastEvent.GIFT, data => {
    if (isDuplicate(data)) return;
    const u = userOf(data);
    const d = data.giftDetails || data.gift || {};
    if (!u) return;
    // Regalos en combo (tipo 1) llegan muchas veces mientras dura la racha:
    // solo se procesa el último mensaje, con la cantidad total.
    const type = d.giftType ?? d.type;
    // Mientras dura la racha, entra a la sala desde el primer mensaje.
    if (type === 1 && !data.repeatEnd) return ensureInRoom(u.id, u.name);
    userGift(u.id, u.name, {
      name: d.giftName || d.name || 'Regalo',
      diamonds: Number(d.diamondCount) || 1,
      count: Number(data.repeatCount || data.comboCount) || 1,
      image: firstUrl(d.giftImage) || firstUrl(d.image) || firstUrl(d.icon),
    });
  });

  conn.on(ControlEvent.DISCONNECTED, () => retry('Desconectado del live.'));
}
