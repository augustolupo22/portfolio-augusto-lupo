// Generado por stream-juegos/scripts/demo-web.js: no editar acá.
// Ruleta: una rueda que gira y cae en un gajo al azar. Dos modos:
//  · Sorteo: los gajos son nombres, premios o consignas cargadas por vos.
//  · Preguntas: los gajos son categorías (con su color); al caer en una sale una pregunta de esa
//    categoría, con hasta 4 opciones o de respuesta libre. El operador marca la que eligió el jugador
//    y revela la correcta.
const crypto = require('crypto');
const { overlayKit, str, clampInt } = require('./base.cjs');
const { playersKit } = require('./players.cjs');

const MAX_ITEMS = 40;
const MAX_CATS = 8;
const MAX_QUESTIONS = 200;
const SPIN_MS = 6500;
const TURNS = 6;
const overlays = [
  { id: 'ruleta', name: 'Ruleta' },
  { id: 'ganador', name: 'Resultado' },
  { id: 'pregunta', name: 'Pregunta' },
  { id: 'marcador', name: 'Marcador' },
];

// Categorías de ejemplo: cada línea "Pregunta | Correcta | Incorrecta | Incorrecta | Incorrecta"
// (con solo "Pregunta | Respuesta" es de respuesta libre, sin opciones)
const DEFAULT_CATEGORIES = [
  { name: 'Geografía', color: '#2f7df6', text: [
    '¿Cuál es el río más largo de Sudamérica? | Amazonas | Paraná | Orinoco | Río de la Plata',
    '¿Cuál es la capital de Australia? | Canberra | Sídney | Melbourne | Perth',
    '¿Cuál es la montaña más alta de América? | Aconcagua | Chimborazo | Denali | Ojos del Salado',
    '¿En qué continente está Egipto? | África | Asia | Europa | Oceanía',
    '¿Cuál es el océano más grande del mundo? | Pacífico | Atlántico | Índico | Ártico',
  ] },
  { name: 'Historia', color: '#f5b700', text: [
    '¿En qué año se declaró la independencia argentina? | 1816 | 1810 | 1806 | 1853',
    '¿Quién fue la primera persona en pisar la Luna? | Neil Armstrong | Buzz Aldrin | Yuri Gagarin | Michael Collins',
    '¿En qué año cayó el Muro de Berlín? | 1989 | 1991 | 1985 | 1975',
    '¿Qué civilización construyó Machu Picchu? | Inca | Maya | Azteca | Olmeca',
    '¿En qué año llegó Colón a América? | 1492 | 1500 | 1453 | 1520',
  ] },
  { name: 'Arte', color: '#e5484d', text: [
    '¿Quién pintó la Mona Lisa? | Leonardo da Vinci | Miguel Ángel | Rafael | Botticelli',
    '¿Quién escribió "Don Quijote de la Mancha"? | Miguel de Cervantes | Lope de Vega | Garcilaso de la Vega | Francisco de Quevedo',
    '¿Quién escribió "Rayuela"? | Julio Cortázar | Jorge Luis Borges | Ernesto Sabato | Adolfo Bioy Casares',
    '¿Quién pintó "La noche estrellada"? | Vincent van Gogh | Claude Monet | Pablo Picasso | Salvador Dalí',
    '¿Qué instrumento tocaba Astor Piazzolla? | Bandoneón | Piano | Violín | Guitarra',
  ] },
  { name: 'Ciencia', color: '#12b886', text: [
    '¿Cuál es el símbolo químico del oro? | Au | Ag | Or | Go',
    '¿Cuál es el planeta más grande del sistema solar? | Júpiter | Saturno | Neptuno | La Tierra',
    '¿Cuántos huesos tiene el cuerpo humano adulto? | 206 | 186 | 226 | 300',
    '¿Qué gas toman las plantas para hacer la fotosíntesis? | Dióxido de carbono | Oxígeno | Nitrógeno | Hidrógeno',
    '¿A qué temperatura hierve el agua al nivel del mar? | 100 °C | 90 °C | 120 °C | 80 °C',
  ] },
  { name: 'Entretenimiento', color: '#b14bf4', text: [
    '¿Qué banda grabó el disco "Abbey Road"? | The Beatles | The Rolling Stones | Queen | Pink Floyd',
    '¿En qué saga aparece la escuela Hogwarts? | Harry Potter | El Señor de los Anillos | Las Crónicas de Narnia | Percy Jackson',
    '¿Qué banda argentina lideraba Gustavo Cerati? | Soda Stereo | Patricio Rey y sus Redonditos de Ricota | Sumo | Los Fabulosos Cadillacs',
    '¿Quién canta "Despacito" junto a Daddy Yankee? | Luis Fonsi | J Balvin | Ozuna | Bad Bunny',
    '¿Cómo se llama el ratón más famoso de Disney? | Mickey | Jerry | Speedy González | Stuart Little',
  ] },
  { name: 'Deportes', color: '#ff7a1a', text: [
    '¿Cuántos jugadores tiene en cancha un equipo de fútbol? | 11 | 10 | 9 | 12',
    '¿En qué año ganó Argentina su tercer Mundial de fútbol? | 2022 | 2014 | 1986 | 2018',
    '¿En qué deporte se destacó Emanuel Ginóbili? | Básquet | Tenis | Rugby | Vóley',
    '¿Cada cuántos años se hacen los Juegos Olímpicos de verano? | 4 | 2 | 3 | 5',
    '¿Cuántos sets hay que ganar en un partido masculino de Grand Slam? | 3 | 2 | 4 | 5',
  ] },
].map((c) => ({ ...c, text: c.text.join('\n') }));

const HEX = /^#[0-9a-f]{6}$/i;
// "Pregunta | Correcta | Otra | Otra | Otra" → { q, answer, wrong: [...] }
function parseQuestions(text) {
  return str(text, 40000).replace(/\r/g, '').split('\n').map((line) => {
    const [q, answer, ...wrong] = line.split('|').map((p) => p.trim());
    return { q: (q || '').slice(0, 200), answer: (answer || '').slice(0, 60), wrong: wrong.filter(Boolean).slice(0, 3).map((w) => w.slice(0, 60)) };
  }).filter((x) => x.q && x.answer).slice(0, MAX_QUESTIONS);
}
function cleanCategories(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_CATS).map((c, i) => ({
    name: str(c && c.name, 30).trim() || `Categoría ${i + 1}`,
    color: HEX.test(c && c.color) ? c.color.toLowerCase() : '#888888',
    text: str(c && c.text, 40000),
  }));
}

function create({ saved, broadcast }) {
  const kit = overlayKit(overlays, saved);
  const pk = playersKit(saved); // modo preguntas: jugadores por turnos con puntaje
  const state = {
    mode: 'sorteo', // 'sorteo' | 'preguntas'
    items: ['Premio 1', 'Premio 2', 'Premio 3', 'Premio 4', 'Premio 5', 'Premio 6'],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    removeWinner: false, // sorteo: sacar de la ruleta al que ya salió
    rotation: 0, // grados acumulados (sentido horario); el puntero está arriba
    spinning: false,
    spinSeq: 0,
    endsAt: 0,
    winner: null, // texto del último resultado (premio o categoría)
    winnerIndex: -1,
    pendingRemove: -1, // índice a quitar en el próximo giro (si removeWinner)
    history: [],
    question: null, // { cat, color, q, options: [...], correct (índice), answer, seq }
    picked: -1, // opción que marcó el operador (la que eligió el jugador)
    revealed: false,
    judged: false, // la pregunta actual ya sumó puntos o pasó el turno
    points: 10, // puntos por respuesta correcta
  };
  if (saved) {
    if (saved.mode === 'preguntas') state.mode = 'preguntas';
    if (Array.isArray(saved.items)) state.items = saved.items.map((i) => str(i, 40).trim()).filter(Boolean).slice(0, MAX_ITEMS);
    if (Array.isArray(saved.categories) && saved.categories.length >= 2) state.categories = cleanCategories(saved.categories);
    state.removeWinner = !!saved.removeWinner;
    if (Number.isFinite(saved.rotation)) state.rotation = saved.rotation % 360;
    state.points = clampInt(saved.points, 1, 1000, 10);
    if (Array.isArray(saved.history)) state.history = saved.history.slice(0, 20).map((h) => str(h, 60));
  }
  let timeout = null;
  let qSeq = 0;
  const used = new Map(); // categoría → índices de preguntas ya hechas (no se repiten hasta agotarlas)

  const wheelItems = () => (state.mode === 'preguntas' ? state.categories.map((c) => c.name) : state.items);

  function publicState() {
    return {
      mode: state.mode,
      items: state.items,
      categories: state.categories.map((c) => ({ ...c, count: parseQuestions(c.text).length })),
      wheel: wheelItems(),
      colors: state.mode === 'preguntas' ? state.categories.map((c) => c.color) : null,
      removeWinner: state.removeWinner,
      rotation: state.rotation,
      spinning: state.spinning,
      spinSeq: state.spinSeq,
      spinMs: state.spinning ? Math.max(0, state.endsAt - Date.now()) : 0,
      winner: state.winner,
      winnerIndex: state.winnerIndex,
      history: state.history,
      question: state.question,
      picked: state.picked,
      revealed: state.revealed,
      judged: state.judged,
      points: state.points,
      ...pk.publicPart(),
      maxItems: MAX_ITEMS,
      maxCats: MAX_CATS,
      vmixInputs: kit.vmixInputs,
      anim: kit.anim,
    };
  }
  function applyPendingRemove() {
    if (state.pendingRemove >= 0 && state.items.length > 2) state.items.splice(state.pendingRemove, 1);
    state.pendingRemove = -1;
  }
  function clearQuestion() { state.question = null; state.picked = -1; state.revealed = false; state.judged = false; }
  // Acertó: suma y sigue jugando el mismo. Falló: pasa el turno (una sola vez por pregunta)
  function judge(ok) {
    if (!state.question || state.question.empty || state.judged) return;
    state.judged = true;
    if (ok) pk.award(state.points); else pk.nextTurn();
  }

  // Saca una pregunta de la categoría (sin repetir hasta usarlas todas) y mezcla sus opciones
  function ask(ci) {
    const cat = state.categories[ci];
    if (!cat) return clearQuestion();
    const qs = parseQuestions(cat.text);
    if (!qs.length) {
      state.question = { cat: cat.name, color: cat.color, q: 'Esta categoría no tiene preguntas cargadas', options: [], correct: -1, answer: '', seq: ++qSeq, empty: true };
      state.picked = -1; state.revealed = false;
      return;
    }
    const key = cat.name.toLowerCase();
    let done = used.get(key) || new Set();
    if (done.size >= qs.length) done = new Set();
    const free = qs.map((_, i) => i).filter((i) => !done.has(i));
    const qi = free[crypto.randomInt(free.length)];
    done.add(qi); used.set(key, done);
    const x = qs[qi];
    let options = [], correct = -1;
    if (x.wrong.length) {
      options = [x.answer, ...x.wrong];
      for (let i = options.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [options[i], options[j]] = [options[j], options[i]]; }
      correct = options.indexOf(x.answer);
    }
    state.question = { cat: cat.name, color: cat.color, q: x.q, options, correct, answer: x.answer, seq: ++qSeq, left: qs.length - done.size };
    state.picked = -1;
    state.revealed = false;
    state.judged = false;
  }

  const actions = {
    ...kit.actions,
    ...pk.actions,
    setMode({ mode }) {
      if (state.spinning) return;
      state.mode = mode === 'preguntas' ? 'preguntas' : 'sorteo';
      state.winner = null; state.winnerIndex = -1; state.pendingRemove = -1;
      clearQuestion();
    },
    setItems({ text }) {
      if (state.spinning) return;
      state.items = str(text, 5000).split('\n').map((l) => l.trim().slice(0, 40)).filter(Boolean).slice(0, MAX_ITEMS);
      state.pendingRemove = -1;
      state.winner = null;
    },
    setCategories({ categories }) {
      if (state.spinning) return;
      const list = cleanCategories(categories);
      if (list.length < 2) return;
      state.categories = list;
      used.clear();
      state.winner = null; state.winnerIndex = -1;
      clearQuestion();
    },
    resetCategories() {
      if (state.spinning) return;
      state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
      used.clear();
      clearQuestion();
    },
    setRemoveWinner({ value }) { state.removeWinner = !!value; if (!value) state.pendingRemove = -1; },
    spin() {
      if (state.spinning) return;
      if (state.mode === 'sorteo') applyPendingRemove();
      const items = wheelItems();
      const n = items.length;
      if (n < 2) return;
      const index = crypto.randomInt(n);
      const seg = 360 / n;
      // Ángulo de la rueda que tiene que quedar bajo el puntero: dentro del gajo ganador, lejos de los bordes
      const landing = index * seg + seg * (0.15 + 0.7 * Math.random());
      const target = (360 - landing) % 360;
      const from = state.rotation;
      state.rotation = from + 360 * TURNS + ((target - (from % 360)) + 360) % 360;
      state.spinning = true;
      state.spinSeq++;
      state.endsAt = Date.now() + SPIN_MS;
      state.winner = null; state.winnerIndex = -1;
      clearQuestion();
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        state.spinning = false;
        state.winner = items[index];
        state.winnerIndex = index;
        if (state.mode === 'preguntas') ask(index);
        state.history.unshift(state.winner + (state.question && !state.question.empty ? ' · ' + state.question.q : ''));
        state.history = state.history.slice(0, 20).map((h) => h.slice(0, 120));
        if (state.mode === 'sorteo' && state.removeWinner) state.pendingRemove = index;
        broadcast();
      }, SPIN_MS);
    },
    // ----- Preguntas -----
    pick({ index }) { // la opción que eligió el jugador (se marca en pantalla); otra vez = desmarcar
      if (!state.question || state.revealed) return;
      const i = Number(index);
      state.picked = state.picked === i ? -1 : (Number.isInteger(i) && i >= 0 && i < state.question.options.length ? i : -1);
    },
    reveal({ value }) {
      if (!state.question) return;
      state.revealed = value !== false;
      // Con opciones, al revelar se juzga solo la que marcó el operador
      if (state.revealed && state.question.options.length && state.picked >= 0) judge(state.picked === state.question.correct);
    },
    judge({ ok }) { judge(!!ok); if (state.question) state.revealed = true; }, // respuesta libre (o sin marcar opción)
    setPoints({ value }) { state.points = clampInt(value, 1, 1000, state.points); },
    nextQuestion() { if (!state.spinning && state.winnerIndex >= 0 && state.mode === 'preguntas') ask(state.winnerIndex); },
    clearWinner() { if (!state.spinning) { state.winner = null; state.winnerIndex = -1; clearQuestion(); applyPendingRemove(); } },
    clearHistory() { state.history = []; },
  };

  return { publicState, actions, ...kit.hooks };
}

module.exports = {
  id: 'ruleta',
  name: 'Ruleta',
  description: 'Gira y cae al azar: para sorteos o con categorías de preguntas y opciones.',
  order: 3,
  overlays,
  create,
};
