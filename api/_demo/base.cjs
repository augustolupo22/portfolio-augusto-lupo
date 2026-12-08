// Generado por stream-juegos/scripts/demo-web.js: no editar acá.
// Piezas comunes para la lógica de los juegos (games/<id>/game.js).

const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const clampInt = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : fallback);

// Todo lo que un juego necesita para sus overlays: qué input y canal de vMix usa cada uno,
// y las animaciones de entrada / salida que se disparan al ponerlos o sacarlos del aire.
//   const kit = overlayKit(overlays, saved);
//   publicState: { ..., vmixInputs: kit.vmixInputs, anim: kit.anim }
//   return { publicState, actions: { ...kit.actions, ...misAcciones }, ...kit.hooks };
// vMix 28 en adelante tiene 8 canales de overlay; las versiones viejas, 4.
const MAX_CHANNELS = 8;
const isChannel = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_CHANNELS;

function overlayKit(overlays, saved, { outMs = 450 } = {}) {
  const vmixInputs = {};
  const anim = {};
  const savedInputs = (saved && saved.vmixInputs) || {};
  overlays.forEach((o, i) => {
    const s = savedInputs[o.id] || {};
    vmixInputs[o.id] = {
      input: typeof s.input === 'string' ? s.input.slice(0, 100) : '',
      channel: isChannel(s.channel) ? s.channel : Math.min(MAX_CHANNELS, i + 1),
    };
    anim[o.id] = { seq: 0, type: 'in' };
  });
  function playAnim(target, type) {
    if (!own(anim, target)) return;
    anim[target] = { seq: anim[target].seq + 1, type: type === 'out' ? 'out' : 'in' };
  }
  return {
    vmixInputs,
    anim,
    playAnim,
    actions: {
      setVmixInputs({ inputs }) {
        for (const [k, target] of Object.entries(vmixInputs)) {
          const src = (inputs || {})[k];
          if (!src || typeof src !== 'object') continue;
          if (typeof src.input === 'string') target.input = src.input.slice(0, 100);
          if (isChannel(src.channel)) target.channel = src.channel;
        }
      },
      playAnim({ target, kind }) { playAnim(target, kind); },
    },
    hooks: {
      // Al entrar: la animación arranca junto con vMix. Al salir: primero la animación, después vMix lo saca.
      onOverlay(target, action) {
        playAnim(target, action);
        return action === 'out' ? outMs : 100;
      },
      overlayInput: (target) => (own(vmixInputs, target) ? vmixInputs[target] : null),
    },
  };
}

module.exports = { overlayKit, own, str, clampInt, MAX_CHANNELS, isChannel };
