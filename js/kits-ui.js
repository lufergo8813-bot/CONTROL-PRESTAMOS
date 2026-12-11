// Pantalla de kits (administradora y socia): armar kits con artículos del inventario y un precio propio.
import * as S from './store.js';
import * as Cont from './continuidad.js';
import * as I from './inventario.js';
import * as K from './kits.js';
import { icon } from './ui.js';
import { guardarFoto, obtenerFoto, pintarMinis } from './fotos.js';
import { infoInventario } from './excel.js';
import { $app, esc, q, qa, money, num, toast, modal, confirmar, vacio, persona } from './comun.js';
import { todosLosPrecios, iniciarSeleccionKit } from './vendedor.js';

const miniHTML = id => `<span class="mini-foto">${id ? `<img data-foto="${esc(id)}" alt="" hidden>` : ''}<span class="sin-foto">${icon('caja')}</span></span>`;

/** Arma un kit marcando los artículos en el catálogo; al continuar abre el formulario con ellos. */
export function armarKitDesdeCatalogo(estado = {}) {
  const prod = id => S.obtener('productos', id) || {};
  iniciarSeleccionKit({
    items: (estado.componentes || []).map(c => ({ a: { productoId: c.productoId, nombre: prod(c.productoId).nombre || 'Producto', precio: Number(prod(c.productoId).precio || 0), fotoId: prod(c.productoId).fotoId || null }, cant: Number(c.cantidad || 1), talla: c.talla || '' })),
    continuar: its => editarKit({ ...estado, componentes: its.map(x => ({ productoId: x.a.productoId, cantidad: x.cant, talla: x.talla || '' })) }, () => { location.hash = '#/kits'; })
  });
  if (location.hash === '#/catalogo') window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/catalogo';
  window.scrollTo(0, 0);
}

export function vistaKits() {
  const info = infoInventario(), ks = K.kits();
  const kitsVend = todosLosPrecios().flatMap(d => (d.kits || []).map(k => ({ d, k })));
  $app.innerHTML = `<a class="volver" href="#/inventario">${icon('atras')}Inventario</a>
    <div class="cabecera"><div><h1>Kits</h1><p>Junta varios artículos y véndelos por un precio propio. Al entregar un kit en consignación o en venta directa se descuenta cada artículo del inventario.</p></div>
      <div class="acciones" style="margin:0"><button class="btn pri" id="kCat">${icon('caja')}Armar desde el catálogo</button><button class="btn" id="kNuevo">${icon('mas')}Nuevo kit</button></div></div>
    ${ks.length ? `<div class="lista">${ks.map(k => {
      const d = K.disponibleKit(k, info), su = K.sumasKit(k);
      return `<button class="fila" data-kit="${esc(k.id)}">${miniHTML(K.miniKit(k))}<div class="cuerpo"><div class="t1">${esc(k.nombre)}${k.ocultoCatalogo ? ' <span class="chip gris">Oculto a vendedores</span>' : ''}</div>
        <div class="t2">${esc(K.contenidoKit(k).join(', '))}</div></div>
        <div class="lado">${money(k.precio)}<small>${d > 0 ? `${d} disponible(s)` : 'Sin existencias'}${su.precio ? ` · por separado ${money(su.precio)}` : ''}</small></div></button>`;
    }).join('')}</div>` : `<div class="panel">${vacio('caja', 'Aún no hay kits. Crea uno con "Nuevo kit".')}</div>`}
    ${kitsVend.length ? `<h2>Kits de tus vendedores</h2><div class="lista">${kitsVend.map(({ d, k }) => {
      const cuesta = (k.items || []).reduce((s, it) => s + Number(it.precioBase || 0) * Number(it.cantidad || 1), 0), pv = Number(d.precios?.['vk:' + k.id] || 0);
      return `<div class="fila"><div class="cuerpo"><div class="t1">${esc(k.nombre)} <span class="muted">· ${esc(persona(d.personaId).nombre)}</span></div>
        <div class="t2">${esc((k.items || []).map(it => `${it.nombre}${it.talla ? ` (talla ${it.talla})` : ''} × ${it.cantidad}`).join(', '))}</div></div>
        <div class="lado">${pv ? money(pv) : '—'}<small>le cuesta ${money(cuesta)}</small></div></div>`;
    }).join('')}</div>` : ''}`;
  pintarMinis($app);
  q('#kNuevo').onclick = () => editarKit({}, vistaKits);
  q('#kCat').onclick = () => armarKitDesdeCatalogo();
  qa('[data-kit]').forEach(b => (b.onclick = () => editarKit(K.kitDe(b.dataset.kit), vistaKits)));
}

/** Formulario de un kit: nombre, foto, artículos con cantidad (y talla) y precio. */
Cont.registrarAbridor('kit', (ref, est) => editarKit(est?.k || S.obtener('kits', ref) || {}));
export function editarKit(kit, despues) {
  const k = { nombre: '', precio: '', componentes: [], fotoId: null, ocultoCatalogo: false, ...kit, componentes: [...(kit.componentes || [])].map(c => ({ ...c })) };
  const info = infoInventario();
  const prods = S.listar('productos').sort((a, b) => a.nombre.localeCompare(b.nombre));
  let fotoNueva = null, buscar = '', quitarFoto = false;
  modal(`<h2>${k.id ? 'Kit' : 'Nuevo kit'}</h2><form id="fkit" novalidate>
    <div class="foto-prod"><div class="foto-caja" id="kFoto">${K.fotoPropiaKit(k) ? `<img data-foto="${esc(k.fotoId)}" data-grande="1" alt="Foto del kit" hidden>` : ''}<span class="sin-foto">${icon('caja')}<small>Sin foto</small></span></div>
      <div class="foto-acc"><label class="btn sm">${icon('mas')}Tomar foto<input type="file" class="foto-input" accept="image/*" capture="environment" hidden></label><label class="btn sm">${icon('pdf')}Elegir de la galería<input type="file" class="foto-input" accept="image/*" hidden></label>
      <small class="muted" id="kFotoNota">${K.fotoPropiaKit(k) ? '' : 'Sin foto propia: se muestran las fotos de sus artículos en pequeño.'}</small>${K.fotoPropiaKit(k) ? '<button type="button" class="btn sm ghost" id="kQuitarFoto">Usar las fotos de los artículos</button>' : ''}</div></div>
    <label for="kNom">Nombre del kit</label><input id="kNom" value="${esc(k.nombre)}" placeholder="Ej.: Kit regalo perfume + crema" required>
    <h3 style="margin:16px 0 6px">Artículos del kit</h3>
    <div id="kComps" class="lista" style="box-shadow:none;padding:0"></div>
    <button type="button" class="btn" id="kDesdeCat" style="margin-top:10px">${icon('caja')}Agregar desde el catálogo</button>
    <div class="buscar" style="margin-top:10px">${icon('buscar')}<input id="kBus" type="search" placeholder="O busca por artículo, categoría o código"></div>
    <div id="kRes" class="lista sel-lista" style="box-shadow:none;padding:0;margin-top:6px;max-height:220px;overflow:auto"></div>
    <div class="f2" style="margin-top:12px"><div><label for="kPrecio">Precio del kit <span class="muted">(al que lo das)</span></label><input id="kPrecio" type="number" inputmode="decimal" min="0" step="any" value="${esc(k.precio)}"></div><div></div></div>
    <p class="hint" id="kResumen"></p>
    <label class="check"><input type="checkbox" id="kOculto" ${k.ocultoCatalogo ? 'checked' : ''}> Ocultar del catálogo de vendedores</label>
    <div class="acciones"><button class="btn pri">${icon('check')}Guardar kit</button>${k.id ? `<button type="button" class="btn ghost peligro" id="kDel">${icon('borrar')}Eliminar</button>` : ''}<button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    Cont.borrador('kit:' + (k.id || 'nuevo'), () => ({ k }), { el: q('#fkit', box), modal: true, tipo: 'kit', ref: k.id || null, campos: true });
    pintarMinis(box);
    const resumen = () => {
      const su = K.sumasKit(k), pr = num(q('#kPrecio', box).value), d = K.disponibleKit(k, info);
      q('#kResumen', box).innerHTML = k.componentes.length ? [
        `Por separado suman ${money(su.precio)}${pr && su.precio ? ` (el kit tiene ${pr <= su.precio ? `${(100 - (pr / su.precio) * 100).toFixed(1)}% de descuento` : `${((pr / su.precio) * 100 - 100).toFixed(1)}% más`})` : ''}.`,
        su.sinCosto ? 'Algún artículo no tiene costo.' : `Costo ${money(su.costo)}${pr ? ` · ganancia ${money(pr - su.costo)}` : ''}.`,
        `Con lo que hay en bodega alcanza para <b>${d}</b> kit(s).`].join(' ') : 'Agrega los artículos que lleva el kit.';
    };
    const pintarComps = () => {
      q('#kComps', box).innerHTML = k.componentes.map((c, i) => {
        const p = S.obtener('productos', c.productoId) || { nombre: 'Producto eliminado' }, x = info[c.productoId];
        const tallas = p.porTalla && x ? I.tallasDisponibles(x).filter(t => t.talla) : [];
        return `<div class="fila">${miniHTML(p.fotoId)}<div class="cuerpo"><div class="t1">${esc(p.nombre)}</div><div class="t2">${money(p.precio || 0)} c/u · ${x ? x.disponible : 0} en bodega</div>
          ${tallas.length ? `<select data-ktalla="${i}" aria-label="Talla"><option value="">Cualquier talla</option>${tallas.map(t => `<option ${t.talla === c.talla ? 'selected' : ''}>${esc(t.talla)}</option>`).join('')}</select>` : ''}</div>
          <input type="number" class="mini" min="1" step="1" inputmode="numeric" value="${esc(c.cantidad)}" data-kcant="${i}" aria-label="Cantidad de ${esc(p.nombre)}">
          <button type="button" class="btn sm ghost" data-kquitar="${i}" aria-label="Quitar ${esc(p.nombre)}">×</button></div>`;
      }).join('') || '<p class="muted">Todavía no hay artículos.</p>';
      pintarMinis(box); resumen();
    };
    const pintarRes = () => {
      const t = buscar.trim().toLowerCase();
      const lista = t ? prods.filter(p => !k.componentes.some(c => c.productoId === p.id) && [p.nombre, p.referencia, p.categoria, p.codigoBarras].join(' ').toLowerCase().includes(t)).slice(0, 30) : [];
      q('#kRes', box).innerHTML = lista.map(p => `<button type="button" class="fila" data-kadd="${esc(p.id)}">${miniHTML(p.fotoId)}<div class="cuerpo"><div class="t1">${esc(p.nombre)}</div><div class="t2">${money(p.precio || 0)}${p.categoria ? ` · ${esc(p.categoria)}` : ''} · ${info[p.id]?.disponible || 0} en bodega</div></div><span class="chip t-lav">${icon('mas')}Agregar</span></button>`).join('')
        || (t ? '<p class="muted">Sin resultados.</p>' : '');
      pintarMinis(box);
    };
    pintarComps(); pintarRes();
    q('#kBus', box).oninput = e => { buscar = e.target.value; pintarRes(); };
    q('#kRes', box).onclick = e => { const b = e.target.closest('[data-kadd]'); if (!b) return; k.componentes.push({ productoId: b.dataset.kadd, cantidad: 1, talla: '' }); buscar = ''; q('#kBus', box).value = ''; pintarComps(); pintarRes(); };
    q('#kComps', box).addEventListener('input', e => { const i = e.target.dataset.kcant; if (i != null) { k.componentes[i].cantidad = Math.max(1, Math.floor(num(e.target.value)) || 1); resumen(); } });
    q('#kComps', box).addEventListener('change', e => { const i = e.target.dataset.ktalla; if (i != null) { k.componentes[i].talla = e.target.value; resumen(); } });
    q('#kComps', box).addEventListener('click', e => { const b = e.target.closest('[data-kquitar]'); if (b) { k.componentes.splice(+b.dataset.kquitar, 1); pintarComps(); } });
    q('#kPrecio', box).oninput = resumen;
    q('#kDesdeCat', box).onclick = () => { const estado = { ...kit, nombre: q('#kNom', box).value.trim(), precio: num(q('#kPrecio', box).value) || '', ocultoCatalogo: q('#kOculto', box).checked, fotoId: fotoNueva || (quitarFoto ? null : K.fotoPropiaKit(k)), fotoPropia: !!(fotoNueva || (!quitarFoto && K.fotoPropiaKit(k))), componentes: k.componentes }; cerrar(); armarKitDesdeCatalogo(estado); };
    qa('.foto-input', box).forEach(inp => (inp.onchange = async e => {
      const file = e.target.files[0]; if (!file) return; e.target.value = '';
      try { fotoNueva = await guardarFoto(file); quitarFoto = false; const fo = await obtenerFoto(fotoNueva); q('#kFoto', box).innerHTML = `<img src="${fo.img}" alt="Foto del kit">`; } catch (err) { toast(err.message, true); }
    }));
    q('#kQuitarFoto', box)?.addEventListener('click', () => { quitarFoto = true; fotoNueva = null; q('#kFoto', box).innerHTML = `<span class="sin-foto">${icon('caja')}<small>Sin foto</small></span>`; q('#kFotoNota', box).textContent = 'Se mostrarán las fotos de sus artículos en pequeño.'; q('#kQuitarFoto', box).remove(); });
    q('#kDel', box)?.addEventListener('click', async () => {
      if (!(await confirmar(`Se eliminará el kit ${k.nombre}. Las consignaciones y ventas que ya lo tienen no cambian.`, 'Eliminar kit'))) return;
      S.borrar('kits', k.id); cerrar(); toast('Kit eliminado'); despues?.();
    });
    q('#fkit', box).onsubmit = ev => {
      ev.preventDefault();
      const nombre = q('#kNom', box).value.trim(), precio = num(q('#kPrecio', box).value);
      if (!nombre) return toast('Escribe el nombre del kit', true);
      if (k.componentes.length < 1 || (k.componentes.length === 1 && Number(k.componentes[0].cantidad) < 2)) return toast('Un kit lleva al menos dos artículos', true);
      if (!(precio > 0)) return toast('Escribe el precio del kit', true);
      const fotoId = fotoNueva || (quitarFoto ? null : K.fotoPropiaKit(k));
      const g = S.guardar('kits', { ...kit, nombre, precio, fotoId, fotoPropia: !!fotoId, ocultoCatalogo: q('#kOculto', box).checked, componentes: k.componentes.map(c => ({ productoId: c.productoId, cantidad: Number(c.cantidad), talla: c.talla || '' })) });
      cerrar(); toast(k.id ? 'Kit actualizado' : 'Kit creado'); despues?.(g);
    };
  });
}
