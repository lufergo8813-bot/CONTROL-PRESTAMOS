// Vendedores: ven solo su mercancía en consignación y reportan ventas y devoluciones, que la administradora confirma.
import * as C from './calc.js';
import * as S from './store.js';
import * as Cont from './continuidad.js';
import { personaVend, entrarEnsayo, esPrueba } from './ensayo.js';
import { enlazarFila, botonTodas, dialogoCategorias } from './categorias-ui.js';
import { icon, avatar } from './ui.js';
import { inventario } from './pdf.js';
import { pintarMinis, obtenerFoto, fotoLista } from './fotos.js';
import { $app, esc, q, qa, dec, money, F, Fc, num, toast, modal, confirmar, chip, chipScore, vacio, abonosDe, persona } from './comun.js';
import { chipVence, diasAlerta } from './inventario-ui.js';
import * as KV from './kits-vendedor.js';

export const TIPO_REPORTE = { venta: 'Venta', devolucion: 'Devolución' };
export const reportesDe = id => S.listar('reportes').filter(r => r.prestamoId === id);
export const reportesPendientes = () => S.listar('reportes').filter(r => r.estado === 'pendiente' && r.tipo !== 'pedido');
/** ¿Este vendedor tiene permiso para ver el catálogo general? (lo da la administradora en Usuarios) */
export function puedeVerCatalogo(pid, preview = false) {
  if (!pid) return false;
  if (preview) return S.ajustes().catalogoVendedores !== false && !!S.obtener('personas', pid)?.catalogoGeneral;
  return !!S.listar('vista_vendedor').find(v => v.tipo === 'permisos' && v.personaId === pid)?.catalogoGeneral;
}
export const pedidosPendientes = () => S.listar('reportes').filter(r => r.estado === 'pendiente' && r.tipo === 'pedido');
/** Artículos del catálogo general publicado para los vendedores. */
const articulosGenerales = () => S.listar('vista_vendedor').filter(v => v.tipo === 'catalogo')
  .map(v => ({ productoId: v.productoId, nombre: v.nombre, precio: Number(v.precio || 0), fotoId: v.fotoId || null, usado: !!v.usado, categoria: v.categoria || '', tallasOrden: (v.tallas || []).map(t => [t, null]), total: null, esKit: !!v.esKit, contenido: v.contenido || [], fotos: v.fotos || [] }))
  .sort((a, b) => a.nombre.localeCompare(b.nombre));

/** Igual que la copia del servidor (vista_vendedor): sin costo, notas, recordatorios ni datos de la persona. */
function comoVendedor(p) {
  const { id, personaId, codigo, fecha, fechaLimite, monto, cobraInteres, interes, mora, plan, prestadoPor, deleted } = p;
  return { id, prestamoId: id, clase: 'consignacion', personaId, personaNombre: persona(personaId).nombre, codigo, fecha, fechaLimite, monto, cobraInteres, interes, mora, plan, prestadoPor, deleted,
    productos: (p.productos || []).map(({ descripcion, cantidad, valorUnitario, vence, lote, fotoId, talla, condicion, productoId, kitId, kitNombre, kitCant, kitFotoId }) => ({ descripcion, cantidad, valorUnitario, vence, lote, fotoId, talla, condicion, productoId, kitId, kitNombre, kitCant, kitFotoId })) };
}
/** Consignaciones que ve el vendedor (copia sin costos que prepara el servidor), o las de una persona en la vista previa. */
function misConsignaciones(preview) {
  if (preview) return S.listar('prestamos').filter(p => p.clase === 'consignacion' && p.personaId === preview).map(comoVendedor);
  return S.listar('vista_vendedor').filter(v => v.tipo === 'consignacion').map(v => ({ ...v, id: v.prestamoId, vistaId: v.id }));
}
/** Personas a las que se les ha entregado mercancía en consignación (para la vista previa). */
/** Vendedores para elegir en "Ver como": última lista conocida de usuarios vendedores + quienes tienen mercancía + el de prueba. */
const CACHE_VEND = 'prestamos_vendedores_v1';
export const vendedoresGuardados = () => { try { return JSON.parse(localStorage.getItem(CACHE_VEND) || '[]'); } catch { return []; } };
export const guardarVendedores = l => { try { localStorage.setItem(CACHE_VEND, JSON.stringify(l)); } catch { /* nada */ } };
export function vendedoresConocidos() {
  const m = new Map();
  for (const v of vendedoresGuardados()) if (S.obtener('personas', v.id)) m.set(v.id, { ...v, nombre: S.obtener('personas', v.id).nombre || v.nombre });
  for (const v of personasConConsignacion()) if (!m.has(v.id)) m.set(v.id, { id: v.id, nombre: v.nombre });
  for (const p of S.listar('personas')) if (p.prueba) m.set(p.id, { id: p.id, nombre: p.nombre, prueba: true });
  return [...m.values()].sort((a, b) => (b.prueba ? 1 : 0) - (a.prueba ? 1 : 0) || a.nombre.localeCompare(b.nombre));
}
export const personasConConsignacion = () => {
  const m = {};
  for (const p of S.listar('prestamos')) if (p.clase === 'consignacion') m[p.personaId] = (m[p.personaId] || 0) + 1;
  return Object.entries(m).map(([id, n]) => ({ id, n, nombre: persona(id).nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
};
/** Unidades que ya están reportadas y aún sin confirmar, por ítem. */
function pendientesPorItem(id) {
  const m = {};
  for (const r of reportesDe(id)) if (r.estado === 'pendiente') for (const d of r.detalle || []) m[d.i] = (m[d.i] || 0) + Number(d.cantidad || 0);
  return m;
}
const mini = id => `<span class="mini-foto">${id ? `<img data-foto="${esc(id)}" alt="" hidden>` : ''}<span class="sin-foto">${icon('caja')}</span></span>`;
const chipReporte = r => r.estado === 'confirmado' ? '<span class="chip ok">Confirmado</span>' : r.estado === 'rechazado' ? '<span class="chip bad">No aceptado</span>' : '<span class="chip warn">Por confirmar</span>';
function chipLimite(f) {
  if (!f) return '';
  const d = Math.round((new Date(f + 'T00:00:00') - new Date(C.hoyISO() + 'T00:00:00')) / 86400000);
  return d < 0 ? `<span class="chip bad">Venció hace ${-d} día(s)</span>` : d === 0 ? '<span class="chip warn">Vence hoy</span>' : `<span class="chip ${d <= 7 ? 'warn' : 'done'}">Faltan ${d} día(s)</span>`;
}

let pestanaVend = 'catalogo', modoCliente = false, buscarCat = '';

export function vistaVendedor(opts = {}) {
  const preview = opts.preview || null, repintar = () => vistaVendedor(opts);
  // ensayo: con el vendedor de prueba se puede hacer todo, como él; con un vendedor real solo se mira
  const ensayo = entrarEnsayo(preview), bloqueado = !!preview && !ensayo;
  const hoy = C.hoyISO();
  const lista = misConsignaciones(preview).map(p => {
    const movs = abonosDe(p.id), e = C.estadoCuenta(p, movs, hoy, dec()), inv = inventario(p, movs), pend = pendientesPorItem(p.id);
    const repPend = reportesDe(p.id).filter(r => r.estado === 'pendiente');
    return { p, movs, e, inv, pend, repPend, enPoder: inv.reduce((s, x) => s + x.enPoder, 0), valorPoder: inv.reduce((s, x) => s + x.enPoder * x.valorUnitario, 0) };
  }).sort((a, b) => String(a.p.fechaLimite).localeCompare(String(b.p.fechaLimite)));
  const activas = lista.filter(x => x.e.estado !== 'pagado' || x.enPoder > 0 || x.repPend.length);
  const terminadas = lista.filter(x => !activas.includes(x));
  const nombre = lista[0]?.p.personaNombre || (preview ? S.obtener('personas', preview)?.nombre : S.syncCfg().nombre) || '';
  const sc = C.scorePersona(lista.map(x => ({ prestamo: x.p, abonos: x.movs })), hoy, dec());
  const sum = f => activas.reduce((s, x) => s + f(x), 0);

  $app.onclick = null;
  document.body.classList.toggle('modo-cliente', pestanaVend === 'catalogo' && modoCliente);
  const opcionesVer = vendedoresConocidos();
  if (preview && !opcionesVer.some(x => x.id === preview)) opcionesVer.unshift({ id: preview, nombre: persona(preview).nombre });
  const banner = preview ? `<div class="preview-bar${ensayo ? ' ensayo' : ''}"><span>${icon('persona')}<b>${ensayo ? 'Ensayo' : 'Vista previa'} como ${esc(persona(preview).nombre)}</b><small>${ensayo ? 'Aquí todo se guarda de verdad, como si lo hiciera el vendedor. Al terminar, usa "Borrar ensayo".' : 'Así ve la app este vendedor. Aquí no se guardan reportes.'}</small></span>
    <select id="pvPersona" aria-label="Ver como">${opcionesVer.map(x => `<option value="${x.id}" ${x.id === preview ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select><a class="btn sm" href="#/ver-vendedor">Salir</a></div>` : '';
  // En la vista previa, el catálogo general es el que se publicaría (calculado aquí mismo)
  const permiso = puedeVerCatalogo(preview || personaVend(), !!preview);
  const generales = !permiso ? [] : preview ? (opts.generales || []) : articulosGenerales();
  if (pestanaVend === 'general') pestanaVend = 'catalogo';
  const tabs = `<div class="tabs vend-tabs" role="tablist"><button data-vtab="catalogo" class="${pestanaVend === 'catalogo' ? 'on' : ''}">${icon('caja')}Catálogo</button><button data-vtab="cuenta" class="${pestanaVend === 'cuenta' ? 'on' : ''}">${icon('dinero')}Mi cuenta</button></div>`;
  const enlazar = () => {
    qa('[data-vtab]').forEach(b => (b.onclick = () => { pestanaVend = b.dataset.vtab; modoCliente = false; repintar(); }));
    q('#pvPersona')?.addEventListener('change', e => { location.hash = '#/ver-vendedor/' + e.target.value; });
  };
  const vend = { doc: preciosDe(preview || personaVend()), editable: !bloqueado };
  const primer = nombre ? esc(nombre.split(' ')[0]) + ', estos' : 'Estos';
  if (pestanaVend === 'catalogo') {
    const asignados = lista.filter(x => x.e.estado !== 'pagado' || x.enPoder > 0);
    const propios = articulosCatalogo(asignados), lib = KV.libres(asignados);
    const kitsV = (vend.doc?.kits || []).map(k => KV.articuloKitV(k, lib));
    // un kit completo se vende ya; uno incompleto va a "Para pedir" (al cliente, como encargo si lo que falta se puede pedir)
    const pedibles = new Set(generales.map(g => g.productoId));
    const kitsListos = kitsV.filter(a => a.total > 0), kitsFaltan = kitsV.filter(a => !(a.total > 0) && (!modoCliente || a.faltan.every(it => it.productoId && pedibles.has(it.productoId))));
    // armar un kit: se marcan los artículos en el catálogo y luego se completa el formulario
    const aItemKV = ({ a, cant, talla }) => ({ clave: claveSel(a), productoId: a.productoId || '', nombre: a.nombre, cantidad: cant, talla: talla || '', fotoId: a.fotoId || null, precioBase: Number(a.precio || 0) });
    const deItemKV = it => ({ a: { productoId: it.productoId, nombre: it.nombre, precio: it.precioBase, fotoId: it.fotoId }, cant: Number(it.cantidad || 1), talla: it.talla || '' });
    const editarKV = (k, precioInicial) => KV.editarKitV(k, { arts: [...propios, ...generales], doc: preciosDe(personaVend()), guardar: guardarPrecios, despues: repintar, precioInicial,
      desdeCatalogo: estado => { iniciarSeleccionKit({ items: estado.items.map(deItemKV), continuar: its => editarKV({ ...estado, items: its.map(aItemKV) }, estado.precio) }); pestanaVend = 'catalogo'; repintar(); window.scrollTo(0, 0); } });
    Cont.registrarAbridor('kitv', (ref, est) => est?.k && editarKV(est.k, est.precio));
    const armarDesdeCatalogo = () => { iniciarSeleccionKit({ continuar: its => editarKV({ nombre: '', items: its.map(aItemKV) }) }); repintar(); window.scrollTo(0, 0); };
    const tiene = new Map(propios.filter(a => a.productoId).map(a => [a.productoId, a.total]));
    const paraPedir = generales.map(g => ({ ...g, yaTienes: tiene.get(g.productoId) || 0 })).filter(g => !modoCliente || !g.yaTienes);
    vistaCatalogo({ secciones: [
        { id: 'mia', titulo: modoCliente ? 'Disponible' : 'Tu mercancía', ayuda: modoCliente ? '' : 'Lo que tienes para vender ya.', arts: [...kitsListos, ...propios] },
        { id: 'pedir', titulo: modoCliente ? 'Disponible por encargo' : 'Para pedir', ayuda: modoCliente ? 'Se consigue en pocos días.' : 'No lo tienes: tócalo y pídelo.', arts: [...kitsFaltan, ...paraPedir] }],
      pedir: a => (bloqueado ? toast('Es una vista previa: el vendedor pide desde su propia app', true) : dialogoPedido(a)),
      banner, tabs, repintar, vend,
      armarKit: vend.editable ? armarDesdeCatalogo : null,
      kitAcciones: vend.editable ? { editar: a => editarKV(a.kitV), reportar: a => KV.reportarVentaKit(a, asignados, { despues: repintar }), pedir: a => KV.pedirFaltantes(a, generales) } : null, titulo: 'Catálogo', intro: generales.length ? `${primer} son los artículos que tienes para vender; abajo, lo que puedes pedir.` : `${primer} son los artículos que tienes para vender. Toca uno para verlo en grande.`, mostrarCantidad: true,
      vacioTxt: asignados.length ? 'Ya vendiste o devolviste toda la mercancía. ¡Buen trabajo!' : 'Todavía no tienes mercancía asignada.' });
    enlazar(); return;
  }
  $app.innerHTML = `${banner}<div class="cabecera"><div><h1>${nombre ? 'Hola, ' + esc(nombre.split(' ')[0]) : 'Mi mercancía'}</h1><p>Lo que tienes en consignación. Reporta aquí lo que vendas o devuelvas.</p></div></div>${tabs}
    ${lista.length ? `<div class="mosaico" style="margin-top:0">
      <div class="tile t-lav"><div class="et">${icon('caja')}En tu poder</div><div class="val">${sum(x => x.enPoder)} und.</div><small>${money(sum(x => x.valorPoder))}</small></div>
      <div class="tile t-rosa"><div class="et">${icon('dinero')}Debes hoy</div><div class="val">${money(sum(x => x.e.totalParaSaldar))}</div>${sum(x => x.e.moraPendiente) ? `<small>Incluye mora ${money(sum(x => x.e.moraPendiente))}</small>` : ''}</div>
      <div class="tile t-durazno"><div class="et">${icon('calendario')}Por confirmar</div><div class="val">${money(sum(x => x.repPend.filter(r => r.tipo === 'venta').reduce((s, r) => s + Number(r.valor || 0), 0)))}</div><small>${sum(x => x.repPend.length)} reporte(s)</small></div>
      <div class="tile t-menta"><div class="et">${icon('check')}Tu puntaje</div><div class="val" style="font-size:16px">${chipScore(sc)}</div><small>Según tus consignaciones</small></div>
    </div>` : ''}
    ${activas.length ? activas.map(tarjeta).join('') : `<div class="panel">${vacio('billetera', lista.length ? 'No tienes mercancía pendiente. ¡Todo al día!' : 'Todavía no tienes mercancía asignada. Cuando te entreguen productos en consignación, aparecerán aquí después de sincronizar.')}</div>`}
    ${terminadas.length ? `<details class="panel" style="margin-top:14px"><summary><b>Consignaciones terminadas (${terminadas.length})</b></summary>${terminadas.map(tarjeta).join('')}</details>` : ''}
    ${misPedidosHTML(preview, bloqueado)}
    <p class="hint">Lo que reportas queda <b>por confirmar</b> hasta que la administradora reciba el dinero o los productos. Solo entonces se descuenta de lo que debes.</p>`;
  pintarMinis($app); enlazar();
  $app.onclick = async e => {
    const b = e.target.closest('[data-rep]');
    if (b && bloqueado) return toast('Es una vista previa: el vendedor reporta desde su propia app', true);
    if (b) return dialogoReporte(lista.find(x => x.p.id === b.dataset.id), b.dataset.rep);
    const an = e.target.closest('[data-anular]');
    if (an && bloqueado) return toast('Es una vista previa: no se cambian reportes', true);
    if (an && await confirmar('Se anulará. Podrás hacerlo de nuevo si te equivocaste.', 'Anular')) { S.borrar('reportes', an.dataset.anular); toast('Anulado'); repintar(); }
  };
}

function tarjeta({ p, e, inv, pend, movs, enPoder }) {
  const reps = reportesDe(p.id).sort((a, b) => String(b.fecha + b.creado).localeCompare(String(a.fecha + a.creado)));
  const confirmados = new Set(reps.map(r => r.abonoId).filter(Boolean));
  const hist = [
    ...reps.map(r => ({ fecha: r.fecha, html: `<div class="fila"><div class="cuerpo"><div class="t1">${TIPO_REPORTE[r.tipo]} reportada · ${Fc(r.fecha)}</div><div class="t2">${(r.detalle || []).map(d => `${d.cantidad} × ${esc(p.productos[d.i]?.descripcion || '')}`).join(', ')}${r.nota ? ' · ' + esc(r.nota) : ''}${r.estado === 'rechazado' && r.motivo ? `<br><b>Motivo:</b> ${esc(r.motivo)}` : ''}</div></div>
      <div class="lado">${money(r.valor)}<small>${chipReporte(r)}</small>${r.estado === 'pendiente' ? `<button class="btn sm ghost" data-anular="${r.id}">Anular</button>` : ''}</div></div>` })),
    ...movs.filter(m => !m.deleted && !confirmados.has(m.id)).map(m => ({ fecha: m.fecha, html: `<div class="fila"><div class="cuerpo"><div class="t1">${m.tipo === 'devolucion' ? 'Devolución recibida' : 'Pago recibido'} · ${Fc(m.fecha)}</div><div class="t2">${(m.detalle || []).map(d => `${d.cantidad} × ${esc(p.productos[d.i]?.descripcion || '')}`).join(', ')}</div></div><div class="lado">${money(m.valor)}<small><span class="chip ok">Registrado</span></small></div></div>` })),
  ].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  return `<section class="panel vend-cons" style="margin-top:14px">
    <div class="vend-top"><div><b>${esc(p.codigo || 'Consignación')}</b><div class="muted">Entregada el ${F(p.fecha)} · Plazo hasta el ${F(p.fechaLimite)}</div></div><div>${chipLimite(p.fechaLimite)} ${chip(e.estado)}</div></div>
    <div class="desglose"><div>Debes hoy<b>${money(e.totalParaSaldar)}</b></div><div>Ya pagado<b>${money(e.pagado)}</b></div>${e.devuelto ? `<div>Devuelto<b>${money(e.devuelto)}</b></div>` : ''}${e.moraPendiente ? `<div class="rojo">Mora<b>${money(e.moraPendiente)}</b></div>` : ''}</div>
    ${e.moraPendiente ? '<div class="alerta">El plazo venció: lo que no has pagado ni devuelto genera intereses de mora hasta que lo hagas.</div>' : ''}
    <div class="lista" style="box-shadow:none;padding:0;margin-top:12px">${inv.map((x, i) => `<div class="fila">${mini(x.fotoId)}
      <div class="cuerpo"><div class="t1">${esc(x.descripcion)}</div><div class="t2">${money(x.valorUnitario)} c/u${x.vence ? ' ' + chipVence(x.vence, diasAlerta()) : ''}<br>Recibiste ${x.cantidad} · vendiste ${x.vendido} · devolviste ${x.devuelto}${pend[i] ? `<br><span class="chip warn">${pend[i]} por confirmar</span>` : ''}</div></div>
      <div class="lado">${x.enPoder} und.<small>en tu poder</small></div></div>`).join('')}</div>
    ${enPoder > 0 ? `<div class="acciones"><button class="btn pri" data-rep="venta" data-id="${p.id}">${icon('dinero')}Reportar venta</button><button class="btn" data-rep="devolucion" data-id="${p.id}">${icon('atras')}Reportar devolución</button></div>` : ''}
    ${hist.length ? `<h3 style="margin:16px 0 6px">Movimientos</h3><div class="lista" style="box-shadow:none;padding:0">${hist.map(h => h.html).join('')}</div>` : ''}
  </section>`;
}

function dialogoReporte(x, tipo) {
  if (!x) return;
  const { p, inv, pend } = x, esDev = tipo === 'devolucion';
  const disp = inv.map((it, i) => Math.max(0, it.enPoder - (pend[i] || 0)));
  if (!disp.some(d => d > 0)) return toast('Todo lo que tienes ya está reportado y espera confirmación', true);
  modal(`<h2>${esDev ? 'Reportar devolución' : 'Reportar venta'}</h2>
    <p class="muted" style="margin-top:-6px">${esDev ? 'Indica qué productos vas a devolver. Se confirman cuando la administradora los reciba.' : 'Indica qué vendiste. Se confirma cuando la administradora reciba el dinero.'}</p>
    <form id="frep" novalidate><div class="tabla"><table><thead><tr><th>Producto</th><th class="num">Disponible</th><th class="num">${esDev ? 'Devuelvo' : 'Vendí'}</th></tr></thead><tbody>
      ${inv.map((it, i) => `<tr><td>${esc(it.descripcion)}<div class="muted">${money(it.valorUnitario)} c/u</div></td><td class="num">${disp[i]}</td><td class="num"><input class="mini" type="number" min="0" max="${disp[i]}" step="any" inputmode="decimal" data-i="${i}" ${disp[i] ? '' : 'disabled'} aria-label="Cantidad de ${esc(it.descripcion)}"></td></tr>`).join('')}
    </tbody></table></div>
    <div class="f2"><div><label>${esDev ? 'Valor de lo devuelto' : 'Valor a pagar'}</label><div class="grande monto" id="repValor">${money(0)}</div></div>
      <div><label for="repFecha">Fecha</label><input id="repFecha" type="date" value="${C.hoyISO()}" max="${C.hoyISO()}"></div></div>
    <label for="repNota">${esDev ? 'Nota (opcional)' : '¿Cómo vas a pagar? (opcional)'}</label><input id="repNota" placeholder="${esDev ? 'Ej.: la entrego el viernes' : 'Ej.: transferencia a Nequi'}">
    <div class="acciones"><button class="btn pri">${icon('check')}Enviar reporte</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    const f = q('#frep', box);
    const cant = () => inv.map((it, i) => ({ i, cantidad: num(q(`[data-i="${i}"]`, box).value) })).filter(d => d.cantidad > 0);
    const valor = () => cant().reduce((s, d) => s + d.cantidad * inv[d.i].valorUnitario, 0);
    f.addEventListener('input', () => { q('#repValor', box).textContent = money(valor()); });
    f.onsubmit = ev => {
      ev.preventDefault();
      const detalle = cant();
      if (!detalle.length) return toast('Escribe la cantidad de al menos un producto', true);
      if (detalle.some(d => d.cantidad > disp[d.i])) return toast('Hay cantidades mayores a las disponibles', true);
      const fecha = q('#repFecha', box).value || C.hoyISO();
      if (fecha > C.hoyISO()) return toast('La fecha no puede ser futura', true);
      S.guardar('reportes', { prestamoId: p.id, tipo, fecha, detalle, valor: valor(), nota: q('#repNota', box).value.trim(), estado: 'pendiente', autor: S.syncCfg().session?.email || '' });
      cerrar(); toast(esDev ? 'Devolución reportada: queda por confirmar' : 'Venta reportada: queda por confirmar'); vistaVendedor({});
    };
  });
}

// ---------- lado de la administradora / socia ----------
/** Bloque con los reportes pendientes de una consignación (detalle). */
export function bloqueReportes(p, { confirmar: alConfirmar, rechazar: alRechazar }) {
  const reps = reportesDe(p.id).filter(r => r.estado === 'pendiente');
  if (!reps.length) return '';
  return `<section class="panel reportes-pend"><div class="t"><b>${icon('calendario')} ${reps.length} reporte(s) del vendedor por confirmar</b></div>
    ${reps.map(r => `<div class="fila"><div class="cuerpo"><div class="t1">${TIPO_REPORTE[r.tipo]} · ${Fc(r.fecha)} · ${money(r.valor)}</div>
      <div class="t2">${(r.detalle || []).map(d => `${d.cantidad} × ${esc(p.productos[d.i]?.descripcion || '')}`).join(', ')}${r.nota ? ' · “' + esc(r.nota) + '”' : ''}</div></div>
      <div class="acc-rep"><button class="btn sm pri" data-conf="${r.id}">${icon('check')}Confirmar</button><button class="btn sm ghost" data-rech="${r.id}">No aceptar</button></div></div>`).join('')}
    <p class="hint">Confirma una venta cuando recibas el dinero y una devolución cuando recibas los productos. Al confirmar puedes corregir valores y elegir la cuenta.</p></section>`;
}

/** Pide el motivo y marca el reporte como no aceptado. */
export function rechazarReporte(id, despues) {
  const r = S.obtener('reportes', id); if (!r) return;
  const ped = r.tipo === 'pedido';
  modal(`<h2>${ped ? 'Pedido no disponible' : 'No aceptar el reporte'}</h2><p class="muted">El vendedor verá el motivo en su app.</p>
    <label for="motivo">Motivo</label><input id="motivo" placeholder="${ped ? 'Ej.: ya no queda en esa talla' : 'Ej.: no he recibido la transferencia'}">
    <div class="acciones"><button class="btn dan" id="rechOk">No aceptar</button><button class="btn ghost" data-cerrar>Cancelar</button></div>`, (box, cerrar) => {
    q('#rechOk', box).onclick = () => {
      S.guardar('reportes', { ...r, estado: 'rechazado', motivo: q('#motivo', box).value.trim(), revisadoEn: new Date().toISOString() });
      cerrar(); toast(ped ? 'Pedido marcado como no disponible' : 'Reporte no aceptado'); despues?.();
    };
  });
}

/** Tarjeta de inicio con todos los reportes pendientes. */
export function avisoReportesInicio() {
  const reps = reportesPendientes(); if (!reps.length) return '';
  const porCons = {};
  for (const r of reps) (porCons[r.prestamoId] = porCons[r.prestamoId] || []).push(r);
  return `<h2>Reportes de vendedores por confirmar</h2><div class="lista">${Object.entries(porCons).map(([id, rs]) => {
    const p = S.obtener('prestamos', id); if (!p) return '';
    const per = persona(p.personaId);
    return `<a class="fila" href="#/prestamo/${id}">${avatar(per.nombre)}<div class="cuerpo"><div class="t1">${esc(per.nombre)}</div><div class="t2">${esc(p.codigo || '')} · ${rs.map(r => TIPO_REPORTE[r.tipo].toLowerCase()).join(', ')}</div></div>
      <div class="lado">${money(rs.reduce((s, r) => s + Number(r.valor || 0), 0))}<small>${rs.length} por confirmar</small></div></a>`;
  }).join('')}</div>`;
}

// ---------- Catálogo para mostrar a los clientes ----------
const limpiarNombre = d => String(d || '').replace(/\s*\(lote [^)]*\)/gi, '').replace(/\s*\(talla [^)]*\)/gi, '').trim();
const tallaDe = it => it.talla || (String(it.descripcion || '').match(/\(talla ([^)]*)\)/i) || [])[1] || '';
const ORDEN_T = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const ordT = t => { const i = ORDEN_T.indexOf(String(t).toUpperCase()); return i < 0 ? 100 : i; };

/** Artículos disponibles del vendedor, agrupados por producto (foto + nombre + precio) con sus tallas. */
function articulosCatalogo(lista) {
  const m = new Map(), km = new Map();
  for (const { p, inv, pend } of lista) inv.forEach((x, i) => {
    const disp = x.enPoder - (pend[i] || 0), it = p.productos[i] || {};
    if (it.kitId) { // los artículos de un kit se muestran juntos, como el kit
      const g = km.get(it.kitId) || { nombre: it.kitNombre || 'Kit', fotoId: it.kitFotoId || null, fotos: [], comps: {} };
      if (!g.fotoId && x.fotoId && !g.fotos.includes(x.fotoId) && g.fotos.length < 4) g.fotos.push(x.fotoId);
      const ck = `${it.productoId || limpiarNombre(x.descripcion)}|${tallaDe(it)}`;
      const c = g.comps[ck] || (g.comps[ck] = { disp: 0, cant: Number(it.kitCant || 1), unit: Number(x.valorUnitario || 0), nombre: limpiarNombre(x.descripcion).replace(/^Kit [^:]*:\s*/, '') });
      c.disp += Math.max(0, disp); km.set(it.kitId, g); return;
    }
    if (disp <= 0) return;
    const nombre = limpiarNombre(x.descripcion), k = `${x.fotoId || ''}|${nombre.toLowerCase()}|${x.valorUnitario}`;
    const a = m.get(k) || { productoId: it.productoId || '', nombre, precio: x.valorUnitario, fotoId: x.fotoId || null, usado: false, tallas: {}, total: 0, vence: '' };
    const t = tallaDe({ ...it, descripcion: x.descripcion });
    if (t) a.tallas[t] = (a.tallas[t] || 0) + disp;
    a.total += disp; a.usado = a.usado || it.condicion === 'usado';
    if (x.vence && (!a.vence || x.vence < a.vence)) a.vence = x.vence;
    m.set(k, a);
  });
  const kitsArts = [...km.entries()].map(([id, g]) => {
    const cs = Object.values(g.comps);
    return { productoId: 'kit:' + id, esKit: true, nombre: g.nombre, fotoId: g.fotoId, fotos: g.fotoId ? [] : g.fotos, usado: false, categoria: 'Kits', tallasOrden: [], vence: '',
      precio: Math.round(cs.reduce((s, c) => s + c.unit * c.cant, 0)), contenido: cs.map(c => `${c.nombre} × ${c.cant}`), total: Math.min(...cs.map(c => Math.floor(c.disp / c.cant))) };
  }).filter(a => a.total > 0);
  return [...kitsArts, ...[...m.values()].map(a => ({ ...a, tallasOrden: Object.entries(a.tallas).sort((x, y) => ordT(x[0]) - ordT(y[0]) || x[0].localeCompare(y[0], 'es', { numeric: true })) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))];
}

const iniciales = n => esc(String(n).split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase());
const tonos = ['#e9e5ff', '#ffe3d3', '#d4f2e6', '#dceaff', '#fcd9e4', '#fff2c9'];
const tono = n => tonos[[...String(n)].reduce((s, c) => s + c.charCodeAt(0), 0) % tonos.length];

// ---------- Precios propios del vendedor (para sus clientes) ----------
const idPrecios = pid => 'pv-' + pid;
export const preciosDe = pid => (pid && S.obtener('reportes', idPrecios(pid))) || null;
export const todosLosPrecios = () => S.listar('reportes').filter(r => r.tipo === 'precios');
export const claveArt = a => a.productoId || 'n:' + String(a.nombre).toLowerCase();
const redondearMil = v => Math.ceil(v / 1000) * 1000;
/** Precio que el vendedor le pone al cliente: el suyo, o su margen general, o null si no tiene. */
export function precioCliente(a, doc) {
  if (!doc) return null;
  const v = Number(doc.precios?.[claveArt(a)] || 0);
  if (v > 0) return v;
  // orden: precio propio del artículo > % de su categoría > % general
  const mc = Number(doc.margenCat?.[(a.categoria || '').trim()] || 0);
  const mg = mc > 0 ? mc : Number(doc.margen || 0);
  return mg > 0 ? redondearMil(a.precio * (1 + mg / 100)) : null;
}
export function guardarPrecios({ precios = {}, ...resto }) {
  const pid = personaVend();
  if (!pid) return toast('Tu usuario no está ligado a una persona. Pídeselo a la administradora.', true), false;
  const d = preciosDe(pid) || { id: idPrecios(pid), tipo: 'precios', personaId: pid, precios: {}, margen: 0 };
  S.guardar('reportes', { ...d, ...resto, precios: { ...(d.precios || {}), ...precios }, autor: S.syncCfg().session?.email || '' });
  return true;
}
function dialogoMisPrecios(repintar, cats = []) {
  const d = preciosDe(personaVend()) || {}, mc = d.margenCat || {};
  const lista = [...new Set([...cats, ...Object.keys(mc)])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  modal(`<h2>Mis precios</h2><p class="muted" style="margin-top:-6px">Cuando muestras el catálogo a un cliente, ve tu precio. Se usa en este orden: el precio que le pongas a un artículo (ábrelo y escríbelo), luego el % de su categoría y, si no hay, tu % general.</p>
    <form id="fmp" novalidate><label for="mpMargen">% general sobre lo que te cuesta</label><input id="mpMargen" type="number" inputmode="decimal" min="0" step="any" value="${esc(d.margen || '')}" placeholder="Ej.: 30">
    <p class="hint">Se redondea al mil siguiente. Ej.: con 30%, algo que te cuesta $50.000 se muestra a $65.000. Déjalo vacío para mostrar lo que te cuesta.</p>
    ${lista.length ? `<label>% por categoría <span class="muted">(opcional; vacío = usa el general)</span></label>
    <div class="tabla"><table><tbody>${lista.map(c => `<tr><td>${esc(c)}</td><td class="num" style="width:120px"><input type="number" inputmode="decimal" min="0" step="any" data-mcat="${esc(c)}" value="${esc(mc[c] || '')}" placeholder="${esc(d.margen || '')}" aria-label="% para ${esc(c)}"></td></tr>`).join('')}</tbody></table></div>` : ''}
    <p class="hint">Tu administradora también ve tus precios.</p>
    <div class="acciones"><button class="btn pri">${icon('check')}Guardar</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    q('#fmp', box).onsubmit = ev => {
      ev.preventDefault();
      const margenCat = {};
      qa('[data-mcat]', box).forEach(inp => { const v = Math.max(0, num(inp.value) || 0); if (v > 0) margenCat[inp.dataset.mcat] = v; });
      if (guardarPrecios({ margen: Math.max(0, num(q('#mpMargen', box).value) || 0), margenCat })) { cerrar(); toast('Precios guardados'); repintar(); }
    };
  });
}

const imgGrande = (id, extra = '') => { const f = fotoLista(id); return f ? `<img src="${f.img || f.mini}" alt="" ${extra}>` : `<img data-grande-foto="${esc(id)}" alt="" loading="lazy" hidden ${extra}>`; };

const fotosListas = a => (a.fotos?.length ? a.fotos.some(fotoLista) : !!(a.fotoId && fotoLista(a.fotoId)));
/** Foto del artículo; un kit del vendedor muestra las fotos de sus artículos en pequeño, en el mismo cuadro. */
const fotoArt = a => a.fotos?.length ? `<span class="collage n${Math.min(4, a.fotos.length)}">${a.fotos.slice(0, 4).map(id => imgGrande(id)).join('')}</span>` : a.fotoId ? imgGrande(a.fotoId) : '';

let catFiltro = '', catScroll = 0, verElegida = false, arrastrado = false;
// iPad: recordar pestaña, modo cliente, búsqueda y categoría del catálogo si la app se cierra
Cont.registrarVista('catalogo', () => ({ pestanaVend, modoCliente, buscarCat, catFiltro, catScroll }),
  v => { if (!v) return; pestanaVend = v.pestanaVend || pestanaVend; modoCliente = !!v.modoCliente; buscarCat = v.buscarCat || ''; catFiltro = v.catFiltro || ''; catScroll = Number(v.catScroll) || 0; });
/** Fila de categorías: conserva dónde quedó, muestra la elegida y permite moverla con flechas, rueda del mouse o arrastrando. */
// estado de la fila de categorías del catálogo, compartido con enlazarFila
const filaCat = {
  get scroll() { return catScroll; }, set scroll(v) { catScroll = v; },
  get centrar() { return verElegida; }, set centrar(v) { verElegida = v; },
  get arrastrado() { return arrastrado; }, set arrastrado(v) { arrastrado = v; },
};
function enlazarCategorias() { enlazarFila(q('#catCats'), q('#catIzq'), q('#catDer'), filaCat); }
// ---------- Armar un kit marcando artículos en el catálogo ----------
let selKit = null; // { items: Map(clave -> { a, cant, talla }), continuar(items) }
export const claveSel = a => a.productoId || 'n:' + String(a.nombre).toLowerCase();
const seleccionable = a => !a.esKit && !a.esKitVend;
/** Entra al modo selección: items ya elegidos (opcional) y qué hacer al tocar Continuar. */
export function iniciarSeleccionKit({ items = [], continuar }) {
  selKit = { items: new Map(items.map(x => [claveSel(x.a), x])), continuar };
  modoCliente = false; buscarCat = ''; catFiltro = '';
}
export const enSeleccionKit = () => !!selKit;
export const cancelarSeleccionKit = () => { selKit = null; };

/**
 * Catálogo visual (fotos grandes, modo cliente, buscar, categorías y compartir).
 * arts: [{ nombre, precio, fotoId, usado, categoria, tallasOrden: [[talla, n|null]], total|null, enConsignacion? }]
 */
export function vistaCatalogo({ arts: artsPlanos = [], secciones = null, banner = '', tabs = '', repintar, titulo = 'Catálogo', intro = '', mostrarCantidad = true, pedir = null, vacioTxt = 'No hay artículos disponibles.', volver = '', vend = null, preciosVend = false, armarKit = null, kitAcciones = null }) {
  const pc = a => (vend ? precioCliente(a, vend.doc) : null);
  const todos = secciones ? secciones.flatMap(sc => sc.arts.map(a => ({ ...a, __sec: sc.id }))) : artsPlanos;
  document.body.classList.toggle('modo-cliente', modoCliente);
  const filtro = buscarCat.trim().toLowerCase();
  const cats = [...new Set(todos.map(a => a.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  if (catFiltro && !cats.includes(catFiltro)) catFiltro = '';
  const arts = todos.filter(a => (!catFiltro || a.categoria === catFiltro) && (!filtro || a.nombre.toLowerCase().includes(filtro) || String(a.categoria || '').toLowerCase().includes(filtro) || a.tallasOrden.some(([t]) => String(t).toLowerCase() === filtro)));
  const sel = selKit;
  const verCant = mostrarCantidad && !modoCliente;
  $app.onclick = null;
  $app.innerHTML = `${modoCliente ? '' : banner}
    ${modoCliente ? `<div class="cat-cliente-top"><div><div class="cat-marca">${esc(S.ajustes().prestamistaNombre || 'Catálogo')}</div><div class="muted">${todos.length} artículo(s) disponibles</div></div><button class="btn sm" id="salirCliente">${icon('atras')}Salir</button></div>`
      : sel ? `<div class="cabecera"><div><h1>Armar kit</h1><p>Toca los artículos que lleva el kit. Usa la búsqueda o las categorías para encontrarlos; con − y + cambias la cantidad.</p></div></div>`
      : `${volver}<div class="cabecera"><div><h1>${esc(titulo)}</h1><p>${esc(intro)}</p></div>${armarKit ? `<button class="btn" id="armarKit">${icon('mas')}Armar kit</button>` : ''}</div>${tabs}`}
    ${todos.length ? `<div class="cat-barra">
        <label class="cat-buscar">${icon('buscar')}<input id="catBuscar" type="search" placeholder="Buscar artículo, categoría o talla" value="${esc(buscarCat)}" aria-label="Buscar en el catálogo"></label>
        ${modoCliente || sel ? '' : `${vend?.editable ? `<button class="btn" id="misPrecios">${icon('dinero')}Mis precios</button>` : ''}<button class="btn pri" id="modoCliente">${icon('persona')}Mostrar a un cliente</button>`}</div>
      ${cats.length > 1 ? `<div class="cat-barra">${botonTodas('catTodas', cats.length)}<div class="cat-cats-wrap"><button type="button" class="cat-flecha izq" id="catIzq" aria-label="Ver categorías anteriores" hidden>‹</button><div class="filtros cat-cats" id="catCats"><button data-catf="" class="${!catFiltro ? 'on' : ''}">Todo</button>${cats.map(c => `<button data-catf="${esc(c)}" class="${catFiltro === c ? 'on' : ''}">${esc(c)}</button>`).join('')}</div><button type="button" class="cat-flecha der" id="catDer" aria-label="Ver más categorías" hidden>›</button></div></div>` : ''}
      ${arts.length ? (secciones ? secciones.map(sc => { const idx = arts.map((a, i) => [a, i]).filter(([a]) => a.__sec === sc.id); return idx.length ? `<section class="cat-sec sec-${sc.id}"><div class="sec-tit"><h2>${esc(sc.titulo)}</h2>${sc.ayuda ? `<small>${esc(sc.ayuda)}</small>` : ''}</div><div class="cat-grid">${idx.map(([a, i]) => tarjeta(a, i)).join('')}</div></section>` : ''; }).join('')
        : `<div class="cat-grid">${arts.map((a, i) => tarjeta(a, i)).join('')}</div>`)
        : '<p class="muted" style="text-align:center;margin:30px 0">No hay artículos con esa búsqueda.</p>'}`
      : `<div class="panel">${vacio('caja', vacioTxt)}</div>`}
    ${sel ? (() => { const its = [...sel.items.values()], n = its.reduce((t, x) => t + x.cant, 0), suma = its.reduce((t, x) => t + Number(x.a.precio || 0) * x.cant, 0);
      return `<div style="height:110px" aria-hidden="true"></div><div class="barra-kit" role="region" aria-label="Kit en preparación"><div><b>${its.length} artículo(s)</b>${n !== its.length ? ` · ${n} unidades` : ''}<br><small>Por separado ${money(suma)}</small></div>
        <button class="btn ghost" id="selCancelar">Cancelar</button><button class="btn pri" id="selContinuar" ${its.length ? '' : 'disabled'}>Continuar</button></div>`; })() : ''}`;
  function tarjeta(a, i) { const propio = pc(a), visible = modoCliente && propio ? propio : a.precio, mia = a.__sec === 'mia', paraPedir = a.__sec === 'pedir'; const it = sel && seleccionable(a) ? sel.items.get(claveSel(a)) : null;
    return `<button class="cat-card ${paraPedir ? 'pedir' : ''} ${sel ? (seleccionable(a) ? (it ? 'selec' : 'selecc-libre') : 'no-selec') : ''}" data-art="${i}" aria-pressed="${it ? 'true' : 'false'}" aria-label="${esc(a.nombre)}, ${esc(money(visible))}${it ? `, en el kit: ${it.cant}` : ''}">
          ${it ? `<span class="sel-cant"><span role="button" data-selmenos="${i}" aria-label="Menos">−</span><b>${it.cant}</b><span role="button" data-selmas="${i}" aria-label="Más">+</span></span>` : ''}
          <span class="cat-foto ${fotosListas(a) ? 'con-foto' : ''}" style="--tono:${tono(a.nombre)}">${fotoArt(a)}${it ? '<span class="sel-check" aria-hidden="true">✓</span>' : ''}<span class="cat-ini">${iniciales(a.nombre)}</span>${a.esKitVend ? `<span class="cat-tag kit">${modoCliente ? 'Kit' : 'Mi kit'}</span>` : a.esKit ? '<span class="cat-tag kit">Kit</span>' : a.usado ? '<span class="cat-tag">Usado</span>' : ''}${a.esKitVend && !a.total && !modoCliente ? '<span class="cat-tag oculto">Te faltan artículos</span>' : ''}${a.oculto && !modoCliente ? '<span class="cat-tag oculto">Oculto a vendedores</span>' : ''}${mia && !modoCliente && a.total > 0 && !a.esKitVend ? `<span class="cat-tag tienes">Tienes ${a.total}</span>` : ''}${paraPedir && modoCliente ? '<span class="cat-tag encargo">Por encargo</span>' : ''}</span>
          <span class="cat-info"><span class="cat-nombre">${esc(a.nombre)}</span><span class="cat-precio">${money(visible)}${vend && !modoCliente ? '<small> te cuesta</small>' : ''}</span>
            ${vend && !modoCliente && propio ? `<span class="cat-propio">Vendes a ${money(propio)}${propio > a.precio ? ` · ganas ${money(propio - a.precio)}` : propio < a.precio ? ' · <b class="pierde">menos de lo que te cuesta</b>' : ''}</span>` : ''}
            ${(a.esKit || a.esKitVend) && a.contenido?.length ? `<span class="cat-disp">${esc(a.contenido.length)} artículo(s)</span>` : ''}
            ${a.tallasOrden.length ? `<span class="cat-tallas">${a.tallasOrden.map(([t]) => `<span>${esc(t)}</span>`).join('')}</span>` : ''}
            ${verCant && a.total != null && !mia ? `<span class="cat-disp">${a.total} disponible(s)${a.enConsignacion ? ` · ${a.enConsignacion} en consignación` : ''}</span>` : ''}
            ${paraPedir && !modoCliente && !sel ? `${a.yaTienes ? `<span class="cat-disp">Ya tienes ${a.yaTienes}</span>` : ''}${a.esKitVend ? (kitAcciones ? `<span class="cat-pedir" data-pedir="${i}" role="button" aria-label="Pedir lo que falta para ${esc(a.nombre)}">${icon('mas')}Pedir lo que falta</span>` : '') : pedir ? `<span class="cat-pedir" data-pedir="${i}" role="button" aria-label="Pedir ${esc(a.nombre)}">${icon('mas')}Pedir</span>` : ''}` : ''}</span></button>`; }
  pintarGrandes($app);
  q('#catBuscar')?.addEventListener('input', e => { buscarCat = e.target.value; const pos = e.target.selectionStart; repintar(); const inp = q('#catBuscar'); if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); } });
  enlazarCategorias();
  q('#catTodas')?.addEventListener('click', () => dialogoCategorias({
    cats: cats.map(c => [c, todos.filter(a => a.categoria === c).length]), activa: catFiltro, unidad: 'artículo',
    elegir: c => { catFiltro = c; verElegida = true; repintar(); },
  }));
  q('#misPrecios')?.addEventListener('click', () => dialogoMisPrecios(repintar, cats));
  q('#armarKit')?.addEventListener('click', () => armarKit());
  q('#selCancelar')?.addEventListener('click', () => { selKit = null; repintar(); });
  q('#selContinuar')?.addEventListener('click', () => { const s0 = selKit; selKit = null; const y = window.scrollY; repintar(); window.scrollTo(0, y); s0.continuar([...s0.items.values()]); });
  q('#modoCliente')?.addEventListener('click', () => { modoCliente = true; repintar(); window.scrollTo(0, 0); });
  q('#salirCliente')?.addEventListener('click', () => { modoCliente = false; repintar(); });
  $app.onclick = e => {
    if (sel) {
      const mas = e.target.closest('[data-selmas]'), menos = e.target.closest('[data-selmenos]');
      if (mas || menos) { const a = arts[+(mas || menos).dataset[mas ? 'selmas' : 'selmenos']], it = sel.items.get(claveSel(a)); if (it) { it.cant += mas ? 1 : -1; if (it.cant < 1) sel.items.delete(claveSel(a)); } return repintar(); }
      const f2 = e.target.closest('[data-catf]'); if (f2) { if (arrastrado) return; catFiltro = f2.dataset.catf; verElegida = true; return repintar(); }
      const c2 = e.target.closest('[data-art]'); if (c2) { const a = arts[+c2.dataset.art]; if (!seleccionable(a)) return toast('Un kit no puede ir dentro de otro kit', true); const k = claveSel(a); if (sel.items.has(k)) sel.items.delete(k); else sel.items.set(k, { a, cant: 1, talla: '' }); return repintar(); }
      return;
    }
    const pd = e.target.closest('[data-pedir]'); if (pd) { e.stopPropagation(); const a = arts[+pd.dataset.pedir]; return a.esKitVend ? kitAcciones?.pedir(a) : pedir?.(a); }
    const f = e.target.closest('[data-catf]'); if (f) { if (arrastrado) return; catFiltro = f.dataset.catf; verElegida = true; return repintar(); }
    const c = e.target.closest('[data-art]'); if (c) verArticulo(arts, +c.dataset.art, { cliente: modoCliente, mostrarCantidad: verCant, pedir: modoCliente ? null : pedir, vend, preciosVend: preciosVend && !modoCliente, repintar, kitAcciones: modoCliente ? null : kitAcciones });
  };
}

async function pintarGrandes(root) {
  await Promise.all([...root.querySelectorAll('img[data-grande-foto][hidden]')].map(async el => {
    const f = await obtenerFoto(el.dataset.grandeFoto);
    if (f && (f.img || f.mini) && el.isConnected) { el.src = f.img || f.mini; el.hidden = false; el.closest('.cat-foto, .art-foto')?.classList.add('con-foto'); }
  }));
}

/** Artículo en grande, con flechas y deslizamiento para pasar al siguiente, y opción de compartir. */
function verArticulo(arts, i0, { cliente, mostrarCantidad = !cliente, pedir = null, vend = null, preciosVend = false, repintar = null, kitAcciones = null }) {
  let i = i0;
  modal('<div id="artVista"></div>', async (box, cerrar) => {
    const vista = q('#artVista', box);
    const pintar = async () => {
      const a = arts[i], propio = vend ? precioCliente(a, vend.doc) : null;
      const otros = preciosVend ? todosLosPrecios().map(d => [persona(d.personaId).nombre, precioCliente(a, d)]).filter(([, v]) => v) : [];
      vista.innerHTML = `<div class="art-foto ${a.fotos?.length && fotosListas(a) ? 'con-foto' : ''}" style="--tono:${tono(a.nombre)}">${a.fotos?.length ? fotoArt(a) : a.fotoId ? '<img id="artImg" alt="" hidden>' : ''}<span class="cat-ini">${iniciales(a.nombre)}</span>
          ${arts.length > 1 ? `<button class="art-nav izq" id="artAnt" aria-label="Anterior">‹</button><button class="art-nav der" id="artSig" aria-label="Siguiente">›</button>` : ''}
          <button class="art-cerrar" data-cerrar aria-label="Cerrar">×</button></div>
        <div class="art-info">${a.usado ? '<span class="cat-tag estatico">Usado</span>' : ''}<h2>${esc(a.nombre)}</h2><div class="art-precio">${money(cliente && propio ? propio : a.precio)}${vend && !cliente ? '<small> te cuesta</small>' : ''}</div>
          ${a.esKitVend && !cliente && a.faltan?.length ? `<p class="alerta" style="margin:8px 0">Te falta: ${esc(a.faltan.map(it => `${it.nombre} × ${it.falta}`).join(', '))}</p>` : ''}
          ${vend && !cliente ? (vend.editable ? `<form class="art-mio" id="artMio"><label for="artPv">Tu precio al cliente</label><div class="fila-campo"><input id="artPv" type="number" inputmode="decimal" min="0" step="any" value="${esc(Number(vend.doc?.precios?.[claveArt(a)] || 0) || '')}" placeholder="${propio ? esc(propio) + ' (por tu margen)' : 'Ej.: ' + esc(redondearMil(a.precio * 1.3))}"><button class="btn sm pri">Guardar</button></div><small class="muted" id="artGana">${propio ? `Ganas ${money(propio - a.precio)} por unidad.` : ''}</small></form>`
            : `<p class="muted">Precio del vendedor al cliente: <b>${propio ? money(propio) : 'no lo ha puesto'}</b></p>`) : ''}
          ${(a.esKit || a.esKitVend) && a.contenido?.length ? `<div class="art-kit"><span class="muted">Este kit trae</span><ul>${a.contenido.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
          ${otros.length ? `<div class="art-kit"><span class="muted">Precio de tus vendedores al cliente</span><ul>${otros.map(([n, v]) => `<li>${esc(n)}: <b>${money(v)}</b>${v > a.precio ? ` <small class="muted">(+${money(v - a.precio)})</small>` : ''}</li>`).join('')}</ul></div>` : ''}
          ${a.tallasOrden.length ? `<div class="art-tallas"><span class="muted">Tallas disponibles</span><div>${a.tallasOrden.map(([t, n]) => `<span>${esc(t)}${mostrarCantidad && n != null ? `<small>${n}</small>` : ''}</span>`).join('')}</div></div>` : ''}
          ${mostrarCantidad && a.total != null ? `<p class="muted">${a.total} disponible(s)${a.vence ? ' · vence ' + F(a.vence) : ''}</p>` : a.__sec === 'pedir' ? `<p class="muted">${cliente ? 'Disponible por encargo' : a.yaTienes ? `Ya tienes ${a.yaTienes}; puedes pedir más.` : 'No lo tienes: puedes pedirlo.'}</p>` : !cliente && a.total == null ? '<p class="muted">Disponible</p>' : ''}
          <div class="acciones">${a.esKitVend && kitAcciones ? `${a.total > 0 ? `<button class="btn pri" id="kvVender">${icon('dinero')}Reportar venta del kit</button>` : ''}${a.faltan?.length ? `<button class="btn ${a.total > 0 ? '' : 'pri'}" id="kvPedir">${icon('mas')}Pedir lo que falta</button>` : ''}<button class="btn" id="kvEditar">${icon('editar')}Editar</button>` : ''}${pedir && !a.esKitVend && a.__sec !== 'mia' ? `<button class="btn pri" id="artPedir">${icon('mas')}Pedir</button>` : ''}<button class="btn ${pedir ? '' : 'pri'}" id="artCompartir">${icon('correo')}Compartir por WhatsApp</button>${arts.length > 1 ? `<span class="muted">${i + 1} de ${arts.length}</span>` : ''}</div></div>`;
      q('#artMio', box)?.addEventListener('submit', ev => {
        ev.preventDefault(); const v = Math.max(0, num(q('#artPv', box).value) || 0);
        if (guardarPrecios({ precios: { [claveArt(a)]: v } })) { vend.doc = preciosDe(personaVend()); toast(v && v < a.precio ? 'Guardado, pero es menor de lo que te cuesta' : v ? 'Tu precio quedó guardado' : 'Se usará tu margen general', v && v < a.precio); pintar(); repintar?.(); }
      });
      if (a.fotoId) { const f = await obtenerFoto(a.fotoId); const img = q('#artImg', box); if (f && img) { img.src = f.img || f.mini; img.hidden = false; img.parentElement.classList.add('con-foto'); } }
      q('.art-cerrar', box)?.addEventListener('click', cerrar);
      q('#artAnt', box)?.addEventListener('click', () => mover(-1));
      q('#artSig', box)?.addEventListener('click', () => mover(1));
      q('#artCompartir', box).onclick = () => (vend && !propio ? toast('Primero pon tu precio al cliente (en "Mis precios" o en este artículo); así nunca se comparte lo que te cuesta', true) : compartir(a, vend ? propio : a.precio));
      q('#artPedir', box)?.addEventListener('click', () => pedir(a));
      q('#kvVender', box)?.addEventListener('click', () => kitAcciones.reportar(a));
      q('#kvPedir', box)?.addEventListener('click', () => kitAcciones.pedir(a));
      q('#kvEditar', box)?.addEventListener('click', () => kitAcciones.editar(a));
      if (a.fotos?.length) pintarGrandes(box);
    };
    const mover = d => { i = (i + d + arts.length) % arts.length; pintar(); };
    let x0 = null;
    vista.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    vista.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50 && arts.length > 1) mover(dx < 0 ? 1 : -1); });
    const teclas = e => { if (!vista.isConnected || q('#modal').hidden) return document.removeEventListener('keydown', teclas); if (e.key === 'ArrowRight') mover(1); if (e.key === 'ArrowLeft') mover(-1); };
    document.addEventListener('keydown', teclas);
    pintar();
  }, { clase: 'cat-box' });
}

/** Collage de las fotos de un kit (para compartir), en un cuadrado de 1080 px. */
async function collageKit(ids) {
  const fotos = (await Promise.all(ids.slice(0, 4).map(id => obtenerFoto(id)))).filter(f => f && (f.img || f.mini));
  if (!fotos.length) return null;
  const imgs = await Promise.all(fotos.map(f => new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = f.img || f.mini; })));
  const lista = imgs.filter(Boolean), n = lista.length, S2 = 1080, cv = document.createElement('canvas');
  cv.width = S2; cv.height = S2; const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, S2, S2);
  const celdas = n === 1 ? [[0, 0, 1, 1]] : n === 2 ? [[0, 0, .5, 1], [.5, 0, .5, 1]] : n === 3 ? [[0, 0, .5, 1], [.5, 0, .5, .5], [.5, .5, .5, .5]] : [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]];
  lista.forEach((im, k) => { const [x, y, w, h] = celdas[k].map(v => v * S2), r = Math.max(w / im.width, h / im.height), dw = im.width * r, dh = im.height * r; g.save(); g.beginPath(); g.rect(x + 4, y + 4, w - 8, h - 8); g.clip(); g.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); g.restore(); });
  return new Promise(ok => cv.toBlob(b => ok(b), 'image/jpeg', 0.88));
}
/** Comparte foto, nombre y precio de venta (el de quien comparte: tu precio o el del vendedor al cliente). */
async function compartir(a, precio = a.precio) {
  const lineas = [`*${a.nombre}*${a.usado ? ' (usado)' : ''}`, `Precio: ${money(precio)}`];
  if ((a.esKit || a.esKitVend) && a.contenido?.length) lineas.push('Trae: ' + a.contenido.join(', '));
  if (a.tallasOrden?.length) lineas.push('Tallas: ' + a.tallasOrden.map(([t]) => t).join(', '));
  if (a.__sec === 'pedir') lineas.push('Disponible por encargo');
  const texto = lineas.join('\n');
  const nombreArchivo = a.nombre.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'articulo';
  try {
    let files = [];
    if (a.fotoId) {
      const f = await obtenerFoto(a.fotoId);
      const src = f?.img || f?.mini;
      if (src) { const blob = await (await fetch(src)).blob(); files = [new File([blob], nombreArchivo + '.jpg', { type: blob.type || 'image/jpeg' })]; }
    } else if (a.fotos?.length) {
      const blob = await collageKit(a.fotos);
      if (blob) files = [new File([blob], nombreArchivo + '.jpg', { type: 'image/jpeg' })];
    }
    if (navigator.canShare && files.length && navigator.canShare({ files })) return await navigator.share({ files, text: texto, title: a.nombre });
    if (navigator.share) return await navigator.share({ text: texto, title: a.nombre });
    const url = `https://wa.me/?text=${encodeURIComponent(texto)}`;
    if (!window.open(url, '_blank')) location.href = url;
  } catch (e) { if (e?.name !== 'AbortError') toast('No se pudo compartir desde este dispositivo', true); }
}

// ---------- Pedidos del catálogo general ----------
function dialogoPedido(a) {
  modal(`<h2>Pedir ${esc(a.nombre)}</h2><p class="muted" style="margin-top:-6px">${money(a.precio)} c/u. La administradora te confirmará si te lo entrega.</p>
    <form id="fped" novalidate><div class="f2"><div><label for="pdCant">Cantidad</label><input id="pdCant" type="number" min="1" step="1" inputmode="numeric" value="1"></div>
      ${a.tallasOrden.length ? `<div><label for="pdTalla">Talla</label><select id="pdTalla">${a.tallasOrden.map(([t]) => `<option>${esc(t)}</option>`).join('')}</select></div>` : ''}</div>
      <label for="pdNota">Nota <span class="muted">(opcional)</span></label><input id="pdNota" placeholder="Ej.: es para una clienta, lo necesito el viernes">
      <div class="acciones"><button class="btn pri">${icon('check')}Enviar pedido</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    q('#fped', box).onsubmit = ev => {
      ev.preventDefault();
      const cantidad = Math.floor(num(q('#pdCant', box).value));
      if (!(cantidad > 0)) return toast('Escribe la cantidad', true);
      S.guardar('reportes', { tipo: 'pedido', personaId: personaVend() || '', productoId: a.productoId, nombre: a.nombre, precio: a.precio, fotoId: a.fotoId || null,
        talla: q('#pdTalla', box)?.value || '', cantidad, nota: q('#pdNota', box).value.trim(), estado: 'pendiente', fecha: C.hoyISO(), autor: S.syncCfg().session?.email || '' });
      cerrar(); toast('Pedido enviado. Lo verás en Mi cuenta.');
    };
  });
}
const chipPedido = r => r.estado === 'confirmado' ? '<span class="chip ok">Atendido</span>' : r.estado === 'rechazado' ? '<span class="chip bad">No disponible</span>' : '<span class="chip warn">Pendiente</span>';
function misPedidosHTML(preview, bloqueado = !!preview) {
  const ps = S.listar('reportes').filter(r => r.tipo === 'pedido' && (!preview || r.personaId === preview)).sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
  if (!ps.length) return '';
  return `<h2>Mis pedidos</h2><div class="lista">${ps.map(r => `<div class="fila"><div class="cuerpo"><div class="t1">${esc(r.nombre)}${r.talla ? ` · talla ${esc(r.talla)}` : ''} × ${r.cantidad}</div>
    <div class="t2">${Fc(r.fecha)}${r.nota ? ' · ' + esc(r.nota) : ''}${r.estado === 'rechazado' && r.motivo ? `<br><b>Motivo:</b> ${esc(r.motivo)}` : ''}</div></div>
    <div class="lado">${chipPedido(r)}${r.estado === 'pendiente' && !bloqueado ? `<button class="btn sm ghost" data-anular="${r.id}">Anular</button>` : ''}</div></div>`).join('')}</div>`;
}

/** Tarjeta de inicio con los pedidos de vendedores (administradora y socia). */
export function avisoPedidosInicio() {
  const ps = pedidosPendientes(); if (!ps.length) return '';
  return `<h2>Pedidos de vendedores</h2><div class="lista">${ps.map(r => `<div class="fila"><div class="cuerpo"><div class="t1">${esc(persona(r.personaId).nombre)} pide ${esc(r.nombre)}${r.talla ? ` (talla ${esc(r.talla)})` : ''} × ${r.cantidad}</div>
    <div class="t2">${Fc(r.fecha)}${r.nota ? ' · “' + esc(r.nota) + '”' : ''}</div></div>
    <div class="acc-rep"><button class="btn sm pri" data-ped-entregar="${r.id}">${icon('caja')}Entregar en consignación</button><button class="btn sm" data-ped-ok="${r.id}">Atendido</button><button class="btn sm ghost" data-ped-no="${r.id}">No disponible</button></div></div>`).join('')}</div>`;
}
/** Acciones de los pedidos en Inicio. */
export function enlazarPedidos(repintar) {
  qa('[data-ped-ok]').forEach(b => (b.onclick = () => { const r = S.obtener('reportes', b.dataset.pedOk); S.guardar('reportes', { ...r, estado: 'confirmado', revisadoEn: new Date().toISOString() }); toast('Pedido marcado como atendido'); repintar(); }));
  qa('[data-ped-no]').forEach(b => (b.onclick = () => rechazarReporte(b.dataset.pedNo, repintar)));
  qa('[data-ped-entregar]').forEach(b => (b.onclick = () => {
    const r = S.obtener('reportes', b.dataset.pedEntregar);
    sessionStorage.setItem('prefillConsignacion', JSON.stringify({ personaId: r.personaId, productoId: r.productoId, talla: r.talla || null, cantidad: r.cantidad, pedidoId: r.id }));
    location.hash = '#/nueva-consignacion';
  }));
}
