// Pruebas del informe de ventas. Ejecutar: node tests/informe-ventas.test.js
import assert from 'node:assert/strict';
import * as V from '../js/informe-ventas.js';

let ok = 0;
const t = (n, fn) => { try { fn(); ok++; console.log('✔', n); } catch (e) { console.error('✘', n, '\n ', e.message); process.exitCode = 1; } };
const base = { interes: { tipo: 'mensual', tasa: 0 }, mora: { activa: false }, admin: { tipo: 'ninguno' } };
const venta = { ...base, id: 'v1', clase: 'venta', personaId: 'A', fecha: '2026-11-10', subtotal: 100000, total: 90000, monto: 60000, cuotaInicial: 30000,
  plan: { tipo: 'cuotas_iguales', numCuotas: 2, periodo: 'mensual', fechaPrimeraCuota: '2026-12-10' },
  productos: [{ productoId: 'p1', descripcion: 'Perfume (lote A)', cantidad: 2, valorUnitario: 40000, costo: 20000 }, { productoId: 'p2', descripcion: 'Gel', cantidad: 4, valorUnitario: 5000, costo: '' }] };
const cons = { ...base, id: 'c1', clase: 'consignacion', personaId: 'B', fecha: '2026-10-01', fechaLimite: '2026-12-31', monto: 100000, plan: { tipo: 'libre' },
  productos: [{ productoId: 'p1', descripcion: 'Perfume', cantidad: 5, valorUnitario: 20000, costo: 12000 }] };
const movs = {
  v1: [{ id: 'i', tipo: 'inicial', fecha: '2026-11-10', valor: 30000 }, { id: 'd', tipo: 'devolucion', fecha: '2026-11-12', valor: 18000, detalle: [{ i: 1, cantidad: 4 }] }],
  c1: [{ id: 'a', tipo: 'pago', fecha: '2026-10-20', valor: 20000, detalle: [{ i: 0, cantidad: 1 }] }, { id: 'b', tipo: 'pago', fecha: '2026-11-05', valor: 40000, detalle: [{ i: 0, cantidad: 2 }] }],
};
const nombres = { A: 'Ana', B: 'Beto' };
const inf = rango => V.informeVentas([venta, cons, { id: 'p', clase: 'prestamo', monto: 5, fecha: '2026-11-01', ...base, plan: { tipo: 'pago_unico', fechaPago: '2026-12-01' } }], id => movs[id] || [], id => nombres[id], rango, '2026-11-30');

t('periodos', () => {
  assert.deepEqual(V.rangoPeriodo('mes', '2026-11-30'), ['2026-11-01', '2026-11-30']);
  assert.deepEqual(V.rangoPeriodo('anterior', '2026-11-30'), ['2026-10-01', '2026-10-31']);
  assert.deepEqual(V.rangoPeriodo('tres', '2026-11-30'), ['2026-09-01', '2026-11-30']);
  assert.deepEqual(V.rangoPeriodo('anio', '2026-11-30'), ['2026-01-01', '2026-11-30']);
});
t('noviembre: venta directa neta de devoluciones con descuento y consignación pagada', () => {
  const r = inf(V.rangoPeriodo('mes', '2026-11-30'));
  // directa: 2 perfumes × 40.000 × 0,9 = 72.000; gel devuelto completo
  assert.equal(r.directas.valor, 72000); assert.equal(r.directas.costo, 40000); assert.equal(r.directas.ganancia, 32000); assert.equal(r.directas.unidades, 2);
  // consignación: 2 perfumes pagados en noviembre × 20.000; costo 24.000
  assert.equal(r.consignacion.valor, 40000); assert.equal(r.consignacion.ganancia, 16000);
  assert.equal(r.total.valor, 112000); assert.equal(r.margen, Math.round(48000 / 112000 * 10000) / 100);
  assert.equal(r.productos[0].nombre, 'Perfume'); assert.equal(r.productos[0].unidades, 4);
  assert.deepEqual(r.porMes.map(m => [m.mes, m.directas, m.consignacion]), [['2026-11', 72000, 40000]]);
  assert.equal(r.hoy.recaudadoVentas, 30000); assert.equal(r.hoy.recaudadoConsig, 40000);
  assert.equal(r.hoy.consigUnidades, 2); assert.equal(r.hoy.consigValor, 40000); assert.equal(r.hoy.consigCosto, 24000);
  assert.equal(r.hoy.porCobrarVentas, 60000 - 18000);
  assert.deepEqual(r.personas.map(p => p.nombre), ['Ana', 'Beto']);
});
t('octubre solo trae la consignación pagada en octubre', () => {
  const r = inf(V.rangoPeriodo('anterior', '2026-11-30'));
  assert.equal(r.directas.valor, 0); assert.equal(r.consignacion.valor, 20000); assert.equal(r.consignacion.documentos, 1);
});
t('sin costo: no inventa ganancia', () => {
  const v2 = { ...venta, id: 'v2', productos: [{ descripcion: 'X', cantidad: 1, valorUnitario: 10000, costo: '' }], subtotal: 10000, total: 10000 };
  const r = V.informeVentas([v2], () => [], () => 'Ana', ['2026-11-01', '2026-11-30'], '2026-11-30');
  assert.equal(r.directas.sinCosto, 10000); assert.equal(r.directas.ganancia, 0); assert.equal(r.margen, null);
});
console.log(`\n${ok} pruebas correctas`);
