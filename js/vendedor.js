// Vendedores: ven solo su mercancía en consignación y reportan ventas y devoluciones, que la administradora confirma.
import * as C from './calc.js';
import * as S from './store.js';
import { icon, avatar } from './ui.js';
import { inventario } from './pdf.js';
import { pintarMinis } from './fotos.js';
import { $app, esc, q, qa, dec, money, F, Fc, num, toast, modal, confirmar, chip, chipScore, vacio, abonosDe, persona } from './comun.js';
import { chipVence, diasAlerta } from './inventario-ui.js';

export const TIPO_REPORTE = { venta: 'Venta', devolucion: 'Devolución' };
export const reportesDe = id => S.listar('reportes').filter(r => r.prestamoId === id);
export const reportesPendientes = () => S.listar('reportes').filter(r => r.estado === 'pendiente');

/** Consignaciones que ve el vendedor (copia sin costos que prepara el servidor). */
function misConsignaciones() {
  return S.listar('vista_vendedor').filter(v => v.tipo === 'consignacion').map(v => ({ ...v, id: v.prestamoId, vistaId: v.id }));
}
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

export function vistaVendedor() {
  const hoy = C.hoyISO();
  const lista = misConsignaciones().map(p => {
    const movs = abonosDe(p.id), e = C.estadoCuenta(p, movs, hoy, dec()), inv = inventario(p, movs), pend = pendientesPorItem(p.id);
    const repPend = reportesDe(p.id).filter(r => r.estado === 'pendiente');
    return { p, movs, e, inv, pend, repPend, enPoder: inv.reduce((s, x) => s + x.enPoder, 0), valorPoder: inv.reduce((s, x) => s + x.enPoder * x.valorUnitario, 0) };
  }).sort((a, b) => String(a.p.fechaLimite).localeCompare(String(b.p.fechaLimite)));
  const activas = lista.filter(x => x.e.estado !== 'pagado' || x.enPoder > 0 || x.repPend.length);
  const terminadas = lista.filter(x => !activas.includes(x));
  const nombre = lista[0]?.p.personaNombre || S.syncCfg().nombre || '';
  const sc = C.scorePersona(lista.map(x => ({ prestamo: x.p, abonos: x.movs })), hoy, dec());
  const sum = f => activas.reduce((s, x) => s + f(x), 0);

  $app.onclick = null;
  $app.innerHTML = `<div class="cabecera"><div><h1>${nombre ? 'Hola, ' + esc(nombre.split(' ')[0]) : 'Mi mercancía'}</h1><p>Lo que tienes en consignación. Reporta aquí lo que vendas o devuelvas.</p></div></div>
    ${lista.length ? `<div class="mosaico" style="margin-top:0">
      <div class="tile t-lav"><div class="et">${icon('caja')}En tu poder</div><div class="val">${sum(x => x.enPoder)} und.</div><small>${money(sum(x => x.valorPoder))}</small></div>
      <div class="tile t-rosa"><div class="et">${icon('dinero')}Debes hoy</div><div class="val">${money(sum(x => x.e.totalParaSaldar))}</div>${sum(x => x.e.moraPendiente) ? `<small>Incluye mora ${money(sum(x => x.e.moraPendiente))}</small>` : ''}</div>
      <div class="tile t-durazno"><div class="et">${icon('calendario')}Por confirmar</div><div class="val">${money(sum(x => x.repPend.filter(r => r.tipo === 'venta').reduce((s, r) => s + Number(r.valor || 0), 0)))}</div><small>${sum(x => x.repPend.length)} reporte(s)</small></div>
      <div class="tile t-menta"><div class="et">${icon('check')}Tu puntaje</div><div class="val" style="font-size:16px">${chipScore(sc)}</div><small>Según tus consignaciones</small></div>
    </div>` : ''}
    ${activas.length ? activas.map(tarjeta).join('') : `<div class="panel">${vacio('billetera', lista.length ? 'No tienes mercancía pendiente. ¡Todo al día!' : 'Todavía no tienes mercancía asignada. Cuando te entreguen productos en consignación, aparecerán aquí después de sincronizar.')}</div>`}
    ${terminadas.length ? `<details class="panel" style="margin-top:14px"><summary><b>Consignaciones terminadas (${terminadas.length})</b></summary>${terminadas.map(tarjeta).join('')}</details>` : ''}
    <p class="hint">Lo que reportas queda <b>por confirmar</b> hasta que la administradora reciba el dinero o los productos. Solo entonces se descuenta de lo que debes.</p>`;
  pintarMinis($app);
  $app.onclick = async e => {
    const b = e.target.closest('[data-rep]'); if (b) return dialogoReporte(lista.find(x => x.p.id === b.dataset.id), b.dataset.rep);
    const an = e.target.closest('[data-anular]');
    if (an && await confirmar('Se anulará este reporte. Podrás hacerlo de nuevo si te equivocaste.', 'Anular reporte')) { S.borrar('reportes', an.dataset.anular); toast('Reporte anulado'); vistaVendedor(); }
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
      cerrar(); toast(esDev ? 'Devolución reportada: queda por confirmar' : 'Venta reportada: queda por confirmar'); vistaVendedor();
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
  modal(`<h2>No aceptar el reporte</h2><p class="muted">El vendedor verá el motivo en su app.</p>
    <label for="motivo">Motivo</label><input id="motivo" placeholder="Ej.: no he recibido la transferencia">
    <div class="acciones"><button class="btn dan" id="rechOk">No aceptar</button><button class="btn ghost" data-cerrar>Cancelar</button></div>`, (box, cerrar) => {
    q('#rechOk', box).onclick = () => {
      S.guardar('reportes', { ...r, estado: 'rechazado', motivo: q('#motivo', box).value.trim(), revisadoEn: new Date().toISOString() });
      cerrar(); toast('Reporte no aceptado'); despues?.();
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
