// Generado por stream-juegos/scripts/demo-web.js: no editar acá.
// Paletas: cada talento elige en secreto una opción entre dos o más (como levantar una paleta).
// La elección de cada uno aparece en pantalla recién cuando el operador la revela.
// Los talentos eligen desde el celular (/paletas/jugar) o el operador elige por ellos desde el panel.
const crypto = require('crypto');
const { overlayKit, str, clampInt } = require('./base.cjs');

const MAX_PLAYERS = 8;
const MAX_OPTIONS = 6;
// Color de cada opción, por orden: con dos opciones queda verde / rojo, como las paletas de sí y no
const COLORS = ['#19c37d', '#ef4444', '#f5c518', '#2f7df6', '#ff7200', '#8b5cf6'];
const overlays = [
  { id: 'paletas', name: 'Paletas' },
  { id: 'consigna', name: 'Consigna' },
  { id: 'unirse', name: 'QR para unirse' },
  { id: 'marcador', name: 'Marcador' }, // cartel con el código y la dirección para que se sume el público
];
const DEFAULT_SOURCE = [
  '¿La pizza lleva ananá? | SÍ | NO',
  '¿Qué preferís? | PLAYA | MONTAÑA',
  '¿Mate dulce o amargo? | DULCE | AMARGO | NO TOMO',
].join('\n');

// Cada línea: "Consigna | Opción 1 | Opción 2 | ..." (sin opciones = SÍ / NO)
function parseRounds(source) {
  return str(source, 8000).replace(/\r/g, '').split('\n').map((line) => {
    const [text, ...opts] = line.split('|').map((p) => p.trim());
    const options = opts.filter(Boolean).slice(0, MAX_OPTIONS).map((o) => o.slice(0, 24));
    return { text: (text || '').slice(0, 140), options: options.length >= 2 ? options : ['SÍ', 'NO'] };
  }).filter((r) => r.text).slice(0, 80);
}

function create({ saved }) {
  const kit = overlayKit(overlays, saved);
  let joinText = saved && typeof saved.joinText === 'string' ? str(saved.joinText, 60) : ''; // texto del cartel para unirse
  const state = {
    source: DEFAULT_SOURCE,
    rounds: parseRounds(DEFAULT_SOURCE),
    index: 0,
    players: [], // { id, name, choice (índice de opción o null), manual (lo cargó el operador) }
    open: true, // se puede elegir desde los celulares
    revealed: [], // ids de los talentos cuya paleta ya se mostró
    // Personalización de cada paleta, por texto de la opción: { 'SÍ': { color: '#19c37d', size: 1.2 } }.
    // Vale para esa opción en todas las consignas donde aparezca.
    styles: {},
    correct: null, // opción marcada como correcta en esta ronda (los que la eligieron suman)
    awarded: [], // ids de quienes ya sumaron por esa opción
    points: 1, // puntos por acertar
  };
  const styleKey = (label) => str(label, 24).trim().toUpperCase();
  if (saved) {
    if (typeof saved.source === 'string' && parseRounds(saved.source).length) {
      state.source = saved.source;
      state.rounds = parseRounds(saved.source);
    }
    state.index = clampInt(saved.index, 0, state.rounds.length - 1, 0);
    const nOptions = state.rounds[state.index].options.length;
    if (Array.isArray(saved.players)) {
      state.players = saved.players.slice(0, MAX_PLAYERS).filter((p) => p && typeof p.id === 'string' && p.id).map((p) => ({
        id: str(p.id, 40), name: str(p.name, 20) || 'Talento', manual: !!p.manual, score: clampInt(p.score, -9999, 99999, 0),
        choice: Number.isInteger(p.choice) && p.choice >= 0 && p.choice < nOptions ? p.choice : null,
      }));
    }
    state.open = saved.open !== false;
    state.points = clampInt(saved.points, 1, 1000, 1);
    if (saved.styles && typeof saved.styles === 'object') {
      for (const [k, v] of Object.entries(saved.styles).slice(0, 300)) {
        if (!v || typeof v !== 'object') continue;
        const st = {};
        if (typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color)) st.color = v.color.toLowerCase();
        if (Number.isFinite(v.size)) st.size = Math.min(2, Math.max(0.4, v.size));
        if (Object.keys(st).length) state.styles[styleKey(k)] = st;
      }
    }
    if (Array.isArray(saved.revealed)) state.revealed = saved.revealed.filter((id) => state.players.some((p) => p.id === id));
  }
  const find = (id) => state.players.find((p) => p.id === id);
  const current = () => state.rounds[state.index];
  const validOption = (o) => Number.isInteger(o) && o >= 0 && o < current().options.length;
  function newRound() { // borra las elecciones y vuelve a tapar todo
    state.players.forEach((p) => { p.choice = null; });
    state.revealed = [];
    state.open = true;
    state.correct = null;
    state.awarded = [];
  }

  function publicState() {
    return { ...publicState0(), joinText };
  }
  function publicState0() {
    const round = current();
    return {
      source: state.source,
      rounds: state.rounds,
      index: state.index,
      text: round.text,
      options: round.options.map((label, i) => {
        const st = state.styles[styleKey(label)] || {};
        // size: multiplicador sobre el tamaño de letra automático (1 = automático)
        return { label, color: st.color || COLORS[i % COLORS.length], size: st.size || 1, custom: !!(st.color || st.size) };
      }),
      players: state.players,
      open: state.open,
      revealed: state.revealed,
      styles: state.styles,
      correct: state.correct,
      points: state.points,
      active: -1,
      maxPlayers: MAX_PLAYERS,
      vmixInputs: kit.vmixInputs,
      anim: kit.anim,
    };
  }

  const actions = {
    ...kit.actions,
    setJoinText({ text }) { joinText = str(text, 60).trim(); },
    // ----- Puntaje -----
    // Marcar la opción correcta: suman los que la eligieron. Marcar otra corrige; la misma otra vez, la desmarca.
    markCorrect({ option }) {
      state.awarded.forEach((id) => { const p = find(id); if (p) p.score -= state.points; });
      state.awarded = [];
      const o = Number(option);
      state.correct = validOption(o) && state.correct !== o ? o : null;
      if (state.correct === null) return;
      state.players.forEach((p) => { if (p.choice === state.correct) { p.score += state.points; state.awarded.push(p.id); } });
    },
    score({ id, delta }) { const p = find(id); if (p) p.score += clampInt(delta, -1000, 1000, 0); },
    resetScores() { state.players.forEach((p) => { p.score = 0; }); state.awarded = []; state.correct = null; },
    setPoints({ value }) { state.points = clampInt(value, 1, 1000, state.points); },
    // ----- Desde los celulares -----
    join({ id, name }) {
      id = str(id, 40); name = str(name, 20).trim();
      if (!id || !name || id.startsWith('m-')) return;
      const p = find(id);
      if (p) p.name = name;
      else if (state.players.length < MAX_PLAYERS) state.players.push({ id, name, choice: null, manual: false, score: 0 });
    },
    choose({ id, option }) { // solo mientras está abierto y antes de que se revele su paleta
      const p = find(id);
      if (!p || !state.open || state.revealed.includes(id) || !validOption(option)) return;
      p.choice = option;
    },
    // ----- Desde el panel -----
    addPlayer({ name }) {
      name = str(name, 20).trim();
      if (!name || state.players.length >= MAX_PLAYERS) return;
      state.players.push({ id: 'm-' + crypto.randomBytes(5).toString('hex'), name, choice: null, manual: true, score: 0 });
    },
    rename({ id, name }) { const p = find(id); name = str(name, 20).trim(); if (p && name) p.name = name; },
    setChoice({ id, option }) { // el operador elige o corrige por un talento (option null = sin elegir)
      const p = find(id);
      if (!p) return;
      p.choice = validOption(option) ? option : null;
      if (p.choice === null) state.revealed = state.revealed.filter((r) => r !== id);
    },
    kick({ id }) {
      state.players = state.players.filter((p) => p.id !== id);
      state.revealed = state.revealed.filter((r) => r !== id);
    },
    kickAll() { state.players = []; state.revealed = []; },
    move({ id, dir }) { // orden en pantalla
      const i = state.players.findIndex((p) => p.id === id), j = i + (dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= state.players.length) return;
      [state.players[i], state.players[j]] = [state.players[j], state.players[i]];
    },
    setOpen({ value }) { state.open = !!value; },
    // Personalizar una paleta: color y tamaño de la tipografía
    setOptionStyle({ label, color, size }) {
      const key = styleKey(label);
      if (!key) return;
      const st = state.styles[key] || {};
      if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) st.color = color.toLowerCase();
      if (Number.isFinite(size)) st.size = Math.min(2, Math.max(0.4, size));
      if (Object.keys(st).length) state.styles[key] = st;
    },
    resetOptionStyle({ label }) { delete state.styles[styleKey(label)]; },
    reveal({ id, value }) {
      const p = find(id);
      if (!p || p.choice === null) return;
      state.revealed = state.revealed.filter((r) => r !== id);
      if (value !== false) state.revealed.push(id);
    },
    revealAll({ value }) {
      state.revealed = value === false ? [] : state.players.filter((p) => p.choice !== null).map((p) => p.id);
      if (value !== false) state.open = false; // al revelar se cierra la elección
    },
    newRound,
    setRounds({ text }) {
      const rounds = parseRounds(text);
      if (!rounds.length) return;
      state.source = str(text, 8000);
      state.rounds = rounds;
      state.index = 0;
      newRound();
    },
    goto({ index }) {
      state.index = clampInt(index, 0, state.rounds.length - 1, state.index);
      newRound();
    },
    step({ dir }) {
      const n = state.rounds.length;
      state.index = (state.index + (dir < 0 ? -1 : 1) + n) % n;
      newRound();
    },
  };

  return {
    publicState,
    actions,
    // Celular de un talento: ve su propia elección y las ya reveladas, nunca las de los demás
    playerView(s, playerId) {
      return { ...s, players: s.players.map((p) => (p.id === playerId || s.revealed.includes(p.id) ? p : { ...p, choice: null })) };
    },
    ...kit.hooks,
  };
}

module.exports = {
  id: 'paletas',
  name: 'Paletas',
  description: 'Cada talento elige en secreto entre dos o más opciones y se revela cuando vos decidís.',
  order: 1.5, // segundo en la página de juegos
  // Página para los celulares y las acciones que se permiten desde ella (también por internet)
  player: { page: 'jugar', actions: ['join', 'choose'] },
  overlays,
  create,
};
