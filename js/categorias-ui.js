// Fila de categorías desplazable (catálogo e inventario) y ventana "Todas las categorías" (v2.17).
import { esc, q, qa, modal } from './comun.js';
import { icon } from './ui.js';

/**
 * Da vida a una fila horizontal de categorías: flechas, rueda del mouse, arrastre con el mouse,
 * conserva la posición entre repintadas y centra la categoría recién elegida.
 * st: objeto del que llama con { scroll, centrar, arrastrado } (se lee y se escribe).
 */
export function enlazarFila(fila, izq, der, st) {
  if (!fila) return;
  const flechas = () => {
    if (izq) izq.hidden = fila.scrollLeft <= 4;
    if (der) der.hidden = fila.scrollLeft + fila.clientWidth >= fila.scrollWidth - 4;
  };
  fila.scrollLeft = st.scroll || 0;
  if (st.centrar) {
    const on = fila.querySelector('.on');
    if (on) fila.scrollLeft = Math.max(0, on.offsetLeft - (fila.clientWidth - on.offsetWidth) / 2);
    st.centrar = false;
  }
  st.scroll = fila.scrollLeft; flechas();
  fila.addEventListener('scroll', () => { st.scroll = fila.scrollLeft; flechas(); }, { passive: true });
  const mover = d => fila.scrollBy({ left: d * fila.clientWidth * 0.7, behavior: 'smooth' });
  if (izq) izq.onclick = () => mover(-1);
  if (der) der.onclick = () => mover(1);
  fila.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { fila.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  // arrastrar con el mouse (en el computador); en el iPad se desliza con el dedo
  let x0 = null, s0 = 0;
  fila.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; x0 = e.clientX; s0 = fila.scrollLeft; st.arrastrado = false; });
  fila.addEventListener('pointermove', e => { if (x0 == null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 5) { st.arrastrado = true; fila.scrollLeft = s0 - dx; } });
  const soltar = () => { x0 = null; setTimeout(() => { st.arrastrado = false; }, 0); };
  fila.addEventListener('pointerup', soltar); fila.addEventListener('pointerleave', soltar);
  // si la fila cambia de ancho (girar el iPad), recalcular flechas
  window.addEventListener('resize', flechas, { passive: true });
}

/** Botón que abre la ventana con todas las categorías. */
export const botonTodas = (id, total) =>
  `<button type="button" class="cat-todas" id="${id}" aria-label="Ver todas las categorías"><span class="cuadros" aria-hidden="true"></span>Categorías <small>${total}</small></button>`;

/**
 * Ventana con todas las categorías en cuadrícula, con buscador y cantidad de productos.
 * cats: [[nombre, cantidad]] · activa: nombre elegido ('' = todas) · elegir(nombre)
 */
export function dialogoCategorias({ cats, activa = '', elegir, etiquetaTodas = 'Todas las categorías', unidad = 'producto' }) {
  const total = cats.reduce((s, [, n]) => s + n, 0);
  const plural = n => `${n} ${unidad}${n === 1 ? '' : 's'}`;
  modal(`<h2>Categorías</h2>
    <div class="buscar" style="margin-bottom:10px">${icon('buscar')}<input id="dcBus" type="search" placeholder="Buscar categoría" autocomplete="off"></div>
    <div class="cat-grid" id="dcGrid">
      <button type="button" class="${!activa ? 'on' : ''}" data-dc=""><b>${esc(etiquetaTodas)}</b><small>${plural(total)}</small></button>
      ${cats.map(([c, n]) => `<button type="button" class="${activa === c ? 'on' : ''}" data-dc="${esc(c)}"><b>${esc(c)}</b><small>${plural(n)}</small></button>`).join('')}
    </div>
    <div class="acciones"><button type="button" class="btn ghost" data-cerrar>Cerrar</button></div>`, (box, cerrar) => {
    const bus = q('#dcBus', box);
    bus.oninput = () => {
      const t = bus.value.trim().toLowerCase();
      qa('[data-dc]', box).forEach(b => { b.hidden = !!t && !!b.dataset.dc && !b.dataset.dc.toLowerCase().includes(t); });
    };
    q('#dcGrid', box).onclick = e => {
      const b = e.target.closest('[data-dc]'); if (!b) return;
      cerrar(); elegir(b.dataset.dc);
    };
    // la elegida a la vista
    box.querySelector('.cat-grid .on')?.scrollIntoView({ block: 'nearest' });
  });
}
