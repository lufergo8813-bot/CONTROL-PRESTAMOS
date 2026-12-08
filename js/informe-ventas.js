// Informe de ventas (directas y en consignación): cálculos puros, sin pantalla.
import * as C from './calc.js';
import { costoUnitarioItem } from './inventario.js';

export const PERIODOS_VENTAS = { mes: 'Este mes', anterior: 'Mes anterior', tres: 'Últimos 3 meses', anio: 'Este año', todo: 'Todo' };

/** Rango [desde, hasta] (AAAA-MM-DD, inclusivo) de un periodo. */
export function rangoPeriodo(clave, hoy = C.hoyISO()) {
  const ini = hoy.slice(0, 8) + '01';
  if (clave === 'mes') return [ini, hoy];
  if (clave === 'anterior') { const d = C.addMonths(ini, -1); return [d, C.addDays(ini, -1)]; }
  if (clave === 'tres') return [C.addMonths(ini, -2), hoy];
  if (clave === 'anio') return [hoy.slice(0, 4) + '-01-01', hoy];
  return ['0000-01-01', hoy];
}

const r2 = v => Math.round(v * 100) / 100;
const vivos = l => l.filter(x => !x.deleted);

/** Unidades devueltas por ítem en una lista de movimientos. */
function devueltos(movs) {
  const m = {};
  for (const a of movs) if (a.tipo === 'devolucion') for (const d of a.detalle || []) m[d.i] = (m[d.i] || 0) + Number(d.cantidad || 0);
  return m;
}

/**
 * docs: préstamos (se usan los de clase 'venta' y 'consignacion'); abonosDe(id) → movimientos; nombreDe(personaId) → nombre.
 * Ventas directas: cuentan en la fecha de la venta, descontando lo devuelto.
 * Consignación: cuenta lo que el consignatario pagó como vendido (movimientos tipo pago con detalle), en la fecha de ese pago.
 */
export function informeVentas(docs, abonosDe, nombreDe, [desde, hasta], hoy = C.hoyISO(), dec = 0) {
  const enRango = f => f && f >= desde && f <= hasta;
  const vacio = () => ({ valor: 0, costo: 0, ganancia: 0, unidades: 0, sinCosto: 0, documentos: 0 });
  const tot = { directas: vacio(), consignacion: vacio() };
  const porMes = {}, porProducto = {}, porPersona = {};
  const sumar = (tipo, fecha, it, unidades, valor, personaId) => {
    if (!(unidades > 0)) return;
    const c = costoUnitarioItem(it, valor / unidades), costo = c == null ? 0 : unidades * c, gan = c == null ? 0 : valor - costo;
    const T = tot[tipo]; T.valor += valor; T.unidades += unidades; if (c == null) T.sinCosto += valor; else { T.costo += costo; T.ganancia += gan; }
    const mes = (porMes[fecha.slice(0, 7)] = porMes[fecha.slice(0, 7)] || { directas: 0, consignacion: 0, costo: 0, ganancia: 0, sinCosto: 0 });
    mes[tipo] += valor; if (c == null) mes.sinCosto += valor; else { mes.costo += costo; mes.ganancia += gan; }
    const kP = it.productoId || it.descripcion;
    const P = (porProducto[kP] = porProducto[kP] || { nombre: String(it.descripcion || '').replace(/ \(lote .*\)$/, ''), unidades: 0, valor: 0, ganancia: 0, sinCosto: 0 });
    P.unidades += unidades; P.valor += valor; if (c == null) P.sinCosto += valor; else P.ganancia += gan;
    const Q = (porPersona[personaId] = porPersona[personaId] || { personaId, nombre: nombreDe(personaId), directas: 0, consignacion: 0, porCobrar: 0, enConsignacion: 0 });
    Q[tipo] += valor;
  };
  const hoyEstado = { porCobrarVentas: 0, vencidoVentas: 0, porCobrarConsig: 0, vencidoConsig: 0, consigUnidades: 0, consigValor: 0, consigCosto: 0, recaudadoVentas: 0, recaudadoConsig: 0 };

  for (const p of vivos(docs)) {
    if (p.clase !== 'venta' && p.clase !== 'consignacion') continue;
    const movs = vivos(abonosDe(p.id) || []), dev = devueltos(movs), items = p.productos || [];
    const e = C.estadoCuenta(p, movs, hoy, dec);
    const Q = () => (porPersona[p.personaId] = porPersona[p.personaId] || { personaId: p.personaId, nombre: nombreDe(p.personaId), directas: 0, consignacion: 0, porCobrar: 0, enConsignacion: 0 });
    if (p.clase === 'venta') {
      const f = Number(p.subtotal) > 0 ? Number(p.total) / Number(p.subtotal) : 1;
      if (enRango(p.fecha)) {
        tot.directas.documentos++;
        items.forEach((it, i) => { const u = Number(it.cantidad || 0) - (dev[i] || 0); sumar('directas', p.fecha, it, u, u * Number(it.valorUnitario || 0) * f, p.personaId); });
      }
      for (const a of movs) if (a.tipo !== 'devolucion' && enRango(a.fecha)) hoyEstado.recaudadoVentas += Number(a.valor || 0);
      if (e.estado !== 'pagado') { hoyEstado.porCobrarVentas += e.totalParaSaldar; hoyEstado.vencidoVentas += e.atraso + e.moraPendiente; Q().porCobrar += e.totalParaSaldar; }
    } else {
      let cuenta = false;
      for (const a of movs) {
        if (a.tipo === 'devolucion' || !enRango(a.fecha)) continue;
        hoyEstado.recaudadoConsig += Number(a.valor || 0);
        for (const d of a.detalle || []) { const it = items[d.i]; if (it) { sumar('consignacion', a.fecha, it, Number(d.cantidad || 0), Number(d.cantidad || 0) * Number(it.valorUnitario || 0), p.personaId); cuenta = true; } }
      }
      if (cuenta) tot.consignacion.documentos++;
      // mercancía que sigue en poder de los consignatarios (hoy)
      const vend = {};
      for (const a of movs) if (a.tipo !== 'devolucion') for (const d of a.detalle || []) vend[d.i] = (vend[d.i] || 0) + Number(d.cantidad || 0);
      items.forEach((it, i) => {
        const u = Number(it.cantidad || 0) - (dev[i] || 0) - (vend[i] || 0); if (u <= 0) return;
        hoyEstado.consigUnidades += u; hoyEstado.consigValor += u * Number(it.valorUnitario || 0); hoyEstado.consigCosto += u * (costoUnitarioItem(it, Number(it.valorUnitario || 0)) || 0);
        Q().enConsignacion += u * Number(it.valorUnitario || 0);
      });
      if (e.estado !== 'pagado') { hoyEstado.porCobrarConsig += e.totalParaSaldar; hoyEstado.vencidoConsig += ['vencido', 'mora'].includes(e.estado) ? e.totalParaSaldar : 0; Q().porCobrar += e.totalParaSaldar; }
    }
  }
  const redo = o => { for (const k in o) if (typeof o[k] === 'number') o[k] = r2(o[k]); return o; };
  const total = vacio();
  for (const k of ['valor', 'costo', 'ganancia', 'unidades', 'sinCosto', 'documentos']) total[k] = tot.directas[k] + tot.consignacion[k];
  const conCosto = total.valor - total.sinCosto;
  return {
    desde, hasta, directas: redo(tot.directas), consignacion: redo(tot.consignacion), total: redo(total),
    margen: conCosto > 0 ? r2((total.ganancia / conCosto) * 100) : null,
    porMes: Object.entries(porMes).sort(([a], [b]) => a.localeCompare(b)).map(([mes, v]) => redo({ mes, ...v, total: v.directas + v.consignacion })),
    productos: Object.values(porProducto).map(redo).sort((a, b) => b.valor - a.valor),
    personas: Object.values(porPersona).map(redo).filter(x => x.directas || x.consignacion || x.porCobrar || x.enConsignacion).sort((a, b) => (b.directas + b.consignacion) - (a.directas + a.consignacion) || b.porCobrar - a.porCobrar),
    hoy: redo(hoyEstado),
  };
}
