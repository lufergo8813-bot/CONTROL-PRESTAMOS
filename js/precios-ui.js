// Precios de venta con % de ganancia sobre el costo: general, por categoría o uno por uno.
import * as S from './store.js';
import * as I from './inventario.js';
import { icon } from './ui.js';
import { esc, q, qa, money, num, toast, modal } from './comun.js';

export const redondearCentena = v => Math.ceil(Math.round(v) / 100) * 100;
/** Precio con ganancia pct (%) sobre el costo, redondeado a la centena siguiente. */
export const precioConGanancia = (costo, pct) => redondearCentena(Number(costo) * (1 + Number(pct) / 100));
const tieneCosto = p => p.costo !== '' && p.costo != null && Number(p.costo) > 0;
const catDe = p => (p.categoria || '').trim() || 'Sin categoría';

/** % de ganancia que le toca a un producto (el de su categoría o el general), o null. */
export function pctPara(p, m = S.ajustes().margenes) {
  if (!m) return null;
  const v = m.porCategoria?.[catDe(p)] ?? m.general;
  return v == null || v === '' || !(Number(v) >= 0) ? null : Number(v);
}
/** El precio se maneja solo si no tiene precio o si lo puso la app con el %. Un precio escrito a mano queda fijo. */
export const precioEsAutomatico = p => !!p.precioAuto || !(Number(p.precio || 0) > 0);
/** Precio automático de un producto, o null si no aplica (comisión, sin costo, sin %, o precio fijo). */
export function precioAutomatico(p, m = S.ajustes().margenes) {
  if (I.esComision(p) || !tieneCosto(p) || !precioEsAutomatico(p)) return null;
  const pct = pctPara(p, m);
  return pct == null ? null : precioConGanancia(p.costo, pct);
}
/** Pone el precio automático a los productos que lo necesitan (nuevos, o cuyo costo o % cambió). Solo administradora y socia. */
export function aplicarPreciosAutomaticos() {
  if (!['admin', 'socio'].includes(S.rol())) return 0;
  const m = S.ajustes().margenes; if (!m) return 0;
  const cambios = [];
  for (const p of S.listar('productos')) {
    const v = precioAutomatico(p, m);
    if (v != null && (v !== Number(p.precio || 0) || !p.precioAuto)) cambios.push({ ...p, precio: v, precioAuto: true });
  }
  if (cambios.length) S.guardarLote('productos', cambios);
  return cambios.length;
}
let tAuto = null;
export function programarPreciosAuto() { clearTimeout(tAuto); tAuto = setTimeout(() => { try { aplicarPreciosAutomaticos(); } catch (e) { console.error(e); } }, 3000); }

/**
 * Calcula los precios nuevos. margenes: { general, porCategoria: {cat: pct} }, porProducto: {id: pct},
 * reemplazar: si es false solo llena los que no tienen precio.
 */
export function calcularPrecios(productos, { general = null, porCategoria = {}, porProducto = {}, reemplazar = false }) {
  const filas = [];
  for (const p of productos) {
    if (I.esComision(p) || !tieneCosto(p)) continue;
    const tiene = Number(p.precio || 0) > 0;
    if (tiene && !reemplazar && porProducto[p.id] == null) continue;
    const pct = porProducto[p.id] ?? porCategoria[catDe(p)] ?? general;
    if (pct == null || pct === '' || !(Number(pct) >= 0)) continue;
    const nuevo = precioConGanancia(p.costo, pct);
    filas.push({ id: p.id, nombre: p.nombre, categoria: catDe(p), costo: Number(p.costo), estimado: !!p.costoEstimado, actual: tiene ? Number(p.precio) : null, pct: Number(pct), nuevo, cambia: nuevo !== Number(p.precio || 0) });
  }
  return filas.sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nombre.localeCompare(b.nombre));
}

export function dialogoPrecios(despues) {
  const productos = S.listar('productos');
  const guardado = S.ajustes().margenes || {};
  const cats = [...new Set(productos.filter(p => !I.esComision(p)).map(catDe))].sort((a, b) => a.localeCompare(b));
  const sinCosto = productos.filter(p => !I.esComision(p) && !tieneCosto(p)).length, deComision = productos.filter(I.esComision).length;
  const porProducto = {};
  let buscar = '';
  modal(`<h2>Precios de venta con % de ganancia</h2>
    <p class="muted" style="margin-top:-6px">La ganancia se suma al costo y el precio se redondea a la centena siguiente. Ej.: costo $70.000 con 30% → $91.000.</p>
    <p class="hint">Después de aplicar, el precio se mantiene solo: los productos nuevos sin precio y los que cambien de costo se recalculan con estos %. Un precio que escribas a mano en un producto queda fijo.</p>
    <form id="fpr" novalidate>
      <label for="prGen">Ganancia general (%)</label><input id="prGen" type="number" inputmode="decimal" min="0" step="any" value="${esc(guardado.general ?? '')}" placeholder="Ej.: 30">
      <details ${Object.keys(guardado.porCategoria || {}).length ? 'open' : ''}><summary style="margin:10px 0;cursor:pointer;font-weight:700">Por categoría <span class="muted">(si la dejas vacía, usa la general)</span></summary>
        <div class="lista" style="box-shadow:none;padding:0">${cats.map(c => `<div class="fila"><div class="cuerpo"><div class="t1">${esc(c)}</div><div class="t2">${productos.filter(p => catDe(p) === c && !I.esComision(p)).length} producto(s)</div></div>
          <input class="mini" type="number" inputmode="decimal" min="0" step="any" data-pcat="${esc(c)}" value="${esc(guardado.porCategoria?.[c] ?? '')}" placeholder="%" aria-label="Ganancia de ${esc(c)}"></div>`).join('')}</div></details>
      <label class="check" style="margin-top:10px"><input type="checkbox" id="prReemp"> Reemplazar también los precios que ya existen <span class="muted">(si no, solo se llenan los vacíos)</span></label>
      <h3 style="margin:16px 0 6px">Revisa antes de aplicar</h3>
      <p class="hint">Puedes cambiar el % de un artículo (uno por uno) en su fila. ${sinCosto ? `${sinCosto} producto(s) sin costo no se calculan.` : ''} ${deComision ? `${deComision} de propietarios por comisión se ponen a mano.` : ''}</p>
      <div class="buscar">${icon('buscar')}<input id="prBus" type="search" placeholder="Buscar producto"></div>
      <div id="prLista" class="lista" style="box-shadow:none;padding:0;margin-top:8px;max-height:46vh;overflow:auto"></div>
      <p class="hint" id="prRes"></p>
      <div class="acciones"><button class="btn pri" id="prOk">${icon('check')}Aplicar precios</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div>
    </form>`, (box, cerrar) => {
    const leer = () => {
      const g = q('#prGen', box).value.trim(), porCategoria = {};
      qa("[data-pcat]", box).forEach(i => { if (i.value.trim() !== '') porCategoria[i.dataset.pcat] = num(i.value); });
      return { general: g === '' ? null : num(g), porCategoria, porProducto, reemplazar: q('#prReemp', box).checked };
    };
    let filas = [];
    const pintar = () => {
      filas = calcularPrecios(productos, leer());
      const t = buscar.trim().toLowerCase(), vis = filas.filter(f => !t || f.nombre.toLowerCase().includes(t));
      const cambian = filas.filter(f => f.cambia);
      q('#prLista', box).innerHTML = vis.slice(0, 300).map(f => `<div class="fila"><div class="cuerpo"><div class="t1">${esc(f.nombre)}</div>
          <div class="t2">${esc(f.categoria)} · costo ${money(f.costo)}${f.estimado ? ' <span class="chip warn">estimado</span>' : ''} · ${f.actual ? `hoy ${money(f.actual)}` : 'sin precio'}</div></div>
          <input class="mini" style="width:64px" type="number" inputmode="decimal" min="0" step="any" data-pp="${esc(f.id)}" value="${esc(f.pct)}" aria-label="% de ${esc(f.nombre)}">
          <div class="lado" style="min-width:92px">${money(f.nuevo)}${f.cambia ? '' : '<small>igual</small>'}</div></div>`).join('')
        || '<p class="muted">Escribe un % general o de alguna categoría para ver los precios.</p>';
      q('#prRes', box).textContent = filas.length ? `${cambian.length} producto(s) cambian de precio${vis.length > 300 ? ' (se muestran los primeros 300; usa el buscador)' : ''}.` : '';
    };
    pintar();
    q('#fpr', box).addEventListener('input', e => {
      if (e.target.dataset.pp) { porProducto[e.target.dataset.pp] = e.target.value === '' ? null : num(e.target.value); if (porProducto[e.target.dataset.pp] == null) delete porProducto[e.target.dataset.pp]; }
      if (e.target.id === 'prBus') buscar = e.target.value;
      const foco = document.activeElement?.dataset?.pp, pos = document.activeElement?.selectionStart;
      pintar();
      if (foco) { const el = q(`[data-pp="${CSS.escape(foco)}"]`, box); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* number */ } } }
    });
    q('#prReemp', box).onchange = pintar;
    q('#fpr', box).onsubmit = ev => {
      ev.preventDefault();
      const cambian = filas.filter(f => f.cambia);
      if (!cambian.length) return toast('No hay precios para cambiar', true);
      const m = leer();
      S.guardarLote('productos', cambian.map(f => ({ ...S.obtener('productos', f.id), precio: f.nuevo, precioAuto: true })));
      S.guardarAjustes({ ...S.ajustes(), margenes: { general: m.general, porCategoria: m.porCategoria } });
      cerrar(); toast(`Precios aplicados a ${cambian.length} producto(s)`); despues?.();
    };
  });
}
