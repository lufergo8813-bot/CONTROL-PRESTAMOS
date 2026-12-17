// Kits que arma cada vendedor con lo que tiene y con el catálogo general.
// Se guardan en su documento de precios (reportes, id pv-<persona>): el kit en `kits` y su precio al cliente en `precios['vk:<id>']`.
import * as C from './calc.js';
import * as S from './store.js';
import { personaVend } from './ensayo.js';
import * as Cont from './continuidad.js';
import { icon } from './ui.js';
import { esc, q, money, num, toast, modal, confirmar } from './comun.js';

const uidK = () => 'K' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const claveKitV = k => 'vk:' + k.id;
const limpiar = d => String(d || '').replace(/\s*\(lote [^)]*\)/gi, '').replace(/\s*\(talla [^)]*\)/gi, '').trim();
const tallaFila = it => it.talla || (String(it.descripcion || '').match(/\(talla ([^)]*)\)/i) || [])[1] || '';
/** Clave de un artículo de una fila de consignación (la misma que usa el catálogo). */
export const claveFila = (it, x) => it.productoId || 'n:' + limpiar(x.descripcion).toLowerCase();

/** Unidades que el vendedor tiene libres (en su poder y sin reportes pendientes) por artículo y talla. */
export function libres(lista) {
  const m = {};
  for (const { p, inv, pend } of lista) inv.forEach((x, i) => {
    const it = p.productos[i] || {}; if (it.kitId) return;
    const d = x.enPoder - (pend[i] || 0); if (d <= 0) return;
    const k = claveFila(it, x), t = tallaFila({ ...it, descripcion: x.descripcion });
    (m[k] ||= { total: 0, tallas: {}, filas: [] });
    m[k].total += d; if (t) m[k].tallas[t] = (m[k].tallas[t] || 0) + d;
    m[k].filas.push({ p, i, disp: d, talla: t, valor: Number(x.valorUnitario || 0) });
  });
  return m;
}
const tieneItem = (lib, it) => { const l = lib[it.clave]; if (!l) return 0; return it.talla ? (l.tallas[it.talla] || 0) : l.total; };

/** Artículo de catálogo para un kit del vendedor: cuántos puede armar, cuánto le cuesta y qué le falta. */
export function articuloKitV(k, lib) {
  const items = k.items || [];
  const disponibles = items.length ? Math.max(0, Math.min(...items.map(it => Math.floor(tieneItem(lib, it) / Number(it.cantidad || 1))))) : 0;
  const faltan = items.map(it => ({ ...it, falta: Math.max(0, Number(it.cantidad || 1) - tieneItem(lib, it)) })).filter(it => it.falta > 0);
  return { productoId: claveKitV(k), esKitVend: true, kitV: k, nombre: k.nombre, precio: items.reduce((s, it) => s + Number(it.precioBase || 0) * Number(it.cantidad || 1), 0),
    fotos: items.map(it => it.fotoId).filter(Boolean).slice(0, 4), fotoId: null, usado: false, categoria: 'Kits', tallasOrden: [], total: disponibles, faltan,
    contenido: items.map(it => `${it.nombre}${it.talla ? ` (talla ${it.talla})` : ''} × ${it.cantidad}`) };
}

/** Editor de un kit del vendedor. arts: artículos que puede usar (los suyos y los del catálogo general). */
export function editarKitV(kit, { arts, doc, guardar, despues, precioInicial = null, desdeCatalogo = null }) {
  const base = new Map();
  for (const a of arts) if (!a.esKit && !a.esKitVend && !base.has(a.productoId || 'n:' + a.nombre.toLowerCase())) base.set(a.productoId || 'n:' + a.nombre.toLowerCase(), a);
  const k = { id: kit?.id || uidK(), nombre: kit?.nombre || '', items: (kit?.items || []).map(x => ({ ...x })) };
  let buscar = '';
  const existe = !!kit?.id && (doc?.kits || []).some(x => x.id === kit.id);
  const precioActual = Number(precioInicial ?? doc?.precios?.[claveKitV(k)] ?? 0) || 0;
  modal(`<h2>${existe ? 'Mi kit' : 'Nuevo kit'}</h2><form id="fkv" novalidate>
    <label for="kvNom">Nombre del kit</label><input id="kvNom" value="${esc(k.nombre)}" placeholder="Ej.: Combo cumpleaños">
    <h3 style="margin:16px 0 6px">Artículos</h3><div id="kvItems" class="lista" style="box-shadow:none;padding:0"></div>
    ${desdeCatalogo ? `<button type="button" class="btn" id="kvCat" style="margin-top:10px">${icon('caja')}Agregar desde el catálogo</button>` : ''}
    <div class="buscar" style="margin-top:10px">${icon('buscar')}<input id="kvBus" type="search" placeholder="O busca por artículo o categoría"></div>
    <div id="kvRes" class="lista sel-lista" style="box-shadow:none;padding:0;margin-top:6px;max-height:220px;overflow:auto"></div>
    <label for="kvPrecio" style="margin-top:12px">Tu precio al cliente</label><input id="kvPrecio" type="number" inputmode="decimal" min="0" step="any" value="${esc(precioActual || '')}">
    <p class="hint" id="kvRes2"></p>
    <div class="acciones"><button class="btn pri">${icon('check')}Guardar kit</button>${existe ? `<button type="button" class="btn ghost peligro" id="kvDel">${icon('borrar')}Eliminar</button>` : ''}<button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    Cont.borrador('kitv:' + k.id, () => ({ k, precio: num(q('#kvPrecio', box)?.value) || null }), { el: q('#fkv', box), modal: true, tipo: 'kitv', ref: k.id, campos: true });
    const cuesta = () => k.items.reduce((s, it) => s + Number(it.precioBase || 0) * Number(it.cantidad || 1), 0);
    const resumen = () => { const c = cuesta(), pr = num(q('#kvPrecio', box).value); q('#kvRes2', box).textContent = k.items.length ? `Te cuesta ${money(c)}.${pr ? ` Ganas ${money(pr - c)} por kit.` : ''}` : 'Agrega al menos dos artículos.'; };
    const pintarItems = () => {
      q('#kvItems', box).innerHTML = k.items.map((it, i) => {
        const a = base.get(it.clave), tallas = a ? a.tallasOrden.map(([t]) => t) : [];
        return `<div class="fila"><div class="cuerpo"><div class="t1">${esc(it.nombre)}</div><div class="t2">${money(it.precioBase)} c/u</div>
          ${tallas.length ? `<select data-kvt="${i}" aria-label="Talla"><option value="">Cualquier talla</option>${tallas.map(t => `<option ${t === it.talla ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</div>
          <input type="number" class="mini" min="1" step="1" inputmode="numeric" value="${esc(it.cantidad)}" data-kvc="${i}" aria-label="Cantidad de ${esc(it.nombre)}">
          <button type="button" class="btn sm ghost" data-kvq="${i}" aria-label="Quitar ${esc(it.nombre)}">×</button></div>`;
      }).join('') || '<p class="muted">Todavía no hay artículos.</p>';
      resumen();
    };
    const pintarRes = () => {
      const t = buscar.trim().toLowerCase();
      const res = t ? [...base.entries()].filter(([c, a]) => !k.items.some(it => it.clave === c) && (a.nombre.toLowerCase().includes(t) || String(a.categoria || '').toLowerCase().includes(t))).slice(0, 30) : [];
      q('#kvRes', box).innerHTML = res.map(([c, a]) => `<button type="button" class="fila" data-kva="${esc(c)}"><div class="cuerpo"><div class="t1">${esc(a.nombre)}</div><div class="t2">${money(a.precio)}${a.categoria ? ` · ${esc(a.categoria)}` : ''}${a.total != null ? ` · tienes ${a.total}` : ' · del catálogo general'}</div></div><span class="chip t-lav">${icon('mas')}Agregar</span></button>`).join('') || (t ? '<p class="muted">Sin resultados.</p>' : '');
    };
    pintarItems(); pintarRes();
    q('#kvBus', box).oninput = e => { buscar = e.target.value; pintarRes(); };
    q('#kvRes', box).onclick = e => {
      const b = e.target.closest('[data-kva]'); if (!b) return; const a = base.get(b.dataset.kva);
      k.items.push({ clave: b.dataset.kva, productoId: a.productoId || '', nombre: a.nombre, cantidad: 1, talla: '', fotoId: a.fotoId || null, precioBase: Number(a.precio || 0) });
      buscar = ''; q('#kvBus', box).value = ''; pintarItems(); pintarRes();
    };
    q('#kvItems', box).addEventListener('input', e => { const i = e.target.dataset.kvc; if (i != null) { k.items[i].cantidad = Math.max(1, Math.floor(num(e.target.value)) || 1); resumen(); } });
    q('#kvItems', box).addEventListener('change', e => { const i = e.target.dataset.kvt; if (i != null) k.items[i].talla = e.target.value; });
    q('#kvItems', box).addEventListener('click', e => { const b = e.target.closest('[data-kvq]'); if (b) { k.items.splice(+b.dataset.kvq, 1); pintarItems(); } });
    q('#kvPrecio', box).oninput = resumen;
    q('#kvCat', box)?.addEventListener('click', () => { const estado = { ...kit, id: k.id, nombre: q('#kvNom', box).value.trim(), items: k.items }; const pr = num(q('#kvPrecio', box).value); cerrar(); desdeCatalogo({ ...estado, precio: pr || null }); });
    q('#kvDel', box)?.addEventListener('click', async () => {
      if (!(await confirmar(`Se eliminará tu kit ${k.nombre}.`, 'Eliminar kit'))) return;
      if (guardar({ kits: (doc?.kits || []).filter(x => x.id !== k.id), precios: { [claveKitV(k)]: 0 } })) { cerrar(); toast('Kit eliminado'); despues?.(); }
    });
    q('#fkv', box).onsubmit = ev => {
      ev.preventDefault();
      k.nombre = q('#kvNom', box).value.trim();
      const pr = num(q('#kvPrecio', box).value);
      if (!k.nombre) return toast('Escribe el nombre del kit', true);
      if (k.items.reduce((s, it) => s + Number(it.cantidad || 1), 0) < 2) return toast('Un kit lleva al menos dos artículos', true);
      if (!(pr > 0)) return toast('Escribe tu precio al cliente', true);
      const kits = [...(doc?.kits || []).filter(x => x.id !== k.id), { id: k.id, nombre: k.nombre, items: k.items }];
      if (guardar({ kits, precios: { [claveKitV(k)]: pr } })) { cerrar(); toast(pr < cuesta() ? 'Kit guardado, pero el precio es menor de lo que te cuesta' : 'Kit guardado', pr < cuesta()); despues?.(); }
    };
  });
}

/** Reporta la venta de n kits: un reporte de venta por consignación, con cada artículo a tu precio (queda por confirmar). */
export function reportarVentaKit(a, lista, { despues } = {}) {
  const k = a.kitV;
  modal(`<h2>Reportar venta del kit</h2><p class="muted" style="margin-top:-6px">${esc(k.nombre)}: ${esc(a.contenido.join(', '))}. Se reporta cada artículo a lo que te cuesta; queda por confirmar.</p>
    <form id="frk" novalidate><div class="f2"><div><label for="rkN">Kits vendidos</label><input id="rkN" type="number" min="1" max="${a.total}" step="1" inputmode="numeric" value="1"></div>
      <div><label for="rkF">Fecha</label><input id="rkF" type="date" value="${C.hoyISO()}" max="${C.hoyISO()}"></div></div>
      <p class="hint" id="rkV"></p>
      <div class="acciones"><button class="btn pri">${icon('check')}Reportar venta</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    const v = () => money(a.precio * Math.max(1, Math.floor(num(q('#rkN', box).value)) || 1));
    q('#rkV', box).textContent = `Valor a pagar: ${v()}`;
    q('#rkN', box).oninput = () => { q('#rkV', box).textContent = `Valor a pagar: ${v()}`; };
    q('#frk', box).onsubmit = ev => {
      ev.preventDefault();
      const n = Math.floor(num(q('#rkN', box).value));
      if (!(n >= 1) || n > a.total) return toast(`Puedes reportar de 1 a ${a.total} kit(s)`, true);
      const fecha = q('#rkF', box).value || C.hoyISO();
      if (fecha > C.hoyISO()) return toast('La fecha no puede ser futura', true);
      const lib = libres(lista), porPrestamo = new Map();
      for (const it of k.items) {
        let falta = Number(it.cantidad || 1) * n;
        const filas = (lib[it.clave]?.filas || []).filter(f => !it.talla || f.talla === it.talla).sort((x, y) => String(x.p.fechaLimite).localeCompare(String(y.p.fechaLimite)));
        for (const f of filas) {
          if (falta <= 0) break;
          const c = Math.min(falta, f.disp); falta -= c;
          const g = porPrestamo.get(f.p.id) || { p: f.p, detalle: [], valor: 0 };
          g.detalle.push({ i: f.i, cantidad: c }); g.valor += c * f.valor; porPrestamo.set(f.p.id, g);
        }
        if (falta > 0) return toast(`No tienes suficientes de ${it.nombre}`, true);
      }
      for (const g of porPrestamo.values())
        S.guardar('reportes', { prestamoId: g.p.id, tipo: 'venta', fecha, detalle: g.detalle, valor: g.valor, nota: `Venta de ${n} kit(s) "${k.nombre}"`, kitVendedor: k.id, estado: 'pendiente', autor: S.syncCfg().session?.email || '' });
      cerrar(); toast('Venta del kit reportada: queda por confirmar'); despues?.();
    };
  });
}

/** Pide al catálogo general lo que le falta para armar un kit. */
export function pedirFaltantes(a, generales) {
  const pedibles = a.faltan.filter(it => it.productoId && generales.some(g => g.productoId === it.productoId));
  const no = a.faltan.filter(it => !pedibles.includes(it));
  if (!pedibles.length) return toast('Lo que falta no está en el catálogo general. Pídeselo a la administradora.', true);
  for (const it of pedibles)
    S.guardar('reportes', { tipo: 'pedido', personaId: personaVend() || '', productoId: it.productoId, nombre: it.nombre, precio: it.precioBase, fotoId: it.fotoId || null,
      talla: it.talla || '', cantidad: it.falta, nota: `Para mi kit "${a.kitV.nombre}"`, estado: 'pendiente', fecha: C.hoyISO(), autor: S.syncCfg().session?.email || '' });
  toast(`Pedido enviado: ${pedibles.map(it => `${it.nombre} × ${it.falta}`).join(', ')}${no.length ? `. No se pudo pedir: ${no.map(it => it.nombre).join(', ')}` : ''}`);
}
