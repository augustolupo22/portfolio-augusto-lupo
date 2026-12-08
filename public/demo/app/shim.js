// Generado por stream-juegos/scripts/demo-web.js: no editar acá.
// Demo web de Playlayer: adaptador que se carga primero en cada página copiada de la app.
// Las páginas son las mismas que en Playlayer; este archivo hace que hablen con la sala de la demo
// (/api/demo en Vercel) en lugar del servidor local, y recorta lo que la demo no incluye.
//   · Dirección: /demo/s/<SALA>/<juego>/control | /overlay/<pieza> | /jugar
//   · fetch('/api/...') y EventSource('/api/...') pasan por la sala (el tiempo real es por consulta periódica)
//   · Links internos ("/", "/<juego>/overlay/...") se mantienen dentro de la sala
(function () {
  const m = location.pathname.match(/^\/demo\/s\/([A-Z0-9]{6})(?=\/|$)/i);
  const SALA = m ? m[1].toUpperCase() : '';
  const BASE = '/demo/s/' + SALA;
  const ORIGIN = location.origin;
  const path = location.pathname;
  const isOverlay = path.includes('/overlay/');
  const isPlayer = /\/jugar\/?$/.test(path);
  const BUY = '/playlayer#comprar';
  window.PL_DEMO = { sala: SALA, base: BASE };

  const API = '/api/demo';
  const realFetch = window.fetch.bind(window);
  const RealES = window.EventSource;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
  const apiUrl = (p, extra) => `${API}?sala=${SALA}&p=${encodeURIComponent(p)}${extra ? '&' + extra : ''}`;

  // Cómo entran los celulares y cómo se suma la gráfica: siempre por internet, con la dirección de la sala
  const info = () => ({
    addresses: [], port: 443, demo: true, base: ORIGIN + BASE,
    note: 'En la demo, cada pieza va en su propia fuente de navegador (1920×1080) y se pone o saca del aire desde este panel. La versión completa suma el input único para todos los juegos, el control de los canales de overlay de vMix y la ubicación de cada pieza.',
    tunnel: { status: 'on', url: ORIGIN + BASE, installed: true },
  });

  // ---------- Fin de la demo ----------
  let expiresAt = 0, ended = false;
  const streams = new Set();
  function end() {
    if (ended) return;
    ended = true;
    streams.forEach((s) => s.close());
    const show = () => {
      const el = document.createElement('div');
      el.id = 'pl-demo-end';
      el.innerHTML = isOverlay
        ? '<div><b>Terminó la demo de Playlayer</b></div>'
        : `<div><b>Terminó la demo</b><p>La sala dura 20 minutos. Podés abrir otra desde la página de la demo o llevarte Playlayer completo: 10 juegos, tu marca y sin marca de agua.</p>
           ${isPlayer ? '' : `<p class="row"><a class="pl-d-btn primary" href="${BUY}" target="_top">Comprar Playlayer</a><a class="pl-d-btn" href="/demo" target="_top">Nueva demo</a></p>`}</div>`;
      document.body.appendChild(el);
    };
    if (document.body) show(); else addEventListener('DOMContentLoaded', show);
  }

  // ---------- fetch ----------
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input && input.url;
    if (typeof url !== 'string' || !url.startsWith('/api/')) return realFetch(input, init);
    const u = new URL(url, ORIGIN);
    const p = u.pathname.slice(4); // /games/<id>/state, /settings, ...
    const method = String((init && init.method) || 'GET').toUpperCase();
    if (p === '/info') return Promise.resolve(json(info()));
    if (p.startsWith('/tunnel/')) return Promise.resolve(json(info().tunnel));
    if (p === '/vmix/status') return Promise.resolve(json({ ok: false, error: 'en la demo, Playlayer no se conecta con tu vMix: cada pieza se pone y se saca desde este panel.' }));
    if (p === '/vmix/live') return Promise.resolve(json({ connected: false, recording: false }));
    if (p.startsWith('/layout') || p === '/abrir') return Promise.resolve(json({ ok: false }));
    if (p.startsWith('/licencia')) return Promise.resolve(json({ licensed: false }));
    if (/\/upload$/.test(p)) return Promise.resolve(json({ error: 'En la demo no se pueden subir imágenes.' }));
    const extra = u.search ? u.search.slice(1) : '';
    const res = realFetch(apiUrl(p, extra), { ...(init || {}), cache: 'no-store' });
    if (method === 'POST') res.then(() => streams.forEach((s) => s.soon())); // el cambio se ve enseguida en este panel
    return res.then((r) => { if (r.status === 410) end(); return r; });
  };

  // ---------- EventSource → consultas periódicas ----------
  // El servidor de la demo no mantiene conexiones abiertas: se pregunta cada ~0,6 s si hubo cambios
  // (una respuesta corta si no los hubo) y se reparten los mismos eventos que manda la app.
  const EVERY = isPlayer ? 800 : 600;
  function DemoES(url) {
    const u = new URL(url, ORIGIN);
    this.p = u.pathname.slice(4).replace(/\/events$/, '/poll');
    this.player = u.searchParams.get('player');
    this.listeners = {};
    this.onmessage = this.onopen = this.onerror = null;
    this.readyState = 0;
    this.v = -1; this.due = 0; this.last = {}; this.timer = 0; this.busy = false; this.closed = false;
    streams.add(this);
    setTimeout(() => this.tick(), 0);
  }
  DemoES.prototype.addEventListener = function (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); };
  DemoES.prototype.removeEventListener = function (t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); };
  DemoES.prototype.close = function () { this.closed = true; this.readyState = 2; clearTimeout(this.timer); streams.delete(this); };
  DemoES.prototype.emit = function (type, data) {
    const ev = { type, data: typeof data === 'string' ? data : JSON.stringify(data) };
    const on = this['on' + type];
    if (typeof on === 'function') on.call(this, ev);
    (this.listeners[type] || []).slice().forEach((f) => f.call(this, ev));
  };
  DemoES.prototype.soon = function () { clearTimeout(this.timer); this.timer = setTimeout(() => this.tick(), 120); };
  DemoES.prototype.tick = async function () {
    if (this.closed) return;
    if (this.busy) return this.soon();
    this.busy = true;
    const v = this.due && Date.now() >= this.due ? -1 : this.v; // algo programado (fin del giro, salida de una pieza): pedir todo
    try {
      const extra = `v=${v}` + (this.player !== null ? `&player=${encodeURIComponent(this.player)}` : '');
      const r = await realFetch(apiUrl(this.p, extra), { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (r.status === 410 || d.expired) { this.busy = false; end(); return; }
      if (!r.ok) throw new Error(d.error || 'error');
      if (this.readyState !== 1) { this.readyState = 1; this.emit('open', ''); this.emit('vmix', { connected: false, onAir: {} }); }
      if (!d.same) {
        this.v = d.v;
        this.due = d.dueIn != null ? Date.now() + d.dueIn : 0;
        if (d.exp) { expiresAt = Date.now() + d.expIn; }
        for (const [k, type] of [['theme', 'theme'], ['scene', 'scene'], ['state', 'message']]) {
          if (!(k in d) || (k === 'scene' && this.player !== null)) continue;
          const s = JSON.stringify(d[k]);
          if (s === this.last[k]) continue;
          this.last[k] = s;
          this.emit(type, s);
        }
      }
    } catch {
      this.readyState = 0;
      this.emit('error', '');
    }
    this.busy = false;
    if (!this.closed && !ended) this.timer = setTimeout(() => this.tick(), document.hidden ? 2500 : EVERY);
  };
  window.EventSource = function (url, opts) {
    if (typeof url === 'string' && url.startsWith('/api/')) return new DemoES(url);
    return new RealES(url, opts);
  };

  // ---------- Links internos: quedan dentro de la sala ----------
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0) return;
    const href = a.getAttribute('href');
    if (!href || !href.startsWith('/') || href.startsWith('//') || href.startsWith('/demo') || href.startsWith('/playlayer')) return;
    e.preventDefault();
    const to = BASE + (href === '/' ? '/' : href);
    if (a.target === '_blank') window.open(to, '_blank', 'noopener'); else location.href = to;
  }, true);

  // ---------- Lo que la demo no incluye y el cartel de la demo ----------
  const css = document.createElement('style');
  css.textContent = `
    .tabs [data-tab="layout"], .pl-menu [data-go="layout"], .pl-menu a[href^="/grabar"], .pl-menu a[href="/licencia"],
    .pl-menu a[href="/"], .conn-way:first-child, .conn-vmix, .join-lan, .join-lan + h2, [data-net="stop"], .join-net > p.msg:last-child { display: none !important; }
    .conn-ways { grid-template-columns: 1fr !important; }
    #pl-demo-bar { position: fixed; right: 14px; bottom: 14px; z-index: 2147483000; display: flex; gap: 10px; align-items: center;
      background: #111318; color: #fff; border: 1px solid rgba(255,255,255,.16); border-radius: 999px; padding: 6px 6px 6px 14px;
      font: 600 13px/1 system-ui, sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,.35); }
    #pl-demo-bar .t { opacity: .75; font-variant-numeric: tabular-nums; }
    #pl-demo-bar a, .pl-d-btn { color: #fff; text-decoration: none; background: rgba(255,255,255,.1); border-radius: 999px; padding: 8px 12px; font: 600 13px/1 system-ui, sans-serif; display: inline-block; }
    #pl-demo-bar a.primary, .pl-d-btn.primary { background: #2f5bff; }
    #pl-demo-end { position: fixed; inset: 0; z-index: 2147483600; display: grid; place-items: center; background: rgba(8,9,12,.86); color: #fff; font: 16px/1.5 system-ui, sans-serif; text-align: center; padding: 24px; }
    #pl-demo-end > div { max-width: 460px; }
    #pl-demo-end b { font-size: 28px; display: block; margin-bottom: 8px; }
    #pl-demo-end .row { display: flex; gap: 10px; justify-content: center; margin-top: 18px; }`;
  (document.head || document.documentElement).appendChild(css);

  if (!isOverlay && !isPlayer) {
    const bar = () => {
      const el = document.createElement('div');
      el.id = 'pl-demo-bar';
      el.innerHTML = `<span>DEMO · sala ${SALA}</span><span class="t"></span><a href="/demo/s/${SALA}/">Juegos</a><a class="primary" href="${BUY}" target="_blank">Comprar</a>`;
      document.body.appendChild(el);
      const t = el.querySelector('.t');
      setInterval(() => {
        if (!expiresAt) return;
        const s = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
        t.textContent = `quedan ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        if (s === 0) end();
      }, 1000);
    };
    if (document.body) bar(); else addEventListener('DOMContentLoaded', bar);
  }
})();
