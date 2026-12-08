// Demo web de Playlayer: salas temporales con la lógica real de algunos juegos, del lado del servidor.
// Generado desde stream-juegos/demo-web/api-demo.mjs por scripts/demo-web.js: editar allá, no acá.
//
// Cada sala guarda en Redis (Upstash) la lista de lo que pasó: acciones del panel y de los celulares,
// piezas que entran o salen del aire y la marca elegida, cada una con su hora y una semilla.
// El estado se reconstruye repitiendo esa lista con la lógica del juego (api/_demo/*.cjs, copiada
// de la app) con el reloj, el azar y los temporizadores simulados: da siempre el mismo resultado,
// sin guardar el estado ni depender de que la función siga viva entre consultas.
//
// Rutas (todas en /api/demo):
//   POST ?op=new                               → crea una sala { sala, expIn }
//   GET  ?sala=X&p=/games/<id>/poll&v=N        → cambios desde la versión N (corto si no hubo)
//   GET  ?sala=X&p=/games/<id>/state[&player]  → estado del juego (lo que ve ese celular)
//   POST ?sala=X&p=/games/<id>/action          → acción del panel o de un celular
//   POST ?sala=X&p=/games/<id>/show            → poner o sacar una pieza del aire
//   GET|POST ?sala=X&p=/settings               → marcas de la demo y la marca al aire
import crypto from 'node:crypto';
import pulsadores from './_demo/pulsadores.cjs';
import paletas from './_demo/paletas.cjs';
import ruleta from './_demo/ruleta.cjs';

const GAMES = { pulsadores, paletas, ruleta };
const TTL_S = 20 * 60;           // duración de cada sala
const MAX_PHONES = 5;            // celulares por juego
const MAX_LOG = 2500;            // acciones por sala
const MAX_BODY = 12000;          // tamaño de cada acción (bytes)
const ROOMS_PER_IP_DAY = 8;
const ROOMS_PER_DAY = 400;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const BRAND = (id, name, color, box = 'oscura', corners = 'suaves') => ({ id, name, color, box, boxColor: '', corners, fontDisplay: '', fontText: '', fontDisplayFile: '', fontTextFile: '' });
const BRANDS = [
  BRAND('playlayer', 'Playlayer (azul)', '#2f5bff'),
  BRAND('rojo', 'Deportivo (rojo)', '#e63946', 'oscura', 'rectas'),
  BRAND('verde', 'Magazine (verde, cajas claras)', '#12b76a', 'clara', 'redondas'),
  BRAND('naranja', 'Juvenil (naranja)', '#f97316', 'oscura', 'redondas'),
];

// ---------- Almacenamiento: Upstash Redis por REST; en memoria si no está configurado (pruebas locales) ----------
const R_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const R_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const mem = globalThis.__plDemoMem || (globalThis.__plDemoMem = new Map()); // k → { v, exp }
function memCmd([cmd, k, ...a]) {
  const now = Date.now();
  let e = mem.get(k);
  if (e && e.exp && e.exp <= now) { mem.delete(k); e = undefined; }
  switch (cmd) {
    case 'SET': mem.set(k, { v: a[0], exp: a[1] === 'EX' ? now + Number(a[2]) * 1000 : 0 }); return 'OK';
    case 'GET': return e ? e.v : null;
    case 'INCR': { const v = (e ? Number(e.v) : 0) + 1; mem.set(k, { v: String(v), exp: e ? e.exp : 0 }); return v; }
    case 'EXPIRE': if (!e) return 0; if (a[1] === 'NX' && e.exp) return 0; e.exp = now + Number(a[0]) * 1000; return 1;
    case 'RPUSH': { const list = e ? e.v : []; list.push(...a); mem.set(k, { v: list, exp: e ? e.exp : 0 }); return list.length; }
    case 'RPUSHX': if (!e) return 0; e.v.push(...a); return e.v.length;
    case 'LLEN': return e ? e.v.length : 0;
    case 'LRANGE': return e ? e.v.slice(Number(a[0]), Number(a[1]) === -1 ? undefined : Number(a[1]) + 1) : [];
    default: throw new Error('Comando no soportado: ' + cmd);
  }
}
async function redis(cmds) {
  if (!R_URL) return cmds.map(memCmd);
  const r = await fetch(R_URL.replace(/\/$/, '') + '/pipeline', {
    method: 'POST', headers: { Authorization: `Bearer ${R_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('Redis ' + r.status);
  return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}
const K = (sala) => `pld:${sala}:log`;

// ---------- Repetición determinista ----------
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const allowed = {}; // acciones de cada juego (para rechazar las desconocidas sin repetir nada)
for (const [id, def] of Object.entries(GAMES)) allowed[id] = new Set(Object.keys(def.create({ saved: null, broadcast() {} }).actions));

// Ubicación de las piezas (pestaña Ubicación), con las mismas reglas que la app
const num = (v, min, max, d) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : d);
function applyLayout(layouts, presets, b) {
  const def = GAMES[b.game];
  if (!def) return;
  const all = layouts[b.game] = layouts[b.game] || {};
  const list = presets[b.game] = presets[b.game] || [];
  if (b.preset) {
    const name = String(b.name || '').trim().slice(0, 40);
    const i = list.findIndex((p) => p.name === name);
    if (!name) return;
    if (b.action === 'save') { const entry = { name, layout: JSON.parse(JSON.stringify(all)) }; if (i >= 0) list[i] = entry; else if (list.length < 10) list.push(entry); }
    else if (b.action === 'apply' && i >= 0) layouts[b.game] = JSON.parse(JSON.stringify(list[i].layout));
    else if (b.action === 'delete' && i >= 0) list.splice(i, 1);
  } else if (b.resetAll) layouts[b.game] = {};
  else if (b.reset) delete all[b.piece];
  else if (def.overlays.some((o) => o.id === b.piece)) {
    const cur = all[b.piece] || { x: 0, y: 0, s: 1 };
    all[b.piece] = { x: Math.round(num(b.x, -1920, 1920, cur.x)), y: Math.round(num(b.y, -1080, 1080, cur.y)), s: +num(b.s, 0.3, 2.5, cur.s).toFixed(3) };
  }
}

function replay(gameId, entries, now, player) {
  const def = GAMES[gameId];
  let clock = entries.length ? entries[0].t : now, rand = rng(1);
  const timers = []; let tid = 0;
  const saved = { now: Date.now, random: Math.random, randomInt: crypto.randomInt, randomBytes: crypto.randomBytes, st: globalThis.setTimeout, ct: globalThis.clearTimeout };
  Date.now = () => clock;
  Math.random = () => rand();
  crypto.randomInt = (a, b) => { const [min, max] = b === undefined ? [0, a] : [a, b]; return min + Math.floor(rand() * (max - min)); };
  crypto.randomBytes = (n) => Buffer.from(Array.from({ length: n }, () => Math.floor(rand() * 256)));
  globalThis.setTimeout = (fn, ms) => { const id = ++tid; timers.push({ id, due: clock + Math.max(0, Number(ms) || 0), fn }); return id; };
  globalThis.clearTimeout = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); };
  const runTimers = (t) => {
    for (;;) {
      let i = -1;
      timers.forEach((x, j) => { if (x.due <= t && (i < 0 || x.due < timers[i].due)) i = j; });
      if (i < 0) break;
      const [x] = timers.splice(i, 1);
      clock = x.due;
      try { x.fn(); } catch {}
    }
  };
  try {
    const inst = def ? def.create({ saved: null, broadcast() {} }) : null;
    // Escena (igual que en la app): qué juego muestra el input único, qué piezas están al aire
    // y la ubicación de cada pieza, con sus ubicaciones guardadas. Se lleva para todos los juegos.
    const visible = {}, layouts = {}, presets = {};
    let brand = BRANDS[0].id, sceneGame = '';
    const vis = (g) => (visible[g] = visible[g] || {});
    for (const e of entries) {
      runTimers(e.t);
      clock = e.t; rand = rng(e.s);
      try {
        if (e.k === 'brand') brand = e.b;
        else if (e.k === 'layout') applyLayout(layouts, presets, e.b);
        else if (e.k === 'show') {
          const { target, action } = e.b, g = e.g, mine = g === gameId && inst;
          if (action === 'out') {
            if (!vis(g)[target]) continue;
            const wait = mine && inst.onOverlay ? Number(inst.onOverlay(target, 'out')) || 0 : 450;
            globalThis.setTimeout(() => { vis(g)[target] = false; }, Math.min(wait, 5000)); // primero termina la animación
          } else {
            if (sceneGame !== g) { if (sceneGame) visible[sceneGame] = {}; sceneGame = g; } // el input único pasa a este juego
            vis(g)[target] = true;
            if (mine && inst.onOverlay) inst.onOverlay(target, 'in');
          }
        } else if (e.k === 'a' && inst && e.g === gameId) inst.actions[e.b.type](e.b);
      } catch {}
    }
    runTimers(now);
    clock = now;
    const state = inst ? inst.publicState() : { game: sceneGame };
    const view = inst && player != null && inst.playerView ? inst.playerView(state, String(player)) : state;
    const next = timers.length ? Math.min(...timers.map((x) => x.due)) : null;
    const scene = gameId ? { visible: { ...vis(gameId) }, layout: layouts[gameId] || {}, presets: (presets[gameId] || []).map((p) => p.name) } : null;
    return { state, view, scene, brand, dueIn: next == null ? null : Math.max(0, next - now) };
  } finally {
    Date.now = saved.now; Math.random = saved.random; crypto.randomInt = saved.randomInt; crypto.randomBytes = saved.randomBytes;
    globalThis.setTimeout = saved.st; globalThis.clearTimeout = saved.ct;
  }
}

// ---------- Sala ----------
async function loadRoom(sala) {
  const [raw] = await redis([['LRANGE', K(sala), '0', '-1']]);
  if (!raw || !raw.length) return null;
  const entries = raw.slice(0, MAX_LOG).map((x) => { try { return typeof x === 'string' ? JSON.parse(x) : x; } catch { return null; } }).filter(Boolean);
  const init = entries[0] && entries[0].k === 'init' ? entries[0] : null;
  if (!init || init.exp <= Date.now()) return null;
  return { entries, exp: init.exp, v: raw.length };
}
const brandOf = (entries) => { let b = BRANDS[0].id; for (const e of entries) if (e.k === 'brand') b = e.b; return BRANDS.find((x) => x.id === b) || BRANDS[0]; };
const push = (sala, entry) => redis([['RPUSHX', K(sala), JSON.stringify({ t: Date.now(), s: crypto.randomInt(2 ** 31), ...entry })]]).then(([n]) => n);
const settingsFor = (entries) => { const cur = brandOf(entries); return { brands: BRANDS, brand: cur.id, current: cur, licensed: false, vmix: { host: '', port: 8088 }, demo: true }; };

async function createRoom(req, res) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim();
  const day = new Date().toISOString().slice(0, 10);
  const [perIp, , perDay] = await redis([['INCR', `pld:ip:${day}:${ip}`], ['EXPIRE', `pld:ip:${day}:${ip}`, '90000'], ['INCR', `pld:day:${day}`], ['EXPIRE', `pld:day:${day}`, '90000']]);
  if (perIp > ROOMS_PER_IP_DAY) return res.status(429).json({ ok: false, error: 'Ya abriste varias demos hoy. Volvé mañana o escribime si querés una prueba más larga.' });
  if (perDay > ROOMS_PER_DAY) return res.status(429).json({ ok: false, error: 'Hoy la demo tuvo muchísimas visitas y se llenó el cupo. Probá de nuevo mañana.' });
  let sala = '';
  for (let i = 0; i < 6; i++) sala += ALPHABET[crypto.randomInt(ALPHABET.length)];
  const exp = Date.now() + TTL_S * 1000;
  await redis([['RPUSH', K(sala), JSON.stringify({ t: Date.now(), s: 1, k: 'init', exp })], ['EXPIRE', K(sala), String(TTL_S + 60)]]);
  return res.status(200).json({ ok: true, sala, expIn: TTL_S * 1000 });
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  return {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // En Vercel la memoria no se comparte entre consultas: sin Redis, las salas no funcionarían
  if (!R_URL && process.env.VERCEL) return res.status(503).json({ ok: false, error: 'La demo todavía no está lista. Probá de nuevo en un rato.' });
  try {
    const q = req.query || {};
    if (q.op === 'new') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Usá POST.' });
      return await createRoom(req, res);
    }
    const sala = String(q.sala || '').toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(sala)) return res.status(400).json({ ok: false, error: 'Sala inválida.' });
    const p = String(q.p || '');
    const now = Date.now();

    if (p === '/settings') {
      if (req.method === 'POST') {
        const body = await readBody(req);
        if (BRANDS.some((b) => b.id === body.brand)) { if (!(await push(sala, { k: 'brand', b: body.brand }))) return res.status(410).json({ expired: true }); }
      }
      const room = await loadRoom(sala);
      if (!room) return res.status(410).json({ expired: true });
      return res.status(200).json(settingsFor(room.entries));
    }

    // Ubicación de las piezas: { game, piece, x, y, s } | { game, piece, reset } | { game, resetAll } y ubicaciones guardadas
    if (p === '/layout' || p === '/layout/preset') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Usá POST.' });
      const body = await readBody(req);
      if (!GAMES[body.game]) return res.status(404).json({ error: 'Juego desconocido' });
      if (p === '/layout/preset' && !String(body.name || '').trim()) return res.status(200).json({ ok: false, error: 'Poné un nombre' });
      const b = p === '/layout/preset'
        ? { game: body.game, preset: true, name: String(body.name).slice(0, 40), action: ['save', 'apply', 'delete'].includes(body.action) ? body.action : '' }
        : { game: body.game, piece: String(body.piece || '').slice(0, 30), x: body.x, y: body.y, s: body.s, reset: !!body.reset, resetAll: !!body.resetAll };
      const n = await push(sala, { k: 'layout', b });
      if (!n) return res.status(410).json({ expired: true });
      return res.status(200).json({ ok: true });
    }

    const poll = async (gameId, player) => {
      const v = Number(q.v);
      if (v > 0) { // atajo: si no cambió nada, una sola consulta corta
        const [len] = await redis([['LLEN', K(sala)]]);
        if (!len) return res.status(410).json({ expired: true });
        if (len === v) return res.status(200).json({ same: true });
      }
      const room = await loadRoom(sala);
      if (!room) return res.status(410).json({ expired: true });
      const r = replay(gameId, room.entries, now, player);
      const out = { v: room.v, exp: room.exp, expIn: room.exp - now, dueIn: r.dueIn, state: r.view, theme: brandOf(room.entries) };
      if (r.scene && player == null) out.scene = r.scene;
      return res.status(200).json(out);
    };
    if (p === '/scene/poll') return await poll(null, null); // input único: qué juego mostrar

    const m = p.match(/^\/games\/([a-z]+)\/(poll|state|action|show)$/);
    const gameId = m && m[1], what = m && m[2];
    if (!m || !GAMES[gameId]) return res.status(404).json({ ok: false, error: 'Ese juego no está en la demo.' });
    const player = q.player != null ? String(q.player).slice(0, 40) : null;

    if (what === 'poll') return await poll(gameId, player);
    if (what === 'state') {
      const room = await loadRoom(sala);
      if (!room) return res.status(410).json({ expired: true });
      return res.status(200).json(replay(gameId, room.entries, now, player).view);
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Usá POST.' });
    const body = await readBody(req);
    if (JSON.stringify(body).length > MAX_BODY) return res.status(413).json({ ok: false, error: 'Demasiado grande para la demo.' });

    if (what === 'show') {
      const target = String(body.target || '');
      if (!GAMES[gameId].overlays.some((o) => o.id === target)) return res.status(200).json({ ok: false, error: 'Overlay desconocido' });
      const n = await push(sala, { g: gameId, k: 'show', b: { target, action: body.action === 'out' ? 'out' : 'in' } });
      if (!n) return res.status(410).json({ expired: true });
      return res.status(200).json({ ok: true });
    }
    // what === 'action'
    const type = String(body.type || '');
    if (!allowed[gameId].has(type)) return res.status(400).json({ error: 'Acción desconocida' });
    if (type === 'join') { // tope de celulares de la demo
      const room = await loadRoom(sala);
      if (!room) return res.status(410).json({ expired: true });
      const { state } = replay(gameId, room.entries, now, null);
      const players = Array.isArray(state.players) ? state.players : [];
      const known = players.some((pl) => pl.id === String(body.id || ''));
      if (!known && players.filter((pl) => !pl.manual && !String(pl.id).startsWith('m-')).length >= MAX_PHONES) {
        return res.status(200).json({ ok: false, error: `La demo admite hasta ${MAX_PHONES} celulares por juego.` });
      }
      if (room.v >= MAX_LOG) return res.status(200).json({ ok: false, error: 'La sala llegó al máximo de la demo. Abrí una nueva.' });
    }
    const n = await push(sala, { g: gameId, k: 'a', b: { ...body, type } });
    if (!n) return res.status(410).json({ expired: true });
    if (n > MAX_LOG) return res.status(200).json({ ok: false, error: 'La sala llegó al máximo de la demo. Abrí una nueva.' });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'La demo no respondió. Probá de nuevo en un momento.' });
  }
}
