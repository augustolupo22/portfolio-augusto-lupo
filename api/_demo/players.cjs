// Generado por stream-juegos/scripts/demo-web.js: no editar acá.
// Jugadores por turnos con puntaje, común a los juegos que lo usan (Ahorcado, Pistas, Imagen tapada).
// Uno juega por vez (el del turno); el juego le suma puntos al acertar y puede pasar el turno al errar.
// El operador también puede sumar o restar a mano, elegir de quién es el turno y deshacer el último puntaje.
//   const pk = playersKit(saved);
//   publicState: { ..., ...pk.publicPart() }
//   actions: { ...pk.actions, ... }   y en la lógica del juego: pk.award(puntos), pk.nextTurn()
const { str, clampInt } = require('./base.cjs');

const MAX_PLAYERS = 8;

function playersKit(saved) {
  const st = {
    players: [{ name: 'Jugador 1', score: 0 }, { name: 'Jugador 2', score: 0 }],
    active: 0,
    last: null, // { index, delta, seq }: el último puntaje, para deshacerlo y para el "+N" del marcador
  };
  if (saved && Array.isArray(saved.players) && saved.players.length) {
    const list = saved.players.slice(0, MAX_PLAYERS).filter((p) => p && typeof p.name === 'string')
      .map((p) => ({ name: str(p.name, 30) || 'Jugador', score: clampInt(p.score, -9999, 99999, 0) }));
    if (list.length) st.players = list;
    st.active = clampInt(saved.active, 0, st.players.length - 1, 0);
  }
  let seq = 0;
  const award = (delta, index = st.active) => {
    const p = st.players[index];
    delta = clampInt(delta, -999, 999, 0);
    if (!p || !delta) return;
    p.score += delta;
    st.last = { index, delta, seq: ++seq };
  };
  const nextTurn = () => { if (st.players.length) st.active = (st.active + 1) % st.players.length; };
  return {
    award,
    nextTurn,
    publicPart: () => ({ players: st.players.map((p) => ({ ...p })), active: st.active, lastPoints: st.last }),
    actions: {
      addPlayer({ name }) {
        if (st.players.length >= MAX_PLAYERS) return;
        st.players.push({ name: str(name, 30).trim() || `Jugador ${st.players.length + 1}`, score: 0 });
      },
      renamePlayer({ index, name }) { const p = st.players[index]; if (p && typeof name === 'string') p.name = str(name, 30); },
      removePlayer({ index }) {
        if (st.players.length <= 1 || !st.players[index]) return;
        st.players.splice(index, 1);
        if (st.active > index || st.active >= st.players.length) st.active = Math.max(0, st.active - 1);
        st.last = null;
      },
      selectPlayer({ index }) { if (st.players[index]) st.active = index; },
      nextPlayer() { nextTurn(); },
      addPoints({ index, delta }) { award(delta, Number.isInteger(index) ? index : st.active); },
      undoPoints() {
        if (!st.last) return;
        const p = st.players[st.last.index];
        if (p) p.score -= st.last.delta;
        st.last = null;
      },
      resetScores() { st.players.forEach((p) => { p.score = 0; }); st.last = null; st.active = 0; },
    },
  };
}

module.exports = { playersKit, MAX_PLAYERS };
