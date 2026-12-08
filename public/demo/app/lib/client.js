// Cliente común de los juegos: conexión en tiempo real, panel del operador y overlays.
// Requiere /theme.js cargado antes.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (id) => document.getElementById(id);

  // ---------- Conexión con un juego ----------
  function GameClient(id) {
    const API = '/api/games/' + id;
    const stateFns = [], vmixFns = [], sceneFns = [];
    const G = {
      id, API, esc, state: null, vm: { connected: false, onAir: {} }, scene: { visible: {}, layout: {}, presets: [] },
      onScene(fn) { sceneFns.push(fn); },
      post: (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()),
      act: (type, extra = {}) => G.post(API + '/action', { ...extra, type }),
      onState(fn) { stateFns.push(fn); if (G.state) fn(G.state); },
      onVmix(fn) { vmixFns.push(fn); },
      async upload(file) {
        const r = await fetch(`${API}/upload?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
        return r.json();
      },
    };
    const es = new EventSource(API + '/events');
    es.onmessage = (e) => { G.state = JSON.parse(e.data); stateFns.forEach((f) => f(G.state)); };
    es.addEventListener('vmix', (e) => { G.vm = JSON.parse(e.data); vmixFns.forEach((f) => f(G.vm)); });
    es.addEventListener('theme', (e) => window.applyProgram && window.applyProgram(JSON.parse(e.data)));
    es.addEventListener('scene', (e) => { G.scene = JSON.parse(e.data); sceneFns.forEach((f) => f(G.scene)); });
    G.es = es;
    const conn = (ok) => { const el = $('conn'); if (el) { el.textContent = ok ? 'Conectado' : 'Sin conexión'; el.classList.toggle('ok', ok); } };
    es.onopen = () => conn(true);
    es.onerror = () => conn(false);
    return G;
  }

  // ---------- Cabecera y menú general de los paneles ----------
  // Arriba quedan solo las pestañas del juego; lo que es igual en todos los juegos (ubicación, conexión,
  // grabar, atajos, licencia) va en el menú de la derecha.
  function panelMenu(gameId) {
    const header = document.querySelector('header');
    if (!header || header.querySelector('.pl-menu-wrap')) return;
    const tabs = header.querySelector('.tabs');
    const home = header.querySelector('a[href="/"]');
    if (home) { home.className = 'pl-home'; home.removeAttribute('style'); home.title = 'Volver a los juegos'; home.innerHTML = '<span class="pl-logo"><i></i>playlayer</span>'; }
    const h1 = header.querySelector('h1');
    if (h1) h1.textContent = h1.textContent.replace(/\s*·\s*Control\s*$/, '');
    // La vista previa y la grabación pasan al menú
    const preview = header.querySelector('a[href*="/overlay/"]');
    const previewHref = preview ? preview.getAttribute('href') : `/${gameId}/overlay/completo?todas=1`;
    header.querySelectorAll('a[href*="/overlay/"], a[href^="/grabar"]').forEach((a) => a.remove());
    const inMenu = ['layout', 'vmix'];
    const tabBtn = (t) => tabs && tabs.querySelector(`[data-tab="${t}"]`);
    inMenu.forEach((t) => { const b = tabBtn(t); if (b) b.classList.add('in-menu'); });

    const wrap = document.createElement('div');
    wrap.className = 'pl-menu-wrap';
    wrap.innerHTML = `<button type="button" class="pl-menu-btn" aria-haspopup="true" aria-expanded="false"><span class="bars"></span><span class="lbl">Menú</span></button>
      <div class="pl-menu" role="menu">
        <div class="grp">Este juego</div>
        <button data-go="layout">Ubicación de la gráfica<small>Mover y escalar cada pieza sobre una vista 16:9</small></button>
        <button data-go="vmix">Conexión<small>vMix, OBS, Resolume y celulares</small></button>
        <a href="/grabar?juego=${gameId}" target="_blank">Grabar la gráfica<small>Un .mov con transparencia, para editar</small></a>
        <a href="${esc(previewHref)}" target="_blank">Vista previa<small>Todas las piezas juntas, en otra pestaña</small></a>
        <div class="sep"></div>
        <div class="grp">General</div>
        <label class="pl-brand">Marca al aire<small>Cambia la gráfica de todos los juegos</small><select></select></label>
        <button data-keys="1">Atajos de teclado<small>Cambiar las teclas de este panel</small></button>
        <a href="/licencia">Licencia<small>Activar, ver o liberar esta PC</small></a>
        <a href="/">Marcas y ajustes<small>Colores, tipografías y conexión de vMix</small></a>
      </div>`;
    header.appendChild(wrap);
    const btn = wrap.querySelector('.pl-menu-btn'), menu = wrap.querySelector('.pl-menu');
    const setOpen = (on) => { menu.classList.toggle('open', on); btn.setAttribute('aria-expanded', on); };
    btn.onclick = (e) => { e.stopPropagation(); const on = !menu.classList.contains('open'); setOpen(on); if (on) loadBrands(); };
    // Marca al aire: la misma para todos los juegos; se puede cambiar desde cualquier panel
    const brandSel = wrap.querySelector('.pl-brand select');
    const fillBrands = (st) => {
      brandSel.innerHTML = st.brands.map((b) => `<option value="${esc(b.id)}" ${b.id === st.brand ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
    };
    const loadBrands = () => fetch('/api/settings').then((r) => r.json()).then(fillBrands).catch(() => {});
    brandSel.onchange = () => fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: brandSel.value }) }).then((r) => r.json()).then(fillBrands);
    brandSel.onclick = (e) => e.stopPropagation();
    loadBrands();
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    // Muestra en el botón en qué sección del menú se está
    const names = { layout: 'Ubicación', vmix: 'Conexión' };
    const mark = () => {
      const cur = tabs && tabs.querySelector('button.on');
      const t = cur && cur.dataset.tab;
      wrap.querySelector('.lbl').innerHTML = inMenu.includes(t) ? `Menú · <span class="where">${names[t]}</span>` : 'Menú';
      menu.querySelectorAll('[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === t));
    };
    if (tabs) new MutationObserver(mark).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class'] });
    menu.onclick = (e) => {
      const it = e.target.closest('[data-go], [data-keys], a');
      if (!it) return;
      setOpen(false);
      if (it.dataset.go) { const b = tabBtn(it.dataset.go); if (b) b.click(); scrollTo(0, 0); }
      if (it.dataset.keys) { const k = document.getElementById('hkOpen'); if (k) k.click(); }
    };
    mark();
  }

  // ---------- Panel del operador ----------
  // Espera en la página: botones .tabs [data-tab] + <section id="tab-...">, y contenedores
  // #air (botones de aire), #vmix (pestaña vMix) y #airSummary (resumen en la cabecera).
  // overlays: [[id, nombre], ...]
  function initPanel(G, overlays) {
    // Un solo manejador para todas las pestañas (también las que se agregan después, como "Ubicación")
    const tabBar = document.querySelector('.tabs');
    if (tabBar) tabBar.onclick = (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      tabBar.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('main > section').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + b.dataset.tab));
    };
    // Pestaña "Ubicación": dónde va cada pieza (para el input único o cualquier input)
    const tabs = document.querySelector('.tabs');
    if (tabs && !document.getElementById('tab-layout')) {
      const btn = document.createElement('button');
      btn.dataset.tab = 'layout'; btn.textContent = 'Ubicación';
      tabs.insertBefore(btn, tabs.querySelector('[data-tab="vmix"]'));
      const cb = tabs.querySelector('[data-tab="vmix"]'); if (cb) cb.textContent = 'Conexión';
      const sec = document.createElement('section');
      sec.id = 'tab-layout';
      document.querySelector('main').appendChild(sec);
      layoutEditor(G.id, overlays, sec);
    }
    panelMenu(G.id);

    // Botones de aire y pestaña Conexión (comunes con Letra a Letra, que tiene su propio panel)
    const air = airPanel({ api: G.API, overlays, el: $('air'), inputOf: (k) => G.state && G.state.vmixInputs[k] });
    const conn = connectionTab($('vmix'), {
      gameId: G.id, overlays,
      inputOf: (k) => G.state && G.state.vmixInputs[k],
      setInput: (k, patch) => G.act('setVmixInputs', { inputs: { [k]: patch } }),
      onInfo: (info) => { G.info = info; if (G.onInfo) G.onInfo(info); },
    });
    G.onScene(air.scene); air.scene(G.scene);
    G.onVmix(air.vmix); air.vmix(G.vm);
    G.onState(() => { conn.update(); air.render(); });
  }

  // ---------- Botones "al aire" ----------
  // Cada pieza se pone o saca del aire desde acá: aparece o desaparece (con su animación) en su página,
  // sea el input único (/escena) o la página de la pieza, en vMix, OBS o Resolume. Si la pieza tiene un
  // input de vMix asignado (pestaña Conexión), además entra y sale de ese canal de overlay de vMix.
  // el: contenedor de las filas. Si root tiene botones [data-all] y #ovMsg se usan esos; si no, se agregan en el.
  function airPanel({ api, overlays, el, root, inputOf }) {
    let scene = { visible: {} }, vm = { connected: false, onAir: {} };
    const busy = {};
    const ownAll = !(root && root.querySelector('[data-all]'));
    el.innerHTML = overlays.map(([k, name]) => `<div class="ovrow"><b>${esc(name)}</b>
      <button class="air off" data-air="${k}"><i class="dot"></i><span class="st"></span><span class="do"></span></button>
      <span class="msg">Probar animación:</span>
      <button class="b small" data-anim="${k}" data-kind="in" title="Reproduce la animación sin cambiar lo que está al aire">▶ entrada</button>
      <button class="b small" data-anim="${k}" data-kind="out" title="Reproduce la animación sin cambiar lo que está al aire">▶ salida</button></div>`).join('') +
      (ownAll ? `<div class="row"><button class="b primary" data-all="in">Todo al aire</button><button class="b" data-all="out">Sacar todo</button><span class="msg err" id="ovMsg"></span></div>` : '');
    const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const isOn = (k) => !!scene.visible[k];
    function render() {
      const names = [];
      for (const [k, name] of overlays) {
        const b = el.querySelector(`[data-air="${k}"]`);
        const on = isOn(k);
        if (on) names.push(name);
        const cfg = inputOf(k);
        b.className = 'air ' + (busy[k] ? 'busy ' : '') + (on ? 'on' : 'off');
        b.disabled = !!busy[k];
        b.querySelector('.st').textContent = busy[k] ? '…' : on ? 'AL AIRE' : 'FUERA DEL AIRE';
        b.querySelector('.do').textContent = on ? 'SACAR DEL AIRE' : 'PONER AL AIRE';
        b.title = cfg && cfg.input ? (vm.connected ? `También entra y sale del canal de overlay ${cfg.channel} de vMix` : 'vMix no responde: la pieza se muestra u oculta solo en su página') : '';
      }
      const sum = $('airSummary');
      if (sum) { sum.textContent = names.length ? 'AL AIRE: ' + names.join(' + ') : 'Nada al aire'; sum.className = names.length ? 'on' : ''; }
    }
    async function go(targets, action) {
      const errors = [];
      await Promise.all(targets.map(async (t) => {
        busy[t] = true; render();
        try {
          const r = await post(api + '/show', { target: t, action });
          if (!r.ok) errors.push(`${t}: ${r.error}`);
        } catch { errors.push(`${t}: sin conexión con la app`); }
        busy[t] = false; render();
      }));
      const m = $('ovMsg');
      if (m) { m.textContent = errors.join(' · '); m.className = 'msg err'; }
    }
    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.air) go([b.dataset.air], isOn(b.dataset.air) ? 'out' : 'in');
      else if (b.dataset.all) go(overlays.map((o) => o[0]), b.dataset.all);
      else if (b.dataset.anim) post(api + '/action', { type: 'playAnim', target: b.dataset.anim, kind: b.dataset.kind });
    };
    el.addEventListener('click', onClick);
    if (!ownAll) root.querySelectorAll('[data-all]').forEach((b) => b.addEventListener('click', onClick));
    render();
    return { scene(s) { scene = s; render(); }, vmix(v) { vm = v; render(); }, render };
  }

  // ---------- Pestaña "Conexión" ----------
  // Cómo sumar la gráfica a vMix, OBS o Resolume (son instrucciones, no un ajuste), las direcciones
  // para copiar y, opcional para vMix, el input y el canal de overlay de cada pieza.
  const SOFTWARE = {
    vmix: {
      name: 'vMix',
      single: ['<b>Add Input → Web Browser</b>, pegá la dirección y elegí 1920×1080.', 'Ponelo en un <b>canal de overlay</b> (por ejemplo, el 1) y dejalo siempre al aire.', 'Desde este panel ponés y sacás cada pieza, con su animación.'],
      pieces: ['Un <b>Web Browser</b> de 1920×1080 por cada dirección.', 'Cada uno en su canal de overlay o capa, siempre al aire: las piezas aparecen y desaparecen desde este panel.'],
    },
    obs: {
      name: 'OBS',
      single: ['En la escena: <b>Fuentes → + → Navegador</b>.', 'Pegá la dirección, ancho <b>1920</b> y alto <b>1080</b>. El fondo ya es transparente.', 'Destildá <i>Apagar la fuente cuando no sea visible</i> y <i>Actualizar el navegador cuando la escena se active</i>.', 'Dejala arriba de la cámara en la lista de fuentes.'],
      pieces: ['Una fuente <b>Navegador</b> de 1920×1080 por cada dirección.', 'Así podés moverlas, recortarlas o ponerlas en escenas distintas.', 'Desde este panel ponés y sacás cada pieza, con su animación.'],
    },
    resolume: {
      name: 'Resolume',
      single: ['Resolume no abre páginas web: la gráfica le llega por <b>NDI</b> o <b>Spout</b>, con transparencia.', 'Abrí la dirección en OBS (fuente Navegador, 1920×1080) y mandala por NDI con el plugin gratuito <b>DistroAV</b> (filtro <i>NDI Dedicated Output</i> en la fuente). También sirve vMix con una salida NDI de ese input.', 'En Resolume: <b>Sources → NDI</b> y arrastrá la fuente a una capa arriba del video.', 'Otra opción: un navegador con salida Spout (por ejemplo, SpoutBrowser) y en Resolume <b>Sources → Spout</b>.'],
      pieces: ['Igual que con una sola: cada dirección en una fuente Navegador de OBS, con su propia salida NDI.', 'En Resolume, cada fuente NDI en su capa.'],
    },
  };
  const CONN_CSS = `.seg { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
    .seg button { border-radius: 0; border: 0; background: transparent; color: var(--text-2); }
    .seg button.on { background: var(--ui-accent, var(--brand)); color: var(--ui-on-accent, var(--on-brand)); }
    .conn-ways { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; }
    @media (max-width: 900px) { .conn-ways { grid-template-columns: 1fr; } }
    .conn-way { border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; background: var(--bg); }
    .conn-way h3 { margin: 0 0 4px; font-size: 16px; font-family: var(--font-display); }
    .conn-way .tag { font: 600 11px var(--font); text-transform: uppercase; letter-spacing: .5px; color: var(--ui-on-accent, var(--on-brand)); background: var(--ui-accent, var(--brand)); border-radius: 4px; padding: 2px 8px; vertical-align: 2px; margin-left: 4px; }
    .conn-url { display: flex; gap: 8px; align-items: center; margin: 4px 0; }
    .conn-url code { flex: 1; background: var(--panel); }
    .conn-piece { margin: 8px 0 2px; }
    .conn-steps { margin: 12px 0 0; padding-left: 20px; color: var(--text-2); line-height: 1.5; }
    .conn-steps li { margin: 4px 0; }
    .conn-note { margin: 14px 0 0; }`;
  function connectionTab(el, { gameId, overlays, inputOf, setInput, onInfo }) {
    if (!document.getElementById('conn-css')) { const st = document.createElement('style'); st.id = 'conn-css'; st.textContent = CONN_CSS; document.head.appendChild(st); }
    let soft = 'vmix';
    try { soft = localStorage.getItem('pl-software') || 'vmix'; } catch {}
    if (!SOFTWARE[soft]) soft = 'vmix';
    el.innerHTML = `<div class="card"><h2>Sumá la gráfica a tu programa <span>· vMix, OBS o Resolume</span></h2>
        <div class="seg conn-soft">${Object.entries(SOFTWARE).map(([k, s]) => `<button class="b" data-soft="${k}">${s.name}</button>`).join('')}</div>
        <div class="conn-ways">
          <div class="conn-way"><h3>Un solo input <span class="tag">recomendado</span></h3>
            <p class="msg">Una sola página para todos los juegos: muestra el juego que tenga piezas al aire. Es lo que menos consume.</p>
            <div data-urls="single"></div><ol class="conn-steps" data-steps="single"></ol></div>
          <div class="conn-way"><h3>Cada pieza por separado</h3>
            <p class="msg">Una página por pieza, para ubicarlas o tratarlas por separado en tu programa.</p>
            <div data-urls="pieces"></div><ol class="conn-steps" data-steps="pieces"></ol></div>
        </div>
        <p class="msg conn-note"></p>
      </div>
      <div class="card conn-vmix"><h2>vMix: canales de overlay <span>· opcional</span></h2>
        <p class="msg">Si le asignás a una pieza su input de vMix, el botón <b>al aire</b> también la entra y la saca de ese canal de overlay con la transición de vMix, y lo que hagas desde vMix se refleja acá. Sin asignar, todo se maneja desde este panel.</p>
        <div class="row"><label>IP de vMix <input type="text" class="vm-host" placeholder="127.0.0.1"></label>
          <label>Puerto <input type="number" class="vm-port" min="1" max="65535"></label>
          <button class="b primary vm-test">Guardar y probar</button><span class="msg vm-msg"></span></div>
        <p class="msg" style="margin:0 0 8px">En vMix tiene que estar activado <b>Settings → Web Controller</b> (puerto 8088 por defecto).</p>
        ${overlays.map(([k, name]) => `<div class="row"><b style="width:110px">${esc(name)}</b>
          <label>Input <select data-vm-input="${k}"><option value="">— sin asignar —</option></select></label>
          <label>Canal <select data-vm-channel="${k}"></select></label></div>`).join('')}
      </div>`;
    const q = (s) => el.querySelector(s);
    let info = null;
    // Canales de overlay: vMix 28 en adelante trae 8 (las versiones viejas, 4). Se ajusta a lo que informa vMix.
    let channels = 8;
    function fillChannels() {
      el.querySelectorAll('[data-vm-channel]').forEach((sel) => {
        const keep = Number(sel.value) || (inputOf(sel.dataset.vmChannel) || {}).channel || 1;
        sel.innerHTML = '';
        for (let n = 1; n <= Math.max(channels, keep); n++) sel.add(new Option(n > channels ? n + ' (no está en tu vMix)' : String(n), String(n)));
        sel.value = String(keep);
      });
    }
    fillChannels();
    const urlRow = (url) => `<div class="conn-url"><code>${esc(url)}</code><button class="b small" data-copy="${esc(url)}">Copiar</button></div>`;
    function render() {
      el.querySelectorAll('[data-soft]').forEach((b) => b.classList.toggle('on', b.dataset.soft === soft));
      const s = SOFTWARE[soft];
      for (const k of ['single', 'pieces']) q(`[data-steps="${k}"]`).innerHTML = s[k].map((t) => `<li>${t}</li>`).join('');
      q('.conn-vmix').style.display = soft === 'vmix' ? '' : 'none';
      if (!info) return;
      const host = info.addresses[0] || 'localhost', base = info.base || `http://${host}:${info.port}`;
      q('[data-urls="single"]').innerHTML = urlRow(`${base}/escena`);
      q('[data-urls="pieces"]').innerHTML = overlays.map(([k, name]) => `<p class="msg conn-piece">${esc(name)}</p>${urlRow(`${base}/${gameId}/overlay/${k}`)}`).join('');
      q('.conn-note').innerHTML = `Si el programa corre en esta misma PC podés usar <code>localhost</code> en lugar de <code>${esc(host)}</code>.` +
        (info.addresses.length > 1 ? ` Esta PC está en varias redes (${info.addresses.map(esc).join(', ')}): usá la de la red de la PC del programa.` : '') +
        ' La posición y el tamaño de cada pieza se ajustan en la pestaña <b>Ubicación</b> y valen para todas las formas.';
      if (info.note) q('.conn-note').textContent = info.note;
    }
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.soft) { soft = b.dataset.soft; try { localStorage.setItem('pl-software', soft); } catch {} render(); }
      else if (b.dataset.copy) {
        try { await navigator.clipboard.writeText(b.dataset.copy); } catch {
          const t = document.createElement('textarea'); t.value = b.dataset.copy; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
        }
        b.textContent = 'Copiada ✓'; setTimeout(() => { b.textContent = 'Copiar'; }, 1500);
      } else if (b.classList.contains('vm-test')) test();
    });
    const vmMsg = (t, cls) => { q('.vm-msg').textContent = t; q('.vm-msg').className = 'msg vm-msg ' + (cls || ''); };
    async function test() {
      await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vmix: { host: q('.vm-host').value.trim(), port: Number(q('.vm-port').value) } }) });
      vmMsg('Probando…');
      const r = await (await fetch('/api/vmix/status')).json();
      if (!r.ok) return vmMsg('No se pudo conectar: ' + r.error, 'err');
      vmMsg(`Conectado a vMix ${r.version} · ${r.inputs.length} inputs · ${r.overlays || 4} canales de overlay`, 'ok');
      if (r.overlays) { channels = r.overlays; fillChannels(); }
      for (const [k] of overlays) {
        const sel = q(`[data-vm-input="${k}"]`), keep = (inputOf(k) || {}).input || '';
        sel.innerHTML = '<option value="">— sin asignar —</option>';
        r.inputs.forEach((i) => sel.add(new Option(`${i.number}. ${i.title} (${i.type})`, i.key)));
        sel.value = keep;
      }
    }
    el.addEventListener('change', (e) => {
      const k1 = e.target.dataset.vmInput, k2 = e.target.dataset.vmChannel;
      if (k1) setInput(k1, { input: e.target.value });
      if (k2) setInput(k2, { channel: Number(e.target.value) });
    });
    const setVal = (s, v) => { if (document.activeElement !== s) s.value = v; };
    function update() {
      for (const [k] of overlays) {
        const cfg = inputOf(k);
        if (!cfg) continue;
        const sel = q(`[data-vm-input="${k}"]`);
        if (cfg.input && ![...sel.options].some((o) => o.value === cfg.input)) sel.add(new Option('Input guardado (' + cfg.input.slice(0, 8) + '…)', cfg.input));
        setVal(sel, cfg.input || ''); setVal(q(`[data-vm-channel="${k}"]`), cfg.channel);
      }
    }
    fetch('/api/settings').then((r) => r.json()).then((st) => { q('.vm-host').value = st.vmix.host; q('.vm-port').value = st.vmix.port; test(); });
    fetch('/api/info').then((r) => r.json()).then((i) => { info = i; render(); if (onInfo) onInfo(i); });
    render();
    return { update };
  }

  // Atajos de teclado del panel: { 'a': fn, ' ': fn }. No actúan mientras se escribe en un campo.
  // Atajos del panel: hotkeys({ tecla: fn, '*': fn }, { game, labels: { tecla: 'Qué hace' } }).
  // Las teclas con etiqueta se pueden reasignar desde el botón "Atajos" (se guardan en este navegador,
  // o sea, por operador). '*' recibe cualquier otra tecla (por ejemplo, letras en Ahorcado).
  const KEY_NAMES = { ' ': 'Espacio', enter: 'Enter', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', '-': '−', '+': '+', backspace: 'Borrar', delete: 'Supr' };
  const keyName = (k) => KEY_NAMES[k] || (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));
  const NOT_ASSIGNABLE = new Set(['escape', 'tab', 'shift', 'control', 'alt', 'meta', 'capslock', 'contextmenu', 'f5', 'f11', 'f12']);
  function hotkeys(map, opts = {}) {
    const game = opts.game || (location.pathname.split('/').filter(Boolean)[0] || 'panel');
    const labels = opts.labels || {};
    const store = 'pl-keys:' + game;
    let custom = {};
    try { custom = JSON.parse(localStorage.getItem(store) || '{}') || {}; } catch {}
    const bound = (def) => custom[def] || def;
    // tecla apretada → tecla por defecto de la acción (solo las acciones con etiqueta se reasignan)
    const lookup = () => {
      const m = {};
      for (const def of Object.keys(map)) if (def !== '*') m[labels[def] ? bound(def) : def] = def;
      return m;
    };
    let table = lookup();
    // Los <kbd> de los botones muestran la tecla actual. Los botones que se vuelven a dibujar traen
    // la tecla de fábrica, así que se repintan solos cuando cambia la página.
    const byName = {};
    for (const def of Object.keys(labels)) byName[keyName(def)] = def;
    let painting = false;
    const paintKbds = () => {
      painting = true;
      document.querySelectorAll('kbd').forEach((k) => {
        if (k.closest('.hk-back')) return;
        const def = k.dataset.hk || byName[k.textContent.trim()];
        if (!def) return;
        k.dataset.hk = def;
        const t = keyName(bound(def));
        if (k.textContent !== t) k.textContent = t;
      });
      painting = false;
    };
    paintKbds();
    let queued = false;
    new MutationObserver(() => {
      if (painting || queued || !Object.keys(custom).length) return;
      queued = true;
      queueMicrotask(() => { queued = false; paintKbds(); });
    }).observe(document.body, { childList: true, subtree: true });
    const save = () => { try { localStorage.setItem(store, JSON.stringify(custom)); } catch {} table = lookup(); paintKbds(); };

    let capturing = null; // mientras se elige una tecla nueva, el panel no reacciona
    addEventListener('keydown', (e) => {
      if (capturing || document.querySelector('.hk-back')) return; // con la ventana de atajos abierta, nada sale al aire
      if (e.target.matches('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const tab = document.getElementById('tab-game');
      if (tab && !tab.classList.contains('on')) return;
      const def = table[e.key.toLowerCase()];
      const fn = def ? map[def] : map['*'];
      if (!fn) return;
      if (def) e.preventDefault();
      if (document.activeElement) document.activeElement.blur();
      fn(e);
    });

    if (!Object.keys(labels).length) return;
    // Botón "Atajos" en la barra de pestañas y su ventana
    const bar = document.querySelector('.tabs');
    if (!bar || document.getElementById('hkOpen')) return;
    if (!document.getElementById('hk-css')) {
      const st = document.createElement('style'); st.id = 'hk-css';
      st.textContent = `#hkOpen{margin-left:auto}
.hk-back{position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;z-index:50}
.hk-box{background:var(--panel,#16161a);border:1px solid var(--line,#2a2a31);border-radius:12px;padding:20px 22px;width:min(460px,92vw);max-height:86vh;overflow:auto}
.hk-box h2{margin:0 0 4px;font-size:18px}.hk-box .msg{margin:0 0 14px}
.hk-row{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--line,#2a2a31)}
.hk-row span{flex:1}.hk-row button{min-width:92px}
.hk-row.clash span{color:var(--bad,#ff5a5f)}.hk-row button.wait{outline:2px solid var(--accent,#c6ff3d)}
.hk-foot{display:flex;gap:8px;justify-content:space-between;margin-top:14px}`;
      document.head.appendChild(st);
    }
    const open = document.createElement('button');
    open.id = 'hkOpen'; open.type = 'button'; open.textContent = 'Atajos';
    open.title = 'Cambiar las teclas de este panel';
    bar.appendChild(open);
    open.addEventListener('click', (e) => { e.stopPropagation(); showEditor(); });

    function showEditor() {
      const back = document.createElement('div'); back.className = 'hk-back';
      back.innerHTML = `<div class="hk-box" role="dialog" aria-label="Atajos de teclado">
        <h2>Atajos de teclado</h2>
        <p class="msg">Tocá una tecla y después apretá la nueva. Se guardan en este navegador.</p>
        <div class="hk-list"></div><p class="msg hk-msg"></p>
        <div class="hk-foot"><button class="b" data-hk="reset">Restaurar valores por defecto</button><button class="b primary" data-hk="close">Listo</button></div></div>`;
      document.body.appendChild(back);
      const list = back.querySelector('.hk-list'), msg = back.querySelector('.hk-msg');
      const render = () => {
        const count = {};
        for (const def of Object.keys(labels)) count[bound(def)] = (count[bound(def)] || 0) + 1;
        list.innerHTML = Object.keys(labels).map((def) => `<div class="hk-row${count[bound(def)] > 1 ? ' clash' : ''}">
          <span>${esc(labels[def])}</span><button class="b" data-def="${esc(def)}">${esc(keyName(bound(def)))}</button></div>`).join('');
      };
      const close = () => { capturing = null; removeEventListener('keydown', onKey, true); back.remove(); };
      function onKey(e) {
        if (!capturing) { if (e.key === 'Escape') close(); return; }
        e.preventDefault(); e.stopPropagation();
        const k = e.key.toLowerCase();
        const btn = list.querySelector(`[data-def="${CSS.escape(capturing)}"]`);
        if (k === 'escape') { capturing = null; msg.textContent = ''; render(); return; }
        if (NOT_ASSIGNABLE.has(k) || e.ctrlKey || e.metaKey || e.altKey) { msg.textContent = `${keyName(k)} no se puede usar. Elegí otra tecla.`; msg.className = 'msg hk-msg err'; return; }
        const other = Object.keys(labels).find((d) => d !== capturing && bound(d) === k);
        if (other) { msg.textContent = `${keyName(k)} ya la usa "${labels[other]}". Cambiá primero esa o elegí otra tecla.`; msg.className = 'msg hk-msg err'; if (btn) btn.classList.add('wait'); return; }
        if (map['*'] && /^[a-zñ0-9]$/i.test(k) && !Object.keys(map).includes(k)) msg.textContent = `Listo. Ojo: en este juego ${keyName(k)} también se usa para escribir letras; el atajo tiene prioridad.`;
        else msg.textContent = 'Guardado.';
        msg.className = 'msg hk-msg ok';
        if (k === capturing) delete custom[capturing]; else custom[capturing] = k;
        capturing = null; save(); render();
      }
      addEventListener('keydown', onKey, true);
      back.addEventListener('click', (e) => {
        if (e.target === back) return close();
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.hk === 'close') return close();
        if (b.dataset.hk === 'reset') { custom = {}; save(); render(); msg.textContent = 'Volvieron las teclas de fábrica.'; msg.className = 'msg hk-msg ok'; return; }
        if (b.dataset.def) { capturing = b.dataset.def; render(); const nb = list.querySelector(`[data-def="${CSS.escape(capturing)}"]`); nb.textContent = 'Apretá una tecla…'; nb.classList.add('wait'); msg.textContent = 'Esc para cancelar.'; msg.className = 'msg hk-msg'; }
      });
      render();
    }
  }

  // ---------- Overlay ----------
  // Espera <div id="stage"> con elementos [data-piece="<id del overlay>"]. Cada URL
  // /<juego>/overlay/<pieza> muestra solo esa pieza; /overlay/completo muestra todas.
  const HOLD_AFTER_OUT = 1500; // tras salir, la pieza queda oculta mientras vMix la saca
  function initOverlay(id, render) {
    const stage = $('stage');
    const fit = () => { stage.style.transform = `scale(${Math.min(innerWidth / 1920, innerHeight / 1080)})`; };
    addEventListener('resize', fit); fit();
    const pieces = [...document.querySelectorAll('[data-piece]')];
    const last = location.pathname.split('/').filter(Boolean).pop();
    const view = pieces.some((p) => p.dataset.piece === last) ? last : 'completo';
    pieces.forEach((p) => { if (view !== 'completo' && p.dataset.piece !== view) p.style.display = 'none'; });
    const seen = {}, timeouts = new Map();
    function play(el, type) {
      el.classList.remove('anim-in', 'anim-out');
      void el.offsetWidth;
      el.classList.add(type === 'out' ? 'anim-out' : 'anim-in');
      clearTimeout(timeouts.get(el));
      timeouts.set(el, setTimeout(() => el.classList.remove('anim-in', 'anim-out'), type === 'out' ? 450 + HOLD_AFTER_OUT : 800));
    }
    const G = GameClient(id);
    G.view = view;
    sceneLayer(id, G.es);
    G.onState((s) => {
      render(s, view);
      const keys = new Set(pieces.map((p) => p.dataset.piece));
      for (const k of keys) {
        const a = s.anim[k];
        if (!a) continue;
        const first = seen[k] === undefined;
        if (!first && seen[k] === a.seq) continue;
        seen[k] = a.seq;
        pieces.filter((p) => p.dataset.piece === k).forEach((p) => play(p, first ? 'in' : a.type)); // al cargar la página siempre entra
      }
    });
    return G;
  }

  // ---------- Input único y ubicación de las piezas ----------
  // Envuelve cada pieza ([data-piece]) del overlay en una capa del tamaño del lienzo, para:
  //  · correrla y escalarla según la ubicación guardada (pestaña "Ubicación" del panel);
  //  · mostrarla u ocultarla según lo que se pone al aire desde el panel (salvo ?todas=1 o al editar);
  //  · con ?editar=1, poder arrastrarla con el mouse (rueda del mouse = tamaño).
  function sceneLayer(id, es) {
    const params = new URLSearchParams(location.search);
    // Las piezas se ven solo mientras están al aire (botones del panel), salvo al editar o con ?todas=1
    const edit = params.has('editar'), single = !edit && !params.has('todas');
    const stage = $('stage');
    const st = document.createElement('style');
    st.textContent = `.pw { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; pointer-events: none; }
      .pw.hide { visibility: hidden; }
      .editing [data-piece] { pointer-events: auto; cursor: move; outline: 3px dashed rgba(0, 220, 255, .9); outline-offset: 6px; }
      .editing [data-piece]:hover { outline-color: #fff; }
      .editing .gone, .editing .off { opacity: 1 !important; transform: none !important; }`;
    document.head.appendChild(st);
    if (edit) document.body.classList.add('editing');
    const wraps = [...stage.querySelectorAll('[data-piece]')].map((p) => {
      const w = document.createElement('div');
      w.className = 'pw';
      p.parentNode.insertBefore(w, p);
      w.appendChild(p);
      return { w, p, id: p.dataset.piece };
    });
    let layout = {}, visible = {};
    const get = (k) => ({ x: 0, y: 0, s: 1, ...(layout[k] || {}) });
    function apply() {
      for (const { w, p, id: k } of wraps) {
        const l = get(k);
        if (p.offsetParent) w.style.transformOrigin = `${p.offsetLeft + p.offsetWidth / 2}px ${p.offsetTop + p.offsetHeight / 2}px`;
        w.style.transform = l.x || l.y || l.s !== 1 ? `translate(${l.x}px, ${l.y}px) scale(${l.s})` : '';
        w.classList.toggle('hide', single && !edit && !visible[k]);
      }
    }
    if (window.ResizeObserver) { const ro = new ResizeObserver(apply); wraps.forEach(({ p }) => ro.observe(p)); }
    es.addEventListener('scene', (e) => { const d = JSON.parse(e.data); layout = d.layout || {}; visible = d.visible || {}; apply(); });
    apply();
    if (!edit) return;
    // ----- Edición: arrastrar con guías y snap, flechas, escala con la esquina o la rueda -----
    // Guías en coordenadas de la salida (1920×1080): centro, tercios y márgenes seguros (5 % acción, 10 % títulos).
    const GX = [0, 96, 192, 640, 960, 1280, 1728, 1824, 1920], GY = [0, 54, 108, 360, 540, 720, 972, 1026, 1080];
    const SNAP = 14; // px de la salida
    const ed = document.createElement('style');
    ed.textContent = `.ed-guides { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; pointer-events: none; z-index: 2147483000; }
      .ed-guides i { position: absolute; background: rgba(255,255,255,.16); }
      .ed-guides i.v { top: 0; bottom: 0; width: 2px; margin-left: -1px; } .ed-guides i.h { left: 0; right: 0; height: 2px; margin-top: -1px; }
      .ed-guides i.c { background: rgba(255,255,255,.32); } .ed-guides i.hit { background: #c6ff3d; box-shadow: 0 0 6px #c6ff3d; }
      .ed-guides b { position: absolute; border: 2px dashed rgba(255,255,255,.14); }
      .ed-guides.off { display: none; }
      .editing [data-piece].sel { outline: 3px solid #c6ff3d; outline-offset: 6px; }
      .ed-handle { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; background: #c6ff3d; border: 3px solid #0b0b0d; border-radius: 4px; cursor: nwse-resize; z-index: 2147483001; display: none; }`;
    document.head.appendChild(ed);
    const guides = document.createElement('div');
    guides.className = 'ed-guides';
    guides.innerHTML = GX.slice(1, -1).map((x) => `<i class="v${x === 960 ? ' c' : ''}" data-gx="${x}" style="left:${x}px"></i>`).join('') +
      GY.slice(1, -1).map((y) => `<i class="h${y === 540 ? ' c' : ''}" data-gy="${y}" style="top:${y}px"></i>`).join('') +
      '<b style="left:96px;top:54px;right:96px;bottom:54px"></b><b style="left:192px;top:108px;right:192px;bottom:108px"></b>';
    stage.appendChild(guides);
    // los márgenes y tercios no se marcan como guía dibujada, pero el snap también va a los bordes del cuadro
    const handle = document.createElement('div');
    handle.className = 'ed-handle';
    stage.appendChild(handle);

    const tell = (msg) => { try { parent.postMessage({ plEditor: true, ...msg }, location.origin); } catch {} };
    const save = (k) => fetch('/api/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: id, piece: k, ...get(k) }) });
    const zoom = () => stage.getBoundingClientRect().width / 1920;
    // caja de la pieza en coordenadas de la salida, tal como se ve ahora
    const boxOf = (p) => {
      const r = p.getBoundingClientRect(), s = stage.getBoundingClientRect(), z = zoom();
      return { x: (r.left - s.left) / z, y: (r.top - s.top) / z, w: r.width / z, h: r.height / z };
    };
    let sel = null, drag = null, scaling = null, wheelTimer = null, snapOn = true;
    // una pieza puede tener más de un elemento (p. ej. el reloj en tarjeta o en pestaña): se usa el que se ve
    const wrapOf = (k) => { const all = wraps.filter((w) => w.id === k); return all.find((w) => w.p.getBoundingClientRect().width > 0) || all[0]; };
    function select(k) {
      sel = k;
      for (const w of wraps) w.p.classList.toggle('sel', w.id === k);
      placeHandle();
      const l = get(k);
      tell({ type: 'select', piece: k, x: l.x, y: l.y, s: l.s });
    }
    function placeHandle() {
      const w = sel && wrapOf(sel);
      if (!w) { handle.style.display = 'none'; return; }
      const b = boxOf(w.p);
      handle.style.display = 'block';
      handle.style.left = (b.x + b.w + 6) + 'px';
      handle.style.top = (b.y + b.h + 6) + 'px';
    }
    const clearHits = () => guides.querySelectorAll('.hit').forEach((g) => g.classList.remove('hit'));
    // Busca la guía más cercana a algún borde o al centro de la caja; devuelve el corrimiento
    function snapAxis(start, size, targets, attr) {
      let best = null;
      for (const t of targets) for (const edge of [start, start + size / 2, start + size]) {
        const d = t - edge;
        if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t };
      }
      if (best) { const g = guides.querySelector(`[${attr}="${best.t}"]`); if (g) g.classList.add('hit'); }
      return best ? best.d : 0;
    }
    function moveTo(k, x, y, withSnap) {
      const w = wrapOf(k), l = get(k);
      let nx = Math.round(x), ny = Math.round(y);
      clearHits();
      if (withSnap && snapOn) {
        const b = boxOf(w.p); // caja con la posición actual: se corre lo que cambie x/y
        nx += Math.round(snapAxis(b.x + (nx - l.x), b.w, GX, 'data-gx'));
        ny += Math.round(snapAxis(b.y + (ny - l.y), b.h, GY, 'data-gy'));
      }
      layout[k] = { ...l, x: nx, y: ny };
      apply(); placeHandle();
      tell({ type: 'select', piece: k, ...layout[k] });
    }
    function scaleTo(k, s) {
      layout[k] = { ...get(k), s: Math.min(2.5, Math.max(0.3, +s.toFixed(3))) };
      apply(); placeHandle();
      tell({ type: 'select', piece: k, ...layout[k] });
    }
    for (const { p, id: k } of wraps) {
      p.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.focus(); // así las flechas y + / − llegan a la vista previa y no al panel
        p.setPointerCapture(e.pointerId);
        select(k);
        drag = { k, l: get(k), x: e.clientX, y: e.clientY, z: zoom() };
      });
      p.addEventListener('wheel', (e) => {
        e.preventDefault();
        select(k);
        scaleTo(k, get(k).s * (e.deltaY < 0 ? 1.04 : 1 / 1.04));
        clearTimeout(wheelTimer); wheelTimer = setTimeout(() => save(k), 250);
      }, { passive: false });
    }
    // Esquina: escala con proporción fija (la pieza crece desde su centro)
    handle.addEventListener('pointerdown', (e) => {
      if (!sel) return;
      e.preventDefault(); e.stopPropagation();
      handle.setPointerCapture(e.pointerId);
      const b = boxOf(wrapOf(sel).p), s = stage.getBoundingClientRect(), z = zoom();
      const cx = s.left + (b.x + b.w / 2) * z, cy = s.top + (b.y + b.h / 2) * z;
      scaling = { k: sel, s0: get(sel).s, cx, cy, d0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1 };
    });
    addEventListener('pointermove', (e) => {
      if (scaling) { scaleTo(scaling.k, scaling.s0 * Math.hypot(e.clientX - scaling.cx, e.clientY - scaling.cy) / scaling.d0); return; }
      if (!drag) return;
      moveTo(drag.k, drag.l.x + (e.clientX - drag.x) / drag.z, drag.l.y + (e.clientY - drag.y) / drag.z, !e.altKey);
    });
    addEventListener('pointerup', () => {
      if (scaling) { save(scaling.k); scaling = null; }
      if (drag) { save(drag.k); drag = null; clearHits(); }
    });
    // Clic en un lugar vacío: suelta la selección
    addEventListener('pointerdown', (e) => { if (!e.target.closest('[data-piece]') && e.target !== handle) select(null); });
    // Flechas: 1 px (Shift: 10 px). + / −: tamaño. 0: volver a la ubicación original. Esc: soltar.
    let keyTimer = null;
    addEventListener('keydown', (e) => {
      if (!sel) return;
      const l = get(sel), step = e.shiftKey ? 10 : 1;
      const moves = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] };
      const k = e.key.toLowerCase();
      if (moves[k]) { e.preventDefault(); moveTo(sel, l.x + moves[k][0], l.y + moves[k][1], false); }
      else if (k === '+' || k === '=') { e.preventDefault(); scaleTo(sel, l.s * 1.02); }
      else if (k === '-') { e.preventDefault(); scaleTo(sel, l.s / 1.02); }
      else if (k === '0') { e.preventDefault(); resetPiece(sel); return; }
      else if (k === 'escape') { select(null); return; }
      else return;
      const piece = sel; clearTimeout(keyTimer); keyTimer = setTimeout(() => save(piece), 300);
    });
    function resetPiece(k) {
      layout[k] = { x: 0, y: 0, s: 1 }; apply(); placeHandle();
      fetch('/api/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: id, piece: k, reset: true }) });
      tell({ type: 'select', piece: k, x: 0, y: 0, s: 1 });
    }
    // Órdenes del panel (pestaña Ubicación)
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || !e.data.plEditor) return;
      const d = e.data;
      if (d.type === 'guides') guides.classList.toggle('off', !d.on);
      if (d.type === 'snap') snapOn = !!d.on;
      if (d.type === 'select') select(d.piece);
      if (d.type === 'reset' && d.piece) resetPiece(d.piece);
      if (d.type === 'nudge' && sel) { const l = get(sel); moveTo(sel, l.x + d.dx, l.y + d.dy, false); clearTimeout(keyTimer); const piece = sel; keyTimer = setTimeout(() => save(piece), 300); }
    });
    es.addEventListener('scene', () => placeHandle());
    tell({ type: 'ready' });
  }

  // Pestaña "Ubicación" de los paneles: vista previa para arrastrar las piezas, tamaño de cada una
  // y ubicaciones guardadas con nombre para volver a usarlas.
  function layoutEditor(gameId, overlays, el) {
    el.innerHTML = `<div class="card">
        <h2>Ubicación de la gráfica</h2>
        <div class="lay-bar">
          <label><input type="checkbox" class="lay-guides" checked> Guías</label>
          <label><input type="checkbox" class="lay-snap" checked> Imán</label>
          <span class="lay-sel">Tocá una pieza para elegirla</span>
          <button class="b small lay-reset-sel" disabled>Volver al original</button>
        </div>
        <div class="lay-frame"><iframe src="${window.PL_DEMO ? window.PL_DEMO.base : ''}/${gameId}/overlay/completo?editar=1" title="Ubicación"></iframe></div>
        <p class="msg lay-help">Arrastrá la pieza: se engancha al centro, a los tercios y a los márgenes seguros (con <kbd>Alt</kbd> apretado no se engancha).
          La esquina verde cambia el tamaño sin deformarla. Con la pieza elegida: <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> mueven 1 px
          (con <kbd>Shift</kbd>, 10 px), <kbd>+</kbd> y <kbd>−</kbd> cambian el tamaño y <kbd>0</kbd> la vuelve a su lugar.
          Vale para el input único y para los inputs separados, y se ve al instante en vMix, OBS o Resolume.</p>
      </div>
      <div class="grid">
        <div class="card"><h2>Tamaño de cada pieza</h2><div class="lay-rows"></div>
          <div class="row" style="margin-top:10px"><button class="b small" data-reset-all="1">Volver todo a la ubicación original</button></div></div>
        <div class="card"><h2>Ubicaciones guardadas</h2>
          <div class="row"><input type="text" class="lay-name" maxlength="40" placeholder="Nombre (p. ej. Estudio A)" style="flex:1;min-width:140px">
            <button class="b primary small" data-save="1">Guardar la ubicación actual</button></div>
          <ul class="list lay-presets"></ul></div>
      </div>`;
    const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const rows = el.querySelector('.lay-rows'), presets = el.querySelector('.lay-presets');
    // Comunicación con la vista previa (la página de la gráfica en modo edición)
    const frame = el.querySelector('iframe');
    const names = Object.fromEntries(overlays);
    const toFrame = (msg) => { try { frame.contentWindow.postMessage({ plEditor: true, ...msg }, location.origin); } catch {} };
    let selected = null;
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || !e.data.plEditor || e.source !== frame.contentWindow) return;
      const d = e.data;
      if (d.type === 'ready') { toFrame({ type: 'guides', on: el.querySelector('.lay-guides').checked }); toFrame({ type: 'snap', on: el.querySelector('.lay-snap').checked }); }
      if (d.type === 'select') {
        selected = d.piece || null;
        el.querySelector('.lay-sel').textContent = selected
          ? `${names[selected] || selected} · x ${Math.round(d.x)} · y ${Math.round(d.y)} · ${Math.round(d.s * 100)} %`
          : 'Tocá una pieza para elegirla';
        el.querySelector('.lay-reset-sel').disabled = !selected;
      }
    });
    el.querySelector('.lay-guides').onchange = (e) => toFrame({ type: 'guides', on: e.target.checked });
    el.querySelector('.lay-snap').onchange = (e) => toFrame({ type: 'snap', on: e.target.checked });
    el.querySelector('.lay-reset-sel').onclick = () => { if (selected) toFrame({ type: 'reset', piece: selected }); };
    rows.innerHTML = overlays.map(([k, name]) => `<div class="row" data-k="${k}"><b style="width:110px">${esc(name)}</b>
      <input type="range" min="30" max="250" step="1" style="flex:1"><span class="msg" style="width:48px;text-align:right"></span>
      <button class="b small" data-reset="${k}">Restablecer</button></div>`).join('');
    let scene = { layout: {}, presets: [] };
    function render() {
      for (const row of rows.children) {
        const l = { x: 0, y: 0, s: 1, ...(scene.layout[row.dataset.k] || {}) };
        const range = row.querySelector('input');
        if (document.activeElement !== range) range.value = Math.round(l.s * 100);
        row.querySelector('.msg').textContent = Math.round(l.s * 100) + '%';
        row.querySelector('[data-reset]').disabled = !scene.layout[row.dataset.k];
      }
      presets.innerHTML = scene.presets.length ? scene.presets.map((n) => `<li><span class="grow">${esc(n)}</span>
        <button class="b small primary" data-apply="${esc(n)}">Usar</button><button class="b small" data-del="${esc(n)}">Borrar</button></li>`).join('')
        : '<li class="msg">Todavía no guardaste ninguna.</li>';
    }
    const es = new EventSource(`/api/games/${gameId}/events`);
    es.addEventListener('scene', (e) => { scene = JSON.parse(e.data); render(); });
    rows.oninput = (e) => {
      const row = e.target.closest('[data-k]');
      if (row && e.target.type === 'range') post('/api/layout', { game: gameId, piece: row.dataset.k, s: Number(e.target.value) / 100 });
    };
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.reset) post('/api/layout', { game: gameId, piece: b.dataset.reset, reset: true });
      else if (b.dataset.resetAll && confirm('¿Volver todas las piezas a su ubicación y tamaño originales?')) post('/api/layout', { game: gameId, resetAll: true });
      else if (b.dataset.save) {
        const name = el.querySelector('.lay-name').value.trim();
        if (!name) return el.querySelector('.lay-name').focus();
        post('/api/layout/preset', { game: gameId, name, action: 'save' }); el.querySelector('.lay-name').value = '';
      } else if (b.dataset.apply) post('/api/layout/preset', { game: gameId, name: b.dataset.apply, action: 'apply' });
      else if (b.dataset.del && confirm(`¿Borrar la ubicación guardada "${b.dataset.del}"?`)) post('/api/layout/preset', { game: gameId, name: b.dataset.del, action: 'delete' });
    };
  }

  // ---------- Conexión de los celulares ----------
  // Tarjeta para los juegos con página de participantes (/<juego>/jugar): muestra cada dirección
  // de la red local con su código QR y permite abrir un acceso por internet (túnel de Cloudflare)
  // para cuando los celulares no pueden llegar a esta PC por la red.
  // Requiere /lib/qrcode.js cargado antes.
  function joinCard(G, el, page = 'jugar') {
    const qr = (text) => {
      if (!window.qrcode) return '';
      const q = window.qrcode(0, 'M'); q.addData(text); q.make();
      return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    };
    const fmtMB = (b) => (b / 1e6).toFixed(0) + ' MB';
    let info = null, shownKey = null;
    el.innerHTML = `<h2>Cómo entran los participantes</h2><div class="join-lan"></div>
      <h2 style="margin-top:18px">Por internet <span>· si los celulares no llegan a esta PC por la red (red cerrada, otro wifi o datos móviles)</span></h2>
      <div class="join-net"></div>
      <h2 style="margin-top:18px">Cartel para el público <span>· el overlay "QR para unirse" muestra el código y la dirección en pantalla</span></h2>
      <div class="row"><input type="text" class="join-text" maxlength="60" placeholder="Escaneá y jugá" style="flex:1;min-width:200px">
        <button class="b small join-save">Guardar texto</button></div>
      <p class="msg join-hint" style="margin:6px 0 0"></p>`;
    const lan = el.querySelector('.join-lan'), net = el.querySelector('.join-net');
    // Texto del cartel (se guarda en el juego) y aviso de qué dirección muestra
    const jt = el.querySelector('.join-text');
    G.onState((s) => { if (document.activeElement !== jt && typeof s.joinText === 'string') jt.value = s.joinText; });
    const saveText = () => G.act('setJoinText', { text: jt.value });
    el.querySelector('.join-save').onclick = saveText;
    jt.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveText(); });
    const hint = () => {
      const on = info && info.tunnel && info.tunnel.status === 'on';
      const h = el.querySelector('.join-hint');
      h.textContent = on ? 'El cartel muestra la dirección por internet: se puede sumar cualquiera que esté mirando, desde su casa.'
        : 'Ahora el cartel muestra la dirección de la red local: solo sirve para quien está en la misma red. Para que se sume el público desde su casa, activá el acceso por internet.';
      h.className = 'msg join-hint ' + (on ? 'ok' : 'err');
    };
    const link = (url) => `<div class="join-link"><div class="join-qr">${qr(url)}</div><div><code>${esc(url)}</code></div></div>`;

    function render() {
      if (!info) return;
      hint();
      const t = info.tunnel;
      const key = JSON.stringify([info.addresses, t]);
      if (key === shownKey) return;
      shownKey = key;
      const urls = (info.addresses.length ? info.addresses : ['localhost']).map((a) => `http://${a}:${info.port}/${G.id}/${page}`);
      lan.innerHTML = `<p class="msg" style="margin:0 0 8px">Con el celular en la <b>misma red</b> que esta PC, escanean el código o abren la dirección.${urls.length > 1 ? ' Esta PC está en varias redes: usá la de la red a la que se conectan los celulares.' : ''}</p>
        <div class="join-links">${urls.map(link).join('')}</div>`;
      let html = '';
      if (t.status === 'on') {
        const url = `${t.url}/${G.id}/${page}`;
        html = `<div class="join-links">${link(url)}</div>
          <p class="msg ok" style="margin:6px 0">Acceso por internet activo: sirve con cualquier wifi o con datos móviles. Desde esa dirección solo se puede entrar a la página de los participantes.</p>
          <div class="row"><button class="b small" data-net="stop">Desactivar acceso por internet</button></div>
          <p class="msg" style="margin:0">La dirección cambia cada vez que se activa. Con internet hay un poco más de demora: el orden de llegada sigue siendo justo entre quienes usan la misma conexión.</p>`;
      } else if (t.status === 'starting') {
        html = '<p class="msg">Conectando con Cloudflare…</p>';
      } else if (!t.installed) {
        const d = t.download;
        html = d && d.active
          ? `<p class="msg">Descargando el programa del túnel… ${d.total ? Math.round(100 * d.bytes / d.total) + '%' : fmtMB(d.bytes)}</p>`
          : t.canDownload
            ? `<p class="msg" style="margin:0 0 8px">Hace falta un programa gratuito de Cloudflare (cloudflared, unos 55 MB). Se descarga una sola vez desde la página oficial de Cloudflare en GitHub.</p>
               <div class="row"><button class="b primary" data-net="download">Descargar programa del túnel</button></div>${d && d.error ? `<p class="msg err">${esc(d.error)}</p>` : ''}`
            : '<p class="msg">En esta computadora copiá el programa <code>cloudflared</code> a la carpeta <code>runtime</code> de la app.</p>';
      } else {
        html = `<div class="row"><button class="b primary" data-net="start">Activar acceso por internet</button></div>
          ${t.error ? `<p class="msg err">${esc(t.error)}</p>` : ''}
          <p class="msg" style="margin:0">Crea una dirección pública temporal (https://….trycloudflare.com). Esta PC solo necesita salida a internet: no hace falta abrir puertos.</p>`;
      }
      net.innerHTML = html;
    }
    net.onclick = async (e) => {
      const b = e.target.closest('[data-net]');
      if (!b) return;
      b.disabled = true;
      info.tunnel = await G.post('/api/tunnel/' + b.dataset.net, {});
      render(); refresh();
    };
    async function refresh() {
      try { info = await (await fetch('/api/info')).json(); render(); } catch {}
    }
    refresh();
    setInterval(refresh, 1500);
  }

  // ---------- Cartel "QR para unirse" (overlay) ----------
  // Código QR y dirección de la página de participantes, para que se sume el público que está mirando.
  // Si el acceso por internet está activo usa esa dirección (sirve desde cualquier casa);
  // si no, la de la red local (solo para quienes están en la misma red que esta PC).
  // Requiere /lib/qrcode.js cargado antes.
  function joinPiece(el, gameId, text, page = 'jugar') {
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `<div class="jp-qr"></div><div class="jp-txt"><div class="jp-title display"></div><div class="jp-url"></div></div>`;
      const load = async () => {
        try {
          const info = await (await fetch('/api/info')).json();
          const t = info.tunnel || {};
          const url = t.status === 'on' && t.url ? `${t.url}/${gameId}/${page}`
            : `http://${info.addresses[0] || 'localhost'}:${info.port}/${gameId}/${page}`;
          if (url === el.dataset.url) return;
          el.dataset.url = url;
          const q = window.qrcode(0, 'M'); q.addData(url); q.make();
          el.querySelector('.jp-qr').innerHTML = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
          el.querySelector('.jp-url').textContent = url.replace(/^https?:\/\//, '');
          el.classList.toggle('jp-local', !(t.status === 'on'));
        } catch {}
      };
      load(); setInterval(load, 3000);
    }
    el.querySelector('.jp-title').textContent = text || 'Escaneá y jugá';
  }

  // ---------- Marcador (juegos por turnos con puntaje) ----------
  // Lista de jugadores con su puntaje; el del turno, resaltado en el color de marca. Al sumar puntos
  // aparece un "+N" (una sola vez) al lado de quien los ganó.
  function scoreboard(el, s) {
    if (!el || !Array.isArray(s.players)) return;
    const key = JSON.stringify([s.players, s.active]);
    const last = s.lastPoints;
    const pop = last && el.dataset.seq !== undefined && String(last.seq) !== el.dataset.seq ? last : null;
    el.dataset.seq = last ? String(last.seq) : '';
    if (key === el.dataset.key && !pop) return;
    el.dataset.key = key;
    el.innerHTML = '<div class="sb-head display">Puntaje</div>' + s.players.map((p, i) => `<div class="sb-row${i === s.active ? ' on' : ''}">
      <span class="sb-name">${esc(p.name)}</span><b class="sb-pts display">${p.score}</b>
      ${pop && pop.index === i ? `<i class="sb-pop display">${pop.delta > 0 ? '+' : ''}${pop.delta}</i>` : ''}</div>`).join('');
  }

  // Tarjeta del panel: jugadores, de quién es el turno y puntajes (sumar, restar, deshacer).
  // Los juegos que la usan tienen las acciones de lib/players.js.
  function playersCard(G, el) {
    el.innerHTML = `<h2>Jugadores <span>· juegan por turnos; el del turno se lleva los puntos</span></h2>
      <ul class="list pl-players"></ul>
      <div class="row">
        <button class="b small" data-pl="add">+ Agregar jugador</button>
        <button class="b small primary" data-pl="next">Pasar el turno ▶</button>
        <button class="b small" data-pl="undo">Deshacer último puntaje</button>
        <button class="b small" data-pl="reset">Puntajes a cero</button>
      </div>
      <p class="msg pl-last" style="margin:6px 0 0"></p>`;
    if (!document.getElementById('pl-css')) {
      const st = document.createElement('style'); st.id = 'pl-css';
      st.textContent = `.pl-players li { gap: 8px; }
        .pl-players li.on { border-color: var(--ui-accent, var(--brand)); box-shadow: inset 4px 0 0 var(--ui-accent, var(--brand)); }
        .pl-players .turn { width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--line); background: transparent; cursor: pointer; flex: none; padding: 0; }
        .pl-players li.on .turn { background: var(--ui-accent, var(--brand)); border-color: var(--ui-accent, var(--brand)); }
        .pl-players input { flex: 1; min-width: 80px; }
        .pl-players .pts { min-width: 54px; text-align: right; font: 800 22px var(--font-display); }
        .pl-players .b.small { padding: 6px 10px; }`;
      document.head.appendChild(st);
    }
    const list = el.querySelector('.pl-players');
    let shape = '';
    G.onState((s) => {
      if (!Array.isArray(s.players)) return;
      const now = s.players.length + '';
      if (now !== shape) {
        shape = now;
        list.innerHTML = s.players.map((p, i) => `<li data-i="${i}">
          <button class="turn" data-turn="${i}" title="Darle el turno"></button>
          <input type="text" maxlength="30" data-name="${i}">
          <span class="pts"></span>
          <button class="b small" data-delta="-1" title="Restar un punto">−1</button>
          <button class="b small" data-delta="1" title="Sumar un punto">+1</button>
          <button class="b small" data-del="${i}" title="Quitar jugador"${s.players.length <= 1 ? ' disabled' : ''}>✕</button></li>`).join('');
      }
      s.players.forEach((p, i) => {
        const li = list.children[i];
        li.classList.toggle('on', i === s.active);
        const inp = li.querySelector('input');
        if (document.activeElement !== inp) inp.value = p.name;
        li.querySelector('.pts').textContent = p.score;
      });
      const l = s.lastPoints, who = l && s.players[l.index];
      el.querySelector('.pl-last').textContent = who ? `Último puntaje: ${l.delta > 0 ? '+' : ''}${l.delta} para ${who.name}` : '';
      el.querySelector('[data-pl="undo"]').disabled = !who;
      el.querySelector('[data-pl="add"]').disabled = s.players.length >= 8;
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const li = b.closest('li');
      if (b.dataset.turn) G.act('selectPlayer', { index: Number(b.dataset.turn) });
      else if (b.dataset.delta) G.act('addPoints', { index: Number(li.dataset.i), delta: Number(b.dataset.delta) });
      else if (b.dataset.del && confirm(`¿Quitar a ${G.state.players[Number(b.dataset.del)].name}?`)) G.act('removePlayer', { index: Number(b.dataset.del) });
      else if (b.dataset.pl === 'add') G.act('addPlayer', {});
      else if (b.dataset.pl === 'next') G.act('nextPlayer');
      else if (b.dataset.pl === 'undo') G.act('undoPoints');
      else if (b.dataset.pl === 'reset' && confirm('¿Poner todos los puntajes en cero?')) G.act('resetScores');
    });
    el.addEventListener('change', (e) => {
      if (e.target.dataset.name !== undefined) G.act('renamePlayer', { index: Number(e.target.dataset.name), name: e.target.value.trim() });
    });
  }

  // Reinicia una animación CSS corta agregando una clase (p. ej. 'swap')
  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  window.Stream = { GameClient, initPanel, panelMenu, airPanel, connectionTab, scoreboard, playersCard, initOverlay, hotkeys, replay, joinCard, joinPiece, sceneLayer, layoutEditor, esc, $ };
})();
