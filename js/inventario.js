// Inventario de mercancía: existencias por lote, asignación FEFO y alertas de vencimiento.
// Funciones puras (sin acceso a la pantalla) para poder probarlas en Node.
//
// Producto: { id, nombre, referencia, codigoBarras, categoria, costo, precio, fotoId, lotes: [{ id, lote, vence, cantidad, ingreso }] }
// Consignación (registro de 'prestamos' con clase 'consignacion'):
//   productos: [{ productoId, loteId, descripcion, cantidad, valorUnitario, costo, vence }]
// Movimientos de la consignación (abonos): { tipo: 'pago'|'devolucion', detalle: [{ i, cantidad }] }
// Venta directa (clase 'venta'): las unidades salen al vender; solo las devoluciones las regresan.

const hoy = () => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())).toISOString().slice(0, 10); };
export const diasPara = (iso, desde = hoy()) => (iso ? Math.round((Date.parse(iso) - Date.parse(desde)) / 86400000) : null);
export const uidLote = () => 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/**
 * Calcula, para cada lote: ingresado, entregado en consignación, devuelto, vendido, en consignación y disponible.
 * documentos: registros con clase 'consignacion' o 'venta'; movimientosDe(id) devuelve sus abonos.
 * excluirConsignacion: id de un documento que se está editando (no se cuenta).
 */
export function existencias(productos, consignaciones, movimientosDe, { excluirConsignacion = null } = {}) {
  const porLote = {};
  for (const pr of productos) for (const l of pr.lotes || []) porLote[l.id] = { entregado: 0, devuelto: 0, vendido: 0, ventaDirecta: 0, devVenta: 0, baja: 0, personas: [] };
  for (const pr of productos) for (const b of pr.bajas || []) if (!b.deshecha && porLote[b.loteId]) porLote[b.loteId].baja += Number(b.cantidad || 0);
  for (const c of consignaciones) {
    if (c.deleted || c.id === excluirConsignacion) continue;
    const items = c.productos || [];
    const mov = { dev: {}, ven: {} };
    for (const m of movimientosDe(c.id) || []) {
      if (m.deleted) continue;
      for (const d of m.detalle || []) {
        const k = m.tipo === 'devolucion' ? 'dev' : 'ven';
        mov[k][d.i] = (mov[k][d.i] || 0) + Number(d.cantidad || 0);
      }
    }
    if (c.clase === 'venta') {
      items.forEach((it, i) => { const x = porLote[it.loteId]; if (!x) return; x.ventaDirecta += Number(it.cantidad || 0); x.devVenta += mov.dev[i] || 0; });
      continue;
    }
    items.forEach((it, i) => {
      const x = porLote[it.loteId]; if (!x) return;
      const cant = Number(it.cantidad || 0), dev = mov.dev[i] || 0, ven = mov.ven[i] || 0;
      x.entregado += cant; x.devuelto += dev; x.vendido += ven;
      const enPoder = cant - dev - ven;
      if (enPoder > 0) x.personas.push({ consignacionId: c.id, codigo: c.codigo, personaId: c.personaId, cantidad: enPoder, fechaLimite: c.fechaLimite });
    });
  }
  const resultado = {};
  for (const pr of productos) {
    const lotes = (pr.lotes || []).map(l => {
      const x = porLote[l.id];
      const ingresado = Number(l.cantidad || 0);
      const vendidoDirecto = x.ventaDirecta - x.devVenta;
      return { ...l, ingresado, entregado: x.entregado, devuelto: x.devuelto, vendido: x.vendido, vendidoDirecto,
        enConsignacion: x.entregado - x.devuelto - x.vendido, deBaja: x.baja, disponible: ingresado - x.entregado + x.devuelto - vendidoDirecto - x.baja, personas: x.personas };
    }).sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999'));
    const sum = k => lotes.reduce((s, l) => s + l[k], 0);
    const conStock = lotes.filter(l => l.disponible > 0 || l.enConsignacion > 0);
    resultado[pr.id] = { producto: pr, lotes, ingresado: sum('ingresado'), disponible: sum('disponible'), enConsignacion: sum('enConsignacion'), vendido: sum('vendido'), vendidoDirecto: sum('vendidoDirecto'), deBaja: sum('deBaja'),
      proximoVence: conStock.map(l => l.vence).filter(Boolean).sort()[0] || null };
  }
  return resultado;
}

/** Reparte una cantidad entre los lotes con existencia, primero los que vencen antes (FEFO). */
export function asignarFEFO(infoProducto, cantidad, talla = null) {
  let resta = Number(cantidad || 0);
  const out = [];
  for (const l of infoProducto.lotes) {
    if (resta <= 0) break;
    if (l.disponible <= 0) continue;
    if (talla !== null && (l.talla || '') !== talla) continue;
    const t = Math.min(resta, l.disponible);
    out.push({ loteId: l.id, lote: l.lote, vence: l.vence || '', talla: l.talla || '', cantidad: t });
    resta -= t;
  }
  return { asignacion: out, faltante: resta };
}

/** Lotes que vencen en los próximos `dias` (o ya vencidos) y aún tienen unidades en bodega o en consignación. */
export function porVencer(info, dias = 30, desde = hoy()) {
  const out = [];
  for (const { producto, lotes } of Object.values(info)) for (const l of lotes) {
    if (!l.vence) continue;
    const d = diasPara(l.vence, desde);
    if (d > dias) continue;
    if (l.disponible > 0) out.push({ producto, lote: l, dias: d, donde: 'bodega', cantidad: l.disponible });
    for (const p of l.personas) out.push({ producto, lote: l, dias: d, donde: 'consignacion', cantidad: p.cantidad, ...p });
  }
  return out.sort((a, b) => a.dias - b.dias);
}

/** Valida que una consignación no entregue más de lo disponible por lote. Devuelve lista de errores. */
export function validarEntrega(items, info) {
  const pedido = {};
  for (const it of items) if (it.loteId) pedido[it.loteId] = (pedido[it.loteId] || 0) + Number(it.cantidad || 0);
  const errores = [];
  for (const [loteId, cant] of Object.entries(pedido)) {
    for (const { producto, lotes } of Object.values(info)) {
      const l = lotes.find(x => x.id === loteId);
      if (l && cant > l.disponible) errores.push(`${producto.nombre}${l.lote ? ' (lote ' + l.lote + ')' : ''}: hay ${l.disponible} disponibles y se piden ${cant}.`);
    }
  }
  return errores;
}

/** Ganancia de una consignación: esperada (todo vendido) y realizada (lo ya vendido). */
export function gananciaConsignacion(c, movimientos = []) {
  const items = c.productos || [];
  const ven = {};
  for (const m of movimientos) if (!m.deleted && m.tipo !== 'devolucion') for (const d of m.detalle || []) ven[d.i] = (ven[d.i] || 0) + Number(d.cantidad || 0);
  const dev = {};
  for (const m of movimientos) if (!m.deleted && m.tipo === 'devolucion') for (const d of m.detalle || []) dev[d.i] = (dev[d.i] || 0) + Number(d.cantidad || 0);
  let esperada = 0, realizada = 0, conCosto = false;
  items.forEach((it, i) => {
    const cu = costoUnitarioItem(it, Number(it.valorUnitario || 0));
    if (cu == null) return;
    conCosto = true;
    const margen = Number(it.valorUnitario || 0) - cu;
    esperada += margen * (Number(it.cantidad || 0) - (dev[i] || 0));
    realizada += margen * (ven[i] || 0);
  });
  return { conCosto, esperada, realizada };
}

// ---------- Auditoría: muestreo AQL (ISO 2859-1 / ANSI Z1.4, inspección normal, nivel general II, muestreo simple) ----------
export const AQL_NIVELES = [0.65, 1, 1.5, 2.5, 4, 6.5];
const LETRAS = [['A', 2, 8, 2], ['B', 9, 15, 3], ['C', 16, 25, 5], ['D', 26, 50, 8], ['E', 51, 90, 13], ['F', 91, 150, 20], ['G', 151, 280, 32], ['H', 281, 500, 50],
  ['J', 501, 1200, 80], ['K', 1201, 3200, 125], ['L', 3201, 10000, 200], ['M', 10001, 35000, 315], ['N', 35001, 150000, 500], ['P', 150001, 500000, 800], ['Q', 500001, Infinity, 1250]];
// Fila (letra) donde cada AQL tiene su primer plan Ac=0; desde ahí la tabla sigue el patrón ↑, ↓, 1, 2, 3, 5, 7, 10, 14, 21.
const INICIO_AC0 = { 0.65: 5, 1: 4, 1.5: 3, 2.5: 2, 4: 1, 6.5: 0 };
const SERIE_AC = [1, 2, 3, 5, 7, 10, 14, 21];

/** Plan de muestreo para un lote de N ítems: { letra, n, ac, re, completo } */
export function planAQL(N, aql) {
  N = Math.max(0, Math.floor(N));
  if (N <= 1) return { letra: '-', letraPlan: '-', n: N, ac: 0, re: 1, completo: true };
  const c0 = INICIO_AC0[aql];
  if (c0 === undefined) throw new Error('Nivel AQL no soportado: ' + aql);
  const i = Math.max(0, LETRAS.findIndex(l => N >= l[1] && N <= l[2]));
  let j, ac;
  if (i <= c0) { j = c0; ac = 0; }              // ↓ o primer plan Ac=0
  else if (i === c0 + 1) { j = c0; ac = 0; }     // ↑
  else if (i === c0 + 2) { j = c0 + 3; ac = 1; } // ↓
  else { let k = i - (c0 + 3); j = i; if (k > 7) { k = 7; j = c0 + 10; } ac = SERIE_AC[k]; }
  const nPlan = LETRAS[j][3];
  return { letra: LETRAS[i][0], letraPlan: LETRAS[j][0], n: Math.min(nPlan, N), ac, re: ac + 1, completo: nPlan >= N };
}

/** Elige `n` elementos al azar sin repetir (con generador criptográfico si existe). */
export function muestraAleatoria(lista, n, azar = null) {
  const a = [...lista];
  const rnd = azar || (k => { if (globalThis.crypto?.getRandomValues) { const u = new Uint32Array(1); globalThis.crypto.getRandomValues(u); return u[0] % k; } return Math.floor(Math.random() * k); });
  const m = Math.min(n, a.length);
  for (let i = 0; i < m; i++) { const j = i + rnd(a.length - i); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, m);
}

/** Califica una auditoría terminada. items: [{ sistema, fisico, costo }] */
export function calificarAuditoria(items, plan) {
  const contados = items.filter(x => x.fisico !== '' && x.fisico != null);
  const d = contados.filter(x => Number(x.fisico) !== Number(x.sistema)).length;
  const totalSis = contados.reduce((s, x) => s + Math.abs(Number(x.sistema)), 0);
  const difAbs = contados.reduce((s, x) => s + Math.abs(Number(x.fisico) - Number(x.sistema)), 0);
  const valor = contados.reduce((s, x) => s + (Number(x.fisico) - Number(x.sistema)) * Number(x.costo || 0), 0);
  const exItems = contados.length ? ((contados.length - d) / contados.length) * 100 : 0;
  const exUnid = totalSis ? Math.max(0, (1 - difAbs / totalSis) * 100) : (difAbs ? 0 : 100);
  const aprobado = d <= plan.ac;
  const nota = exItems >= 98 ? 'Excelente' : exItems >= 95 ? 'Buena' : exItems >= 90 ? 'Regular' : 'Deficiente';
  return { contados: contados.length, defectuosos: d, aprobado, exactitudItems: Math.round(exItems * 10) / 10, exactitudUnidades: Math.round(exUnid * 10) / 10, valorDiferencia: valor, nota };
}

/** Documentos que mueven inventario (consignaciones y ventas directas). */
export const mueveInventario = p => p && (p.clase === 'consignacion' || p.clase === 'venta');

/** Valor de la mercancía en bodega a costo y a precio de venta, y cuántos productos con existencias no tienen costo o precio. */
export function valorBodega(info) {
  const sinValor = v => v === '' || v == null || !(Number(v) > 0);
  const r = { unidades: 0, costo: 0, precio: 0, sinCosto: 0, sinPrecio: 0, unidSinCosto: 0, unidSinPrecio: 0, productos: 0, comisionPrecio: 0, comisionUnidades: 0 };
  for (const { producto: p, disponible } of Object.values(info)) {
    if (!(disponible > 0)) continue;
    r.productos++; r.unidades += disponible;
    if (esComision(p)) { r.comisionUnidades += disponible; r.comisionPrecio += disponible * Number(p.precio || 0); } // no es mercancía tuya: no tiene costo para ti
    else if (sinValor(p.costo)) { r.sinCosto++; r.unidSinCosto += disponible; } else r.costo += disponible * Number(p.costo);
    if (sinValor(p.precio)) { r.sinPrecio++; r.unidSinPrecio += disponible; } else r.precio += disponible * Number(p.precio);
  }
  return r;
}

// ---------- Clasificación: condición, propietario, comisión, dólares y tallas ----------
export const CONDICIONES = { nuevo: 'Nuevo', usado: 'Usado' };
export const MODALIDADES = { propio: 'Propio', comision: 'Por comisión', compra: 'Compra directa' };
/** El artículo es de un propietario y se vende por comisión (no es inventario propio). */
export const esComision = p => p?.modalidad === 'comision' && !!p?.propietarioId;
/** Costo por unidad de un ítem vendido o entregado. En comisión es la parte del propietario sobre el precio cobrado (tu ganancia es la comisión). null = sin costo registrado. */
export function costoUnitarioItem(it, valorNetoUnidad) {
  if (esComision(it)) return valorNetoUnidad * (1 - Number(it.comisionPct || 0) / 100);
  return it.costo === '' || it.costo == null ? null : Number(it.costo);
}
/** Costo en pesos: si se registró en dólares, con la TRM del día de ingreso. */
export function costoEnPesos({ costoMoneda, costoUSD, trm, costo }) {
  if (costoMoneda === 'USD') { const u = Number(costoUSD), t = Number(trm); return u > 0 && t > 0 ? Math.round(u * t) : ''; }
  return costo === '' || costo == null ? '' : Number(costo);
}
/** Datos de clasificación que se copian a cada ítem vendido o entregado (para que cambios posteriores no alteren lo ya vendido). */
export const clasificacionDe = p => ({ condicion: p.condicion || 'nuevo', propietarioId: p.propietarioId || '', modalidad: p.modalidad || 'propio', comisionPct: esComision(p) ? Number(p.comisionPct || 0) : 0 });
/** Tallas con unidades disponibles de un producto: [{ talla, disponible }]. */
export function tallasDisponibles(infoProducto) {
  const m = {};
  for (const l of infoProducto.lotes) m[l.talla || ''] = (m[l.talla || ''] || 0) + Math.max(0, l.disponible);
  return Object.entries(m).map(([talla, disponible]) => ({ talla, disponible })).sort((a, b) => ordenTalla(a.talla) - ordenTalla(b.talla) || a.talla.localeCompare(b.talla, 'es', { numeric: true }));
}
const ORDEN = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const ordenTalla = t => { const i = ORDEN.indexOf(String(t).toUpperCase()); return i < 0 ? 100 : i; };

/** Reparte n unidades de un producto por FEFO y agrega las filas de consignación/venta. */
export function agregarFilasFEFO(x, n, talla, filas, errores) {
  if (!x) { errores.push('El producto ya no está en el inventario'); return; }
  const pr = x.producto, pid = pr.id;
  const { asignacion, faltante } = asignarFEFO(x, n, talla);
  if (faltante > 0) { errores.push(`${pr.nombre}${talla ? ' talla ' + talla : ''}: solo hay ${n - faltante} disponibles`); return; }
  const costo = esComision(pr) || pr.costo === '' || pr.costo == null ? '' : Number(pr.costo);
  for (const a of asignacion) filas.push({ productoId: pid, loteId: a.loteId, lote: a.lote, vence: a.vence, talla: a.talla || '', ...clasificacionDe(pr),
    descripcion: pr.nombre + (a.talla ? ` (talla ${a.talla})` : '') + (a.lote ? ` (lote ${a.lote})` : ''), cantidad: a.cantidad, valorUnitario: Number(pr.precio || 0), costo, fotoId: pr.fotoId || null });
}

/** Descuenta de la información de existencias las filas ya elegidas (para no tomar dos veces el mismo lote). */
export function descontarFilas(info, filas) {
  for (const f of filas) { const x = info[f.productoId]; const l = x?.lotes.find(l => l.id === f.loteId); if (l) { l.disponible -= Number(f.cantidad || 0); x.disponible -= Number(f.cantidad || 0); } }
}

// ---------- Bajas de inventario (v2.19): mercancía que sale sin venderse ----------
export const MOTIVOS_BAJA = { personal: 'Uso personal', regalo: 'Regalo', danado: 'Dañado o vencido', perdida: 'Pérdida o robo' };

/** Filas de baja (por lote, FEFO) para un producto. Devuelve { filas, faltante }. */
export function filasBaja(infoProducto, cantidad, talla = null) {
  const { asignacion, faltante } = asignarFEFO(infoProducto, cantidad, talla);
  return { filas: asignacion.map(a => ({ loteId: a.loteId, lote: a.lote, talla: a.talla, cantidad: a.cantidad })), faltante };
}

/** Todas las bajas vigentes (no deshechas) entre desde y hasta (fechas ISO, incluidas), con su valor a costo. */
export function bajasEntre(productos, desde = '0000-01-01', hasta = '9999-12-31', { incluirDeshechas = false } = {}) {
  const out = [];
  for (const p of productos) {
    if (p.deleted) continue;
    for (const b of p.bajas || []) {
      if (b.deshecha && !incluirDeshechas) continue;
      const f = String(b.fecha || '').slice(0, 10);
      if (f < desde || f > hasta) continue;
      out.push({ ...b, producto: p, valor: Number(b.cantidad || 0) * Number(b.costoUnit || 0) });
    }
  }
  return out.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado || '').localeCompare(String(a.creado || '')));
}

/** Totales por motivo: { motivo: { unidades, valor } } y total. */
export function resumenBajas(bajas) {
  const r = { porMotivo: {}, unidades: 0, valor: 0, sinCosto: 0 };
  for (const b of bajas) {
    const m = (r.porMotivo[b.motivo] ||= { unidades: 0, valor: 0 });
    m.unidades += Number(b.cantidad || 0); m.valor += b.valor; r.unidades += Number(b.cantidad || 0); r.valor += b.valor;
    if (!(Number(b.costoUnit) > 0)) r.sinCosto += Number(b.cantidad || 0);
  }
  return r;
}
