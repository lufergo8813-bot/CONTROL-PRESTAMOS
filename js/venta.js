// Venta directa: productos del inventario (o nuevos), descuento, de contado o a cuotas con interés opcional.
import * as C from './calc.js';
import * as S from './store.js';
import * as Cont from './continuidad.js';
import * as I from './inventario.js';
import { icon } from './ui.js';
import { inventario } from './pdf.js';
import { $app, esc, q, aj, dec, money, F, num, toast, modal, opciones, abonosDe, siguienteCodigo, prestamistas, avisoUsuraHTML, enlazarUsura, etiquetaCuenta } from './comun.js';
import { editarPersona, editarPrestamista, editarCuenta } from './editores.js';
import { elegirDelInventario, chipVence, diasAlerta } from './inventario-ui.js';
import { pintarMinis, guardarFoto, obtenerFoto } from './fotos.js';

export const esVenta = p => p?.clase === 'venta';
/** Abono de la cuota inicial (o del pago de contado) de una venta. */
export const abonoInicial = id => abonosDe(id).find(a => a.tipo === 'inicial') || null;
const factorDescuento = p => (Number(p.subtotal) > 0 ? Number(p.total) / Number(p.subtotal) : 1);

/** Valor real cobrado por unidad de cada ítem (precio con descuento por ítem y descuento general prorrateado). */
export const valorNetoUnidad = (p, it) => Number(it.valorUnitario || 0) * factorDescuento(p);

export function gananciaVenta(p, movs = []) {
  const inv = inventario(p, movs), f = factorDescuento(p);
  const conCosto = p.productos.every(x => I.costoUnitarioItem(x, 0) != null || I.esComision(x));
  const neto = inv.reduce((s, x) => s + (x.cantidad - x.devuelto) * x.valorUnitario * f, 0);
  const costo = inv.reduce((s, x, i) => s + (x.cantidad - x.devuelto) * (I.costoUnitarioItem(p.productos[i], x.valorUnitario * f) || 0), 0);
  return { conCosto, venta: neto, costo, ganancia: neto - costo };
}

export function formVenta(id) {
  const existente = id ? S.obtener('prestamos', id) : null;
  const hoy = C.hoyISO(), a = aj();
  const ini0 = existente ? abonoInicial(id) : null;
  const p = existente ? structuredClone(existente) : {
    clase: 'venta', fecha: hoy, prestamistaId: prestamistas()[0]?.id || '', productos: [], descuento: { tipo: 'valor', valor: 0 },
    formaPago: 'cuotas', cuotaInicial: 0, cuentaInicial: '',
    interes: { tipo: 'mensual', tasa: 0 }, cobraInteres: false, mora: { activa: true }, admin: { tipo: 'ninguno' },
    plan: { tipo: 'cuotas_iguales', numCuotas: 3, periodo: 'mensual', diasPeriodo: 30, fechaPrimeraCuota: C.addMonths(hoy, 1) },
    recordatorio: { activo: !!a.recordatoriosActivos, dias: a.diasRecordatorio ?? 3 }, notas: '',
  };
  if (existente) { p.cuotaInicial = Number(ini0?.valor || 0); p.cuentaInicial = ini0?.cuentaId || ''; }
  p.descuento = p.descuento || { tipo: 'valor', valor: 0 };
  p.recordatorio = p.recordatorio || { activo: true, dias: 3 };
  const movsOtros = existente ? abonosDe(id).filter(m => m.tipo !== 'inicial') : [];
  const tieneMov = movsOtros.length > 0;
  let primeraTocada = !!existente;
  // iPad: retomar el formulario si la app se cerró a medio llenar
  const ret = Cont.borrador('venta:' + (id || 'nueva'), () => ({ p, primeraTocada }), { el: () => document.getElementById('fv') });
  if (ret?.p) { Object.assign(p, ret.p); primeraTocada = !!ret.primeraTocada; }

  const personasOpts = () => `<option value="">Elige el cliente…</option>` + S.listar('personas').sort((x, y) => x.nombre.localeCompare(y.nombre)).map(x => `<option value="${x.id}" ${x.id === p.personaId ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('');
  const prestOpts = () => (prestamistas().length ? '' : `<option value="">${esc(a.prestamistaNombre || 'Yo')}</option>`) + prestamistas().map(x => `<option value="${x.id}" ${x.id === p.prestamistaId ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('');
  const cuentasOpts = () => `<option value="">Sin especificar</option>` + S.listar('cuentas').map(x => `<option value="${x.id}" ${x.id === p.cuentaInicial ? 'selected' : ''}>${esc(etiquetaCuenta(x))}</option>`).join('');
  const subtotal = () => p.productos.reduce((s, x) => s + num(x.cantidad) * num(x.valorUnitario), 0);
  const descuentoValor = () => { const st = subtotal(), d = num(p.descuento.valor); return Math.min(st, Math.max(0, p.descuento.tipo === 'pct' ? C.redondear(st * d / 100, dec()) : d)); };
  const total = () => subtotal() - descuentoValor();
  const inicial = () => (p.formaPago === 'contado' ? total() : Math.min(total(), Math.max(0, num(p.cuotaInicial))));
  const financiado = () => total() - inicial();
  const plano = () => ({ ...p, monto: financiado(), interes: p.cobraInteres ? p.interes : { tipo: 'mensual', tasa: 0 },
    plan: p.formaPago === 'contado' ? { tipo: 'pago_unico', fechaPago: p.fecha } : { ...p.plan, tipo: 'cuotas_iguales' } });

  $app.innerHTML = `${existente ? `<a class="volver" href="#/prestamo/${id}">${icon('atras')}Volver</a>` : ''}
  <div class="cabecera"><div><h1>${existente ? 'Editar venta ' + esc(existente.codigo) : 'Venta directa'}</h1><p>Vende productos del inventario, de contado o a cuotas.</p></div></div>
  <div class="form-doble"><form id="fv" data-edit autocomplete="off" novalidate>
    <section class="bloque"><h2>${icon('persona')}¿A quién le vendes?</h2>
      <div class="fila-campo"><select name="personaId" aria-label="Cliente">${personasOpts()}</select><button type="button" class="btn sm" id="nuevaPersona">${icon('mas')}Nuevo</button></div>
      <div class="f2"><div><label for="fecha">Fecha de la venta</label><input id="fecha" name="fecha" type="date" value="${esc(p.fecha)}"></div>
        <div><label for="prest">Vende</label><div class="fila-campo"><select id="prest" name="prestamistaId">${prestOpts()}</select><button type="button" class="btn sm" id="nuevoPrest" aria-label="Agregar">${icon('mas')}</button></div></div></div>
    </section>
    <section class="bloque"><h2>${icon('lista')}Productos</h2>
      ${tieneMov ? '<div class="alerta">Esta venta ya tiene pagos o devoluciones: no se pueden cambiar los productos.</div>' : ''}
      <div class="prod-head"><span>Producto</span><span>Cant.</span><span>Precio unitario</span><span></span></div>
      <div id="prods"></div>
      ${tieneMov ? '' : `<div class="acciones" style="margin-top:4px"><button type="button" class="btn sm pri" id="addInv">${icon('lista')}Agregar del inventario</button><button type="button" class="btn sm" id="addNuevo">${icon('mas')}Producto que no está en el inventario</button></div>`}
      <div class="linea-res" style="margin-top:8px"><span>Subtotal</span><span id="vSub"></span></div>
      <div class="f2"><div><label for="descVal">Descuento general</label><input id="descVal" name="descVal" type="number" inputmode="decimal" min="0" step="any" value="${p.descuento.valor || ''}" placeholder="0" ${tieneMov ? 'disabled' : ''}></div>
        <div><label for="descTipo">En</label><select id="descTipo" name="descTipo" ${tieneMov ? 'disabled' : ''}>${opciones({ valor: 'Pesos ($)', pct: 'Porcentaje (%)' }, p.descuento.tipo)}</select></div></div>
      <div class="linea-res total"><span>Total de la venta</span><span id="vTot"></span></div>
    </section>
    <section class="bloque"><h2>${icon('dinero')}Forma de pago</h2>
      <div class="opciones compacta">${[['contado', 'dinero', 't-menta', 'De contado', 'Paga todo hoy.'], ['cuotas', 'calendario', 't-lav', 'A cuotas', 'Cuota inicial opcional y el saldo en cuotas.']].map(([k, ic, t, ti, de]) => `<label class="opcion"><input type="radio" name="formaPago" value="${k}" ${p.formaPago === k ? 'checked' : ''} ${tieneMov ? 'disabled' : ''}><span class="ic ${t}">${icon(ic)}</span><span><b>${ti}</b><small>${de}</small></span></label>`).join('')}</div>
      <div id="cuotasWrap">
        <div class="f2"><div><label for="cuotaInicial">Cuota inicial <span class="muted">(opcional)</span></label><input id="cuotaInicial" name="cuotaInicial" type="number" inputmode="decimal" min="0" step="any" value="${p.cuotaInicial || ''}" placeholder="0" ${tieneMov ? 'disabled' : ''}></div>
          <div><label>Saldo a financiar</label><div class="grande monto" id="vFin" style="font-size:20px"></div></div></div>
        <div class="f3"><div><label for="numCuotas">Número de cuotas</label><input id="numCuotas" name="numCuotas" type="number" min="1" max="120" value="${p.plan.numCuotas}" ${tieneMov ? 'disabled' : ''}></div>
          <div><label for="periodo">Cada cuánto</label><select id="periodo" name="periodo" ${tieneMov ? 'disabled' : ''}>${opciones(C.PERIODOS, p.plan.periodo)}</select></div>
          <div><label for="fechaPrimeraCuota">Primera cuota</label><input id="fechaPrimeraCuota" name="fechaPrimeraCuota" type="date" value="${esc(p.plan.fechaPrimeraCuota || '')}" ${tieneMov ? 'disabled' : ''}></div></div>
        <div id="diasWrap" ${p.plan.periodo === 'dias' ? '' : 'hidden'}><label for="diasPeriodo">Días entre cuotas</label><input id="diasPeriodo" name="diasPeriodo" type="number" min="1" max="365" value="${p.plan.diasPeriodo || 30}"></div>
        <label class="check"><input type="checkbox" name="cobraInteres" ${p.cobraInteres ? 'checked' : ''} ${tieneMov ? 'disabled' : ''}> Cobrar interés por financiar</label>
        <div id="intWrap" ${p.cobraInteres ? '' : 'hidden'}><div class="f2"><div><label for="tasa">Tasa (%)</label><input id="tasa" name="tasa" type="number" inputmode="decimal" min="0" step="any" value="${p.interes.tasa || ''}" ${tieneMov ? 'disabled' : ''}></div><div><label for="tasaTipo">La tasa es</label><select id="tasaTipo" name="tasaTipo" ${tieneMov ? 'disabled' : ''}>${opciones(C.TIPOS_TASA, p.interes.tipo)}</select></div></div><div id="usura"></div></div>
        <label class="check"><input type="checkbox" name="mora" ${p.mora?.activa !== false ? 'checked' : ''}> Cobrar mora a la tasa máxima legal si se atrasa en una cuota</label>
        <label class="check"><input type="checkbox" name="recActivo" ${p.recordatorio.activo !== false ? 'checked' : ''}> Enviar recordatorio por correo <input name="recDias" type="number" min="0" max="30" value="${p.recordatorio.dias ?? 3}" class="mini" aria-label="Días antes"> días antes de cada cuota</label>
      </div>
      <div id="cuentaWrap"><label for="cuentaInicial" id="lblCuenta">¿Dónde recibiste el pago?</label><div class="fila-campo"><select id="cuentaInicial" name="cuentaInicial">${cuentasOpts()}</select><button type="button" class="btn sm" id="nuevaCuenta" aria-label="Agregar cuenta">${icon('mas')}</button></div></div>
    </section>
    <section class="bloque"><h2>${icon('editar')}Notas</h2><textarea id="notas" name="notas" aria-label="Notas">${esc(p.notas || '')}</textarea></section>
    <div class="acciones fin-form"><button class="btn pri grande">${icon('check')}${existente ? 'Guardar cambios' : 'Guardar venta'}</button>${existente ? `<a class="btn ghost" href="#/prestamo/${id}">Cancelar</a>` : ''}</div>
  </form>
  <aside class="resumen-lado"><div class="panel"><h2 style="margin-top:2px">Resumen</h2><div id="resLado"></div></div></aside></div>`;

  const form = q('#fv');
  const pintarProds = () => {
    if (!p.productos.length) { q('#prods').innerHTML = '<p class="muted">Agrega los productos desde el inventario, o crea uno nuevo.</p>'; return; }
    q('#prods').innerHTML = p.productos.map((x, i) => `<div class="prod-row de-inv"><div class="prod-inv"><span class="mini-foto">${x.fotoId ? `<img data-foto="${esc(x.fotoId)}" alt="" hidden>` : ''}<span class="sin-foto">${icon('caja')}</span></span>
        <span><b>${esc(x.descripcion)}</b>${x.nuevo ? ' <span class="chip t-cielo">Nuevo en inventario</span>' : ''}${x.vence ? ' ' + chipVence(x.vence, diasAlerta()) : ''}${x.precioLista && num(x.valorUnitario) < x.precioLista ? `<small class="muted"> precio ${money(x.precioLista)}, desc. ${Math.round((1 - num(x.valorUnitario) / x.precioLista) * 100)}%</small>` : ''}${I.esComision(x) ? `<small class="muted"> comisión ${x.comisionPct}% · de ${esc(S.obtener('personas', x.propietarioId)?.nombre || 'propietario')}</small>` : x.costo !== '' && x.costo != null ? `<small class="muted"> costo ${money(x.costo)}</small>` : ''}${x.talla ? ` <span class="chip t-cielo">Talla ${esc(x.talla)}</span>` : ''}</span></div>
      <input data-i="${i}" data-k="cantidad" type="number" min="0" step="any" inputmode="decimal" value="${esc(x.cantidad)}" aria-label="Cantidad" ${tieneMov || !x.nuevo ? 'readonly' : ''} title="${x.nuevo ? '' : 'Para cambiar la cantidad, quita el producto y agrégalo de nuevo'}">
      <input data-i="${i}" data-k="valorUnitario" type="number" min="0" step="any" inputmode="decimal" value="${esc(x.valorUnitario)}" placeholder="Precio" aria-label="Precio unitario" ${tieneMov ? 'readonly' : ''}>
      <button type="button" class="btn sm dan" data-del="${i}" aria-label="Quitar" ${tieneMov ? 'disabled' : ''}>${icon('borrar')}</button></div>`).join('');
    pintarMinis(q('#prods'));
  };
  function actualizar() {
    const st = subtotal(), tot = total(), dv = descuentoValor();
    q('#vSub').textContent = money(st);
    q('#vTot').textContent = money(tot) + (dv ? ` (descuento ${money(dv)})` : '');
    const contado = p.formaPago === 'contado';
    q('#cuotasWrap').hidden = contado;
    q('#intWrap').hidden = !p.cobraInteres;
    q('#vFin').textContent = money(financiado());
    q('#lblCuenta').textContent = contado ? '¿Dónde recibiste el pago?' : '¿Dónde recibiste la cuota inicial?';
    q('#cuentaWrap').hidden = !contado && !(num(p.cuotaInicial) > 0);
    if (p.cobraInteres && !contado) { q('#usura').innerHTML = avisoUsuraHTML(p.interes); enlazarUsura(q('#usura'), actualizar); }
    const pv = plano(), cr = !contado && pv.monto > 0 ? C.generarCronograma(pv, dec()) : null;
    const fac = subtotal() > 0 ? tot / subtotal() : 1;
    const costo = p.productos.reduce((s, x) => s + num(x.cantidad) * (I.costoUnitarioItem({ ...x, costo: x.costo }, num(x.valorUnitario) * fac) || 0), 0), conCosto = p.productos.length && p.productos.every(x => I.esComision(x) || (x.costo !== '' && x.costo != null));
    const intereses = cr ? cr.totales.interes : 0;
    q('#resLado').innerHTML = `<div class="ganancia-dest"><span>Total de la venta</span><b>${money(tot)}</b><small>${p.productos.length} producto(s), ${p.productos.reduce((s, x) => s + num(x.cantidad), 0)} unidades</small></div>
      ${conCosto ? `<div class="linea-res"><span>Costo de la mercancía</span><span>${money(costo)}</span></div><div class="linea-res"><span>Ganancia en la venta</span><span>${money(tot - costo)}</span></div>` : ''}
      ${contado ? '<div class="linea-res"><span>Forma de pago</span><span>De contado</span></div>' : `
      <div class="linea-res"><span>Cuota inicial</span><span>${money(inicial())}</span></div>
      <div class="linea-res"><span>Financiado</span><span>${money(financiado())}</span></div>
      ${cr ? `<div class="linea-res"><span>${cr.filas.length} cuota(s) ${C.PERIODOS[p.plan.periodo]?.label.toLowerCase() || ''}</span><span>${money(cr.cuotaBase)}</span></div>
        <div class="linea-res"><span>Primera / última</span><span>${F(cr.filas[0]?.fecha)} · ${F(cr.filas.at(-1)?.fecha)}</span></div>
        ${intereses ? `<div class="linea-res"><span>Intereses de financiación</span><span>${money(intereses)}</span></div>` : ''}
        <div class="linea-res total"><span>Total que pagará</span><span>${money(inicial() + cr.totales.cuota)}</span></div>` : ''}`}`;
  }
  pintarProds();
  form.addEventListener('input', e => {
    const t = e.target, v = t.value;
    if (t.dataset.i !== undefined) p.productos[t.dataset.i][t.dataset.k] = v;
    else switch (t.name) {
      case 'descVal': p.descuento.valor = num(v); break;
      case 'descTipo': p.descuento.tipo = v; break;
      case 'formaPago': p.formaPago = v; break;
      case 'cuotaInicial': p.cuotaInicial = num(v); break;
      case 'numCuotas': p.plan.numCuotas = Math.max(1, parseInt(v || 1, 10)); break;
      case 'periodo': p.plan.periodo = v; q('#diasWrap').hidden = v !== 'dias'; if (!primeraTocada) { p.plan.fechaPrimeraCuota = C.fechaCuota(p.fecha, v, 2, p.plan.diasPeriodo); q('#fechaPrimeraCuota').value = p.plan.fechaPrimeraCuota; } break;
      case 'diasPeriodo': p.plan.diasPeriodo = Math.max(1, parseInt(v || 1, 10)); if (!primeraTocada) { p.plan.fechaPrimeraCuota = C.addDays(p.fecha, p.plan.diasPeriodo); q('#fechaPrimeraCuota').value = p.plan.fechaPrimeraCuota; } break;
      case 'fechaPrimeraCuota': p.plan.fechaPrimeraCuota = v; primeraTocada = true; break;
      case 'fecha': p.fecha = v; if (!primeraTocada && v) { p.plan.fechaPrimeraCuota = C.fechaCuota(v, p.plan.periodo, 2, p.plan.diasPeriodo); q('#fechaPrimeraCuota').value = p.plan.fechaPrimeraCuota; } break;
      case 'cobraInteres': p.cobraInteres = t.checked; break;
      case 'tasa': p.interes.tasa = num(v); break;
      case 'tasaTipo': p.interes.tipo = v; break;
      case 'mora': p.mora = { activa: t.checked }; break;
      case 'recActivo': p.recordatorio.activo = t.checked; break;
      case 'recDias': p.recordatorio.dias = Math.max(0, parseInt(v || 0, 10)); break;
      case 'personaId': case 'prestamistaId': case 'cuentaInicial': case 'notas': p[t.name] = v; break;
    }
    actualizar();
  });
  form.addEventListener('change', e => { if (e.target.name === 'formaPago' || e.target.name === 'descTipo' || e.target.name === 'periodo') actualizar(); });
  form.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'addInv') elegirDelInventario({ excluirConsignacion: existente?.id || null, yaElegidos: p.productos.filter(x => x.loteId && !x.nuevo) }, filas => {
      for (const f of filas) { const ya = p.productos.find(x => x.loteId === f.loteId && !x.nuevo); if (ya) ya.cantidad = num(ya.cantidad) + f.cantidad; else p.productos.push({ ...f, precioLista: f.valorUnitario }); }
      pintarProds(); actualizar();
    });
    if (b.id === 'addNuevo') productoNuevo(item => { p.productos.push(item); pintarProds(); actualizar(); });
    if (b.dataset.del !== undefined) { p.productos.splice(+b.dataset.del, 1); pintarProds(); actualizar(); }
    if (b.id === 'nuevaPersona') editarPersona(null, n => { p.personaId = n.id; form.personaId.innerHTML = personasOpts(); });
    if (b.id === 'nuevoPrest') editarPrestamista(null, n => { p.prestamistaId = n.id; form.prestamistaId.innerHTML = prestOpts(); });
    if (b.id === 'nuevaCuenta') editarCuenta(null, n => { p.cuentaInicial = n.id; form.cuentaInicial.innerHTML = cuentasOpts(); });
  });

  form.onsubmit = e => {
    e.preventDefault();
    if (!p.personaId) return toast('Elige a quién le vendes', true);
    p.productos = p.productos.map(x => ({ ...x, cantidad: num(x.cantidad), valorUnitario: num(x.valorUnitario) })).filter(x => x.cantidad > 0);
    if (!p.productos.length) { pintarProds(); return toast('Agrega al menos un producto', true); }
    if (p.productos.some(x => !(x.valorUnitario >= 0))) return toast('Revisa los precios', true);
    if (!tieneMov) {
      const info = I.existencias(S.listar('productos'), S.listar('prestamos').filter(I.mueveInventario), abonosDe, { excluirConsignacion: existente?.id || null });
      const errores = I.validarEntrega(p.productos.filter(x => !x.nuevo), info);
      if (errores.length) return toast('No hay suficiente inventario. ' + errores.join(' '), true);
    }
    const tot = total();
    if (!(tot > 0)) return toast('El total de la venta debe ser mayor que cero', true);
    if (p.formaPago === 'cuotas') {
      if (!(financiado() > 0)) return toast('La cuota inicial cubre todo el valor: elige "De contado"', true);
      if (!p.plan.fechaPrimeraCuota || p.plan.fechaPrimeraCuota <= p.fecha) return toast('La primera cuota debe ser posterior a la fecha de la venta', true);
      if (p.cobraInteres && !(num(p.interes.tasa) > 0)) return toast('Escribe la tasa de interés o desmarca la opción', true);
    }
    // productos nuevos: se crean en el inventario (entrada) y la venta los saca (salida)
    for (const x of p.productos.filter(x => x.nuevo)) {
      const d = x.nuevo, loteId = I.uidLote();
      const lote = { id: loteId, lote: d.lote || '', vence: d.vence || '', cantidad: x.cantidad, ingreso: p.fecha, origen: 'venta' };
      let prod = d.productoId ? S.obtener('productos', d.productoId) : null;
      if (prod) prod = S.guardar('productos', { ...prod, fotoId: prod.fotoId || d.fotoId || null, lotes: [...(prod.lotes || []), lote] });
      else prod = S.guardar('productos', { nombre: d.nombre, referencia: d.referencia || '', codigoBarras: d.codigoBarras || '', categoria: d.categoria || '', costo: d.costo ?? '', precio: d.precio ?? x.valorUnitario, lotes: [lote], fotoId: d.fotoId || null });
      Object.assign(x, { productoId: prod.id, loteId, lote: lote.lote, vence: lote.vence, costo: d.costo ?? '' });
      delete x.nuevo;
    }
    const pv = plano(), subt = subtotal(), dv = descuentoValor();
    if (!p.codigo) p.codigo = siguienteCodigo('VE');
    p.prestadoPor = S.obtener('prestamistas', p.prestamistaId)?.nombre || aj().prestamistaNombre || '';
    const cr = p.formaPago === 'cuotas' ? C.generarCronograma(pv, dec()) : null;
    const { cuotaInicial, cuentaInicial, ...resto } = p;
    const g = S.guardar('prestamos', { ...resto, clase: 'venta', subtotal: subt, descuentoValor: dv, total: tot, cuotaInicial: inicial(), monto: pv.monto, interes: pv.interes, plan: pv.plan,
      fechaLimite: cr?.filas.at(-1)?.fecha || p.fecha, cuentaId: '' });
    // cuota inicial / pago de contado como movimiento propio
    const ini = existente ? abonoInicial(g.id) : null, vIni = inicial();
    if (vIni > 0) S.guardar('abonos', { ...(ini || {}), prestamoId: g.id, tipo: 'inicial', fecha: p.fecha, valor: vIni, cuentaId: p.cuentaInicial || '', nota: p.formaPago === 'contado' ? 'Pago de contado' : 'Cuota inicial' });
    else if (ini) S.borrar('abonos', ini.id);
    toast(existente ? 'Venta actualizada' : 'Venta guardada');
    location.hash = '#/prestamo/' + g.id;
  };
  actualizar();
}

/** Producto que aún no está en el inventario: se crea con su lote al guardar la venta. */
function productoNuevo(alAgregar) {
  const cats = [...new Set(S.listar('productos').map(x => x.categoria).filter(Boolean))];
  modal(`<h2>Producto que no está en el inventario</h2><p class="muted" style="margin-top:-6px">Al guardar la venta se registra la entrada en el inventario y, al mismo tiempo, la salida por esta venta.</p>
    <form id="fpn" novalidate>
      <label style="margin-top:0">Foto <span class="muted">(opcional)</span></label>
      <div class="foto-prod"><div class="foto-caja" id="pnFotoCaja"><span class="sin-foto">${icon('caja')}<small>Sin foto</small></span></div>
        <div class="foto-acc"><label class="btn sm">${icon('mas')}Tomar foto<input type="file" class="pn-foto" accept="image/*" capture="environment" hidden></label><label class="btn sm">${icon('pdf')}Elegir de la galería<input type="file" class="pn-foto" accept="image/*" hidden></label><button type="button" class="btn sm ghost" id="pnFotoQuitar" hidden>${icon('borrar')}Quitar</button></div></div>
      <label for="pnNom">Nombre del producto</label><input id="pnNom" required list="pnLista" placeholder="Si ya existe, elígelo de la lista">
      <datalist id="pnLista">${S.listar('productos').map(x => `<option value="${esc(x.nombre)}">`).join('')}</datalist>
      <div class="f2"><div><label for="pnRef">Referencia</label><input id="pnRef"></div><div><label for="pnCb">Código de barras</label><input id="pnCb" inputmode="numeric"></div></div>
      <div class="f2"><div><label for="pnCat">Categoría</label><input id="pnCat" list="pnCats"><datalist id="pnCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div><div><label for="pnLote">Lote</label><input id="pnLote"></div></div>
      <div class="f3"><div><label for="pnCosto">Costo unitario</label><input id="pnCosto" type="number" inputmode="decimal" min="0" step="any"></div><div><label for="pnPrecio">Precio de venta</label><input id="pnPrecio" type="number" inputmode="decimal" min="0" step="any" required></div><div><label for="pnCant">Cantidad vendida</label><input id="pnCant" type="number" inputmode="decimal" min="0" step="any" value="1" required></div></div>
      <label for="pnVence">Fecha de vencimiento <span class="muted">(opcional)</span></label><input id="pnVence" type="date">

      <div class="hint" id="pnAviso"></div>
      <div class="acciones"><button class="btn pri">${icon('check')}Agregar a la venta</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    const f = q('#fpn', box);
    let fotoId = null;
    const pintarFoto = async () => {
      const fo = fotoId ? await obtenerFoto(fotoId) : null;
      q('#pnFotoCaja', box).innerHTML = fo ? `<img src="${fo.img}" alt="Foto del producto">` : `<span class="sin-foto">${icon('caja')}<small>Sin foto</small></span>`;
      q('#pnFotoQuitar', box).hidden = !fo;
    };
    box.querySelectorAll('.pn-foto').forEach(inp => (inp.onchange = async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      try { fotoId = await guardarFoto(file); await pintarFoto(); } catch { toast('No se pudo leer la foto. Prueba con otra imagen.', true); }
    }));
    q('#pnFotoQuitar', box).onclick = () => { fotoId = null; pintarFoto(); };
    const existente = () => { const n = q('#pnNom', box).value.trim().toLowerCase(); return S.listar('productos').find(x => x.nombre.trim().toLowerCase() === n) || null; };
    q('#pnNom', box).addEventListener('input', () => {
      const ex = existente();
      q('#pnAviso', box).textContent = ex ? `"${ex.nombre}" ya existe en el inventario: se le agregará un lote nuevo con esta cantidad.` : '';
      if (ex) { if (!q('#pnPrecio', box).value) q('#pnPrecio', box).value = ex.precio || ''; if (!q('#pnCosto', box).value && ex.costo !== '' && ex.costo != null) q('#pnCosto', box).value = ex.costo; if (!fotoId && ex.fotoId) { fotoId = ex.fotoId; pintarFoto(); } }
    });
    f.onsubmit = ev => {
      ev.preventDefault();
      const nombre = q('#pnNom', box).value.trim(), cant = num(q('#pnCant', box).value), precio = num(q('#pnPrecio', box).value), costoTxt = q('#pnCosto', box).value;
      if (!nombre) return toast('Escribe el nombre del producto', true);
      if (!(cant > 0)) return toast('Escribe la cantidad vendida', true);
      if (!(precio > 0)) return toast('Escribe el precio de venta', true);
      const ex = existente(), costo = costoTxt === '' ? '' : num(costoTxt);
      const d = { productoId: ex?.id || null, nombre, referencia: q('#pnRef', box).value.trim(), codigoBarras: q('#pnCb', box).value.trim(), categoria: q('#pnCat', box).value.trim(), costo, precio, lote: q('#pnLote', box).value.trim(), vence: q('#pnVence', box).value, fotoId };
      cerrar();
      alAgregar({ descripcion: nombre + (d.lote ? ` (lote ${d.lote})` : ''), cantidad: cant, valorUnitario: precio, precioLista: precio, costo, vence: d.vence, fotoId: fotoId || ex?.fotoId || null, nuevo: d });
    };
  });
}

/** Tabla de productos de la venta para el detalle. */
export function tablaVenta(p, movs) {
  const inv = inventario(p, movs), f = factorDescuento(p);
  return `<div class="tabla"><table><thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Devuelto</th><th class="num">Precio unit.</th><th class="num">Subtotal</th></tr></thead><tbody>
    ${inv.map(x => `<tr><td>${esc(x.descripcion)}</td><td class="num">${x.cantidad}</td><td class="num">${x.devuelto || ''}</td><td class="num">${money(x.valorUnitario)}</td><td class="num">${money(x.cantidad * x.valorUnitario)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="4">Subtotal</td><td class="num">${money(p.subtotal)}</td></tr>${p.descuentoValor ? `<tr><td colspan="4">Descuento</td><td class="num">−${money(p.descuentoValor)}</td></tr>` : ''}<tr><td colspan="4"><b>Total</b></td><td class="num"><b>${money(p.total)}</b></td></tr></tfoot></table></div>
    ${f < 1 ? '<p class="hint">Las devoluciones se valoran con el descuento general aplicado proporcionalmente.</p>' : ''}`;
}
