// Aplica la marca elegida (página de juegos → Marcas) a esta página: color, estilo de caja y tipografías.
// Lo cargan la página de juegos, los paneles, los overlays y las páginas de los celulares.
(function () {
  // Mezcla un color con negro (amt < 0) o con blanco (amt > 0)
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    return '#' + [n >> 16, (n >> 8) & 255, n & 255]
      .map((v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt).toString(16).padStart(2, '0')).join('');
  }
  // Texto blanco o negro sobre el color de marca, el que se lea mejor
  function onColor(hex) {
    const n = parseInt(hex.slice(1), 16);
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    return (1.05) / (L + 0.05) >= (L + 0.05) / 0.05 ? '#ffffff' : '#111318';
  }
  const fontName = (f) => (typeof f === 'string' && /^[\p{L}\p{N} ._-]{1,60}$/u.test(f) ? `"${f}"` : '');
  // el: dónde se aplica (por defecto, toda la página). Con un elemento (clase pl-scope) se tiñe solo esa parte,
  // como la vista previa de una marca que se está editando.
  window.applyBrand = function (brand, el) {
    if (!brand || !/^#[0-9a-f]{6}$/i.test(brand.color)) return;
    const root = el || document.documentElement;
    const scope = el ? '-' + (el.id || 'parte') : '';
    root.style.setProperty('--brand', brand.color);
    root.style.setProperty('--brand-dark', shade(brand.color, -0.3));
    root.style.setProperty('--brand-soft', shade(brand.color, 0.55));
    root.style.setProperty('--on-brand', onColor(brand.color));
    root.dataset.box = brand.box === 'clara' ? 'clara' : 'oscura';
    // Color de las cajas propio (si no, el del estilo): el texto y los acentos se ajustan para leerse encima
    const set = (k, v) => (v ? root.style.setProperty(k, v) : root.style.removeProperty(k));
    const custom = /^#[0-9a-f]{6}$/i.test(brand.boxColor || '') ? brand.boxColor : '';
    const lightBox = custom && onColor(custom) !== '#ffffff';
    set('--box', custom);
    set('--box-text', custom && onColor(custom));
    set('--brand-on-box', custom && (lightBox ? 'var(--brand-dark)' : 'var(--brand-soft)'));
    set('--ok-on-box', custom && (lightBox ? 'var(--ok-dark)' : 'var(--ok)'));
    set('--box-radius', { rectas: '3px', redondas: '26px' }[brand.corners] || '');
    // Tipografías: un archivo subido manda; si no, el nombre de una instalada; si no, las incluidas
    const face = (slot, file) => {
      const id = 'brand-face-' + slot + scope;
      let st = document.getElementById(id);
      if (!file || !/^\/uploads\/fuentes\/[a-z0-9-]+\.(ttf|otf|woff2?)$/.test(file)) { if (st) st.remove(); return ''; }
      if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
      const fam = 'PL Marca ' + slot + scope;
      st.textContent = `@font-face { font-family: "${fam}"; font-weight: 100 900; font-display: block; src: url("${file}"); }`;
      return `"${fam}"`;
    };
    const fd = face('Titulos', brand.fontDisplayFile) || fontName(brand.fontDisplay);
    const ft = face('Texto', brand.fontTextFile) || fontName(brand.fontText);
    set('--brand-font-display', fd);
    set('--brand-font-text', ft);
    root.dataset.brand = brand.id;
  };
  window.applyProgram = window.applyBrand; // nombre anterior, lo usan los paneles y overlays
  // Dice si una tipografía está instalada en ESTA PC: el texto mide distinto que con las genéricas de reemplazo
  window.hasFont = function (name) {
    const f = fontName(name);
    if (!f) return false;
    const ctx = document.createElement('canvas').getContext('2d');
    const w = (font) => { ctx.font = `40px ${font}`; return ctx.measureText('AÑ0mwil@Qg').width; };
    return ['monospace', 'serif', 'sans-serif'].some((g) => w(`${f}, ${g}`) !== w(g));
  };
  // Overlays con fondo de color liso (?fondo=0000ff), para grabar o para recortar por croma
  const fondo = new URLSearchParams(location.search).get('fondo');
  if (fondo && /^[0-9a-f]{6}$/i.test(fondo) && location.pathname.includes('/overlay/')) {
    const st = document.createElement('style');
    st.textContent = `html, body { background: #${fondo} !important; }`;
    document.head.appendChild(st);
  }
  // Modo prueba (sin licencia activada): los overlays llevan una marca de agua. Se revisa cada minuto,
  // así desaparece sola al activar la licencia sin recargar la página en el programa de salida.
  // La marca cubre TODO el cuadro en mosaico diagonal (no se puede sacar recortando el input) y cada
  // 20 s salta a otra posición (sin animación continua, para no gastar GPU en vMix).
  // La vista de edición (pestaña Ubicación) dibuja guías encima, así que no sirve como salida: ahí no va la marca.
  const isOverlay = location.pathname.includes('/overlay/') && !new URLSearchParams(location.search).has('editar');
  const WM_TILE = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="300">' +
    '<g transform="rotate(-22 280 150)" font-family="Arial Black,Arial,sans-serif" font-weight="900" text-anchor="middle">' +
    '<text x="280" y="140" font-size="34" fill="#fff" fill-opacity=".30" stroke="#000" stroke-opacity=".30" stroke-width="2" paint-order="stroke" letter-spacing="3">PLAYLAYER</text>' +
    '<text x="280" y="176" font-size="20" fill="#fff" fill-opacity=".30" stroke="#000" stroke-opacity=".30" stroke-width="2" paint-order="stroke" letter-spacing="4">VERSIÓN DE PRUEBA</text>' +
    '</g></svg>');
  let wmTimer = null, wmGuard = null;
  function watermark(on) {
    let el = document.getElementById('pl-prueba');
    if (!on) {
      if (el) el.remove();
      clearInterval(wmTimer); wmTimer = null;
      if (wmGuard) { wmGuard.disconnect(); wmGuard = null; }
      return;
    }
    if (el || !document.body) return;
    el = document.createElement('div');
    el.id = 'pl-prueba';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;inset:-25%;z-index:2147483647;pointer-events:none;' +
      `background:url("${WM_TILE}") repeat;background-size:29vw auto;`;
    const badge = document.createElement('div');
    badge.textContent = 'PLAYLAYER · VERSIÓN DE PRUEBA';
    badge.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);font:900 2.6vw/1 "PL Titulos",Arial,sans-serif;' +
      'letter-spacing:.06em;color:rgba(255,255,255,.55);text-shadow:0 0 .5vw rgba(0,0,0,.8);background:rgba(0,0,0,.28);padding:.8vw 1.4vw;border-radius:.6vw;white-space:nowrap';
    el.appendChild(badge);
    const move = () => {
      el.style.backgroundPosition = `${Math.round(Math.random() * 29)}vw ${Math.round(Math.random() * 16)}vw`;
      badge.style.left = `${30 + Math.round(Math.random() * 40)}%`;
      badge.style.top = `${30 + Math.round(Math.random() * 40)}%`;
    };
    move();
    document.body.appendChild(el);
    wmTimer = setInterval(move, 20000);
    // Si alguien la saca o la tapa desde la página, vuelve a ponerse arriba de todo.
    wmGuard = new MutationObserver(() => {
      const cur = document.getElementById('pl-prueba');
      if (!cur) { wmGuard.disconnect(); wmGuard = null; clearInterval(wmTimer); wmTimer = null; watermark(true); }
      else if (cur !== document.body.lastElementChild) document.body.appendChild(cur); // siempre la última capa
    });
    wmGuard.observe(document.body, { childList: true });
  }
  function load() {
    return fetch('/api/settings').then((r) => r.json()).then((s) => {
      window.applyBrand(s.current);
      if (isOverlay) {
        const show = () => watermark(s.licensed === false);
        if (document.body) show(); else addEventListener('DOMContentLoaded', show);
      }
    }).catch(() => {});
  }
  load();
  if (isOverlay) setInterval(load, 60000);
  // Links externos (tienda, cuenta, portfolio) desde la ventana de Playlayer en esta PC: se abren con el
  // navegador elegido (donde cada uno tiene su sesión iniciada), no con el Edge de la ventana.
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    window.openExternal = (href) => fetch('/api/abrir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: href }) })
      .then((r) => r.json()).then((r) => { if (!r.ok) window.open(href, '_blank', 'noopener'); })
      .catch(() => window.open(href, '_blank', 'noopener'));
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0) return;
      let u;
      try { u = new URL(a.href, location.href); } catch { return; }
      if (!/^https?:$/.test(u.protocol) || u.host === location.host) return;
      e.preventDefault();
      window.openExternal(u.href);
    });
  }
})();
