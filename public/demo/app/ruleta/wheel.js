// Dibuja la ruleta (SVG) y la hace girar. La usan el overlay y la vista previa del panel.
// El puntero está arriba; con rotación 0 el primer gajo empieza arriba y sigue en sentido horario.
window.RuletaWheel = function (container) {
  const NS = 'http://www.w3.org/2000/svg';
  const R = 380, C = 400;
  container.innerHTML = `<svg viewBox="0 0 800 800" style="width:100%;height:100%;overflow:visible">
    <g class="spin" style="transform-origin:400px 400px"></g>
    <circle cx="400" cy="400" r="46" fill="#fff" stroke="var(--brand)" stroke-width="8"/>
    <path d="M400 68 L362 -6 L438 -6 Z" fill="#fff" stroke="var(--brand)" stroke-width="8" stroke-linejoin="round"/>
  </svg>`;
  const g = container.querySelector('.spin');
  let itemsKey = null, seq = null;
  const pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };

  const light = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 160; };
  function build(items, colors) {
    const n = items.length, seg = 360 / n;
    let html = `<circle cx="${C}" cy="${C}" r="${R + 10}" fill="#fff"/>`;
    items.forEach((label, i) => {
      // Alterna color de marca y color de caja; si la cantidad es impar, el último va en un tono intermedio
      const kind = n % 2 === 1 && i === n - 1 ? 2 : i % 2;
      // Con categorías, cada gajo lleva su color (texto oscuro si el color es claro)
      const own = colors && colors[i];
      const fill = own || ['var(--brand)', 'var(--box)', 'var(--brand-soft)'][kind];
      const color = own ? (light(own) ? '#111318' : '#fff') : ['var(--on-brand)', 'var(--box-text)', '#111318'][kind];
      const [x1, y1] = pt(i * seg, R), [x2, y2] = pt((i + 1) * seg, R);
      html += n === 1 ? `<circle cx="${C}" cy="${C}" r="${R}" fill="${fill}"/>`
        : `<path d="M${C} ${C} L${x1} ${y1} A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z" fill="${fill}" stroke="#fff" stroke-width="3"/>`;
      const size = Math.max(15, Math.min(40, 620 / n, 470 / Math.max(6, label.length)));
      const text = document.createElementNS(NS, 'text');
      text.textContent = label.length > 22 ? label.slice(0, 21) + '…' : label;
      html += `<text x="${C + R - 26}" y="${C}" text-anchor="end" dominant-baseline="central" font-size="${size}" fill="${color}"
        transform="rotate(${(i + 0.5) * seg - 90} ${C} ${C})" style="font-family:var(--font);font-weight:800;text-transform:uppercase">${text.innerHTML}</text>`;
    });
    g.innerHTML = html;
  }

  return function update(s) {
    const items = s.wheel || s.items;
    const key = JSON.stringify([items, s.colors]);
    if (key !== itemsKey) { itemsKey = key; build(items.length ? items : [''], s.colors); }
    if (s.spinning) {
      if (seq !== s.spinSeq) {
        // Arranca un giro (o esta página abrió en medio de uno): desacelera hasta caer en el gajo sorteado
        void g.getBoundingClientRect();
        g.style.transition = `transform ${s.spinMs}ms cubic-bezier(.1, .55, .12, 1)`;
        g.style.transform = `rotate(${s.rotation}deg)`;
      }
    } else {
      g.style.transition = 'none';
      g.style.transform = `rotate(${s.rotation}deg)`;
    }
    seq = s.spinSeq;
  };
};
