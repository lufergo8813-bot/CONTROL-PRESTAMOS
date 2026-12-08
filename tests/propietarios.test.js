// Pruebas de propietarios, comisión, dólares y tallas. Ejecutar: node tests/propietarios.test.js
import assert from 'node:assert/strict';
import * as I from '../js/inventario.js';
import { liquidacionPropietarios } from '../js/propietarios.js';

let ok = 0;
const t = (n, fn) => { try { fn(); ok++; console.log('✔', n); } catch (e) { console.error('✘', n, '\n ', e.message); process.exitCode = 1; } };

t('costo en dólares con TRM de ingreso', () => {
  assert.equal(I.costoEnPesos({ costoMoneda: 'USD', costoUSD: 20, trm: 3523.12 }), 70462);
  assert.equal(I.costoEnPesos({ costoMoneda: 'USD', costoUSD: 20, trm: '' }), '');
  assert.equal(I.costoEnPesos({ costoMoneda: 'COP', costo: 5000 }), 5000);
});
t('tallas: disponibles por talla y FEFO dentro de la talla', () => {
  const info = { lotes: [{ id: 'a', talla: 'M', disponible: 2, lote: '' }, { id: 'b', talla: 'S', disponible: 1 }, { id: 'c', talla: 'M', disponible: 3 }, { id: 'd', talla: 'XL', disponible: 0 }] };
  assert.deepEqual(I.tallasDisponibles(info), [{ talla: 'S', disponible: 1 }, { talla: 'M', disponible: 5 }, { talla: 'XL', disponible: 0 }]);
  const r = I.asignarFEFO(info, 4, 'M');
  assert.deepEqual(r.asignacion.map(x => [x.loteId, x.cantidad, x.talla]), [['a', 2, 'M'], ['c', 2, 'M']]); assert.equal(r.faltante, 0);
  assert.equal(I.asignarFEFO(info, 2, 'S').faltante, 1);
});
t('valor en bodega: lo de comisión no cuenta como costo propio', () => {
  const v = I.valorBodega({ a: { producto: { costo: 1000, precio: 3000 }, disponible: 2 }, b: { producto: { modalidad: 'comision', propietarioId: 'P', costo: '', precio: 50000 }, disponible: 1 } });
  assert.deepEqual([v.costo, v.precio, v.sinCosto, v.comisionPrecio, v.comisionUnidades], [2000, 56000, 0, 50000, 1]);
});
t('liquidación: venta a cuotas paga al propietario en proporción a lo cobrado', () => {
  const venta = { id: 'v', clase: 'venta', codigo: 'VE-1', fecha: '2026-12-01', subtotal: 200000, total: 200000,
    productos: [{ descripcion: 'Bolso usado', cantidad: 1, valorUnitario: 150000, modalidad: 'comision', propietarioId: 'P', comisionPct: 30 }, { descripcion: 'Propio', cantidad: 1, valorUnitario: 50000, modalidad: 'propio' }] };
  const cons = { id: 'c', clase: 'consignacion', codigo: 'CO-1', productos: [{ descripcion: 'Chaqueta', cantidad: 2, valorUnitario: 100000, modalidad: 'comision', propietarioId: 'P', comisionPct: 20 }] };
  const movs = { v: [{ tipo: 'inicial', fecha: '2026-12-01', valor: 50000 }], c: [{ tipo: 'pago', fecha: '2026-12-02', valor: 100000, detalle: [{ i: 0, cantidad: 1 }] }] };
  const r = liquidacionPropietarios([venta, cons], id => movs[id], [{ propietarioId: 'P', fecha: '2026-12-03', valor: 50000 }]).P;
  // venta: parte 105.000, cobrado 25% → 26.250; consignación: 1 × 100.000 × 0,8 = 80.000
  assert.equal(r.vendido, 250000); assert.equal(r.comision, 65000); assert.equal(r.debido, 106250); assert.equal(r.porCobrar, 78750);
  assert.equal(r.pagado, 50000); assert.equal(r.pendiente, 56250); assert.equal(r.unidades, 2);
});
t('liquidación: devoluciones no generan deuda', () => {
  const v = { id: 'v', clase: 'venta', subtotal: 100, total: 100, productos: [{ cantidad: 1, valorUnitario: 100, modalidad: 'comision', propietarioId: 'P', comisionPct: 10 }] };
  const r = liquidacionPropietarios([v], () => [{ tipo: 'inicial', valor: 100 }, { tipo: 'devolucion', valor: 100, detalle: [{ i: 0, cantidad: 1 }] }]);
  assert.equal(r.P, undefined);
});
console.log(`\n${ok} pruebas correctas`);
