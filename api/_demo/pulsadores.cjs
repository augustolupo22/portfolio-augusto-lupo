// Generado por stream-juegos/scripts/demo-web.js: no editar acá.
// Pulsadores: cada participante entra desde su celular (/pulsadores/jugar) y aprieta un botón.
// El servidor registra el orden de llegada; el overlay muestra quién pulsó primero.
const crypto = require('crypto');
const { overlayKit, str } = require('./base.cjs');

const MAX_PLAYERS = 12;
const overlays = [
  { id: 'primero', name: 'Quién pulsó' },
  { id: 'marcador', name: 'Marcador' },
  { id: 'unirse', name: 'QR para unirse' }, // cartel con el código y la dirección para que se sume el público
];

function create({ saved }) {
  const kit = overlayKit(overlays, saved);
  let joinText = saved && typeof saved.joinText === 'string' ? str(saved.joinText, 60) : ''; // texto del cartel para unirse
  const state = {
    // { id, name, score, manual (agregado desde el panel, sin celular), key (tecla o botón físico asignado) }
    players: [],
    open: false, // true = se puede pulsar
    openedAt: 0,
    presses: [], // { id, ms } en orden de llegada
  };
  if (saved && Array.isArray(saved.players)) {
    state.players = saved.players.slice(0, MAX_PLAYERS)
      .filter((p) => p && typeof p.id === 'string' && p.id)
      .map((p) => ({ id: str(p.id, 40), name: str(p.name, 20) || 'Jugador', score: Number.isFinite(p.score) ? p.score : 0, manual: !!p.manual, key: str(p.key, 40) }));
  }
  const find = (id) => state.players.find((p) => p.id === id);

  function publicState() {
    return { ...publicState0(), joinText };
  }
  function publicState0() {
    return {
      players: state.players,
      open: state.open,
      presses: state.presses.map((p) => ({ ...p, name: (find(p.id) || {}).name || '?' })),
      maxPlayers: MAX_PLAYERS,
      vmixInputs: kit.vmixInputs,
      anim: kit.anim,
    };
  }

  const actions = {
    ...kit.actions,
    setJoinText({ text }) { joinText = str(text, 60).trim(); },
    // ----- Desde los celulares -----
    join({ id, name }) {
      id = str(id, 40); name = str(name, 20).trim();
      if (!id || !name || id.startsWith('m-')) return;
      const p = find(id);
      if (p) p.name = name;
      else if (state.players.length < MAX_PLAYERS) state.players.push({ id, name, score: 0, manual: false, key: '' });
    },
    buzz({ id }) {
      if (!state.open || !find(id) || state.presses.some((p) => p.id === id)) return;
      state.presses.push({ id, ms: Date.now() - state.openedAt });
    },
    // ----- Desde el panel -----
    addPlayer({ name }) { // participante sin celular: pulsa con una tecla o botón físico, o lo marca el operador
      name = str(name, 20).trim();
      if (!name || state.players.length >= MAX_PLAYERS) return;
      state.players.push({ id: 'm-' + crypto.randomBytes(5).toString('hex'), name, score: 0, manual: true, key: '' });
    },
    setKey({ id, key }) { // tecla o botón asignado ('' = ninguno); una misma tecla no puede ser de dos
      const p = find(id);
      if (!p) return;
      key = str(key, 40);
      if (key) state.players.forEach((o) => { if (o.key === key) o.key = ''; });
      p.key = key;
    },
    open() { // nueva ronda: borra las pulsadas y habilita los botones
      state.presses = [];
      state.open = true;
      state.openedAt = Date.now();
    },
    close() { state.open = false; },
    clear() { state.presses = []; state.open = false; },
    discardFirst() { state.presses.shift(); }, // el primero respondió mal: pasa el siguiente
    score({ id, delta }) { const p = find(id); if (p) p.score += Number(delta) || 0; },
    resetScores() { state.players.forEach((p) => { p.score = 0; }); },
    kick({ id }) {
      state.players = state.players.filter((p) => p.id !== id);
      state.presses = state.presses.filter((p) => p.id !== id);
    },
    kickAll() { state.players = []; state.presses = []; state.open = false; },
  };

  return { publicState, actions, ...kit.hooks };
}

module.exports = {
  id: 'pulsadores',
  name: 'Pulsadores',
  description: 'Cada participante pulsa desde su celular y el overlay muestra quién llegó primero.',
  order: 2,
  // Página para los celulares y las acciones que se permiten desde ella (también por internet)
  player: { page: 'jugar', actions: ['join', 'buzz'] },
  overlays,
  create,
};
