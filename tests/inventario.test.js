// Pruebas del inventario. Ejecutar: node tests/inventario.test.js
import assert from 'node:assert/strict';
import * as I from '../js/inventario.js';

let ok = 0;
const t = (nombre, fn) => { try { fn(); ok++; console.log('✔', nombre); } catch (e) { console.error('✘', nombre, '\n ', e.message); process.exitCode = 1; } };

const productos = [
  { id: 'p1', nombre: 'Perfume A', costo: 30000, precio: 50000, lotes: [{ id: 'l2', lote: 'B', vence: '2027-06-01', cantidad: 10 }, { id: 'l1', lote: 'A', vence: '2026-12-15', cantidad: 4 }] },
  { id: 'p2', nombre: 'Crema', costo: 10000, precio: 20000, lotes: [{ id: 'l3', lote: '', vence: '', cantidad: 6 }] },
];

t('existencias iniciales y orden por vencimiento', () => {
  const inf = I.existencias(productos, [], () => []);
  assert.equal(inf.p1.disponible, 14); assert.equal(inf.p1.lotes[0].id, 'l1', 'primero el que vence antes');
  assert.equal(inf.p1.proximoVence, '2026-12-15'); assert.equal(inf.p2.proximoVence, null);
});

t('FEFO: reparte primero el lote que vence antes', () => {
  const inf = I.existencias(productos, [], () => []);
  const r = I.asignarFEFO(inf.p1, 6);
  assert.deepEqual(r.asignacion.map(a => [a.loteId, a.cantidad]), [['l1', 4], ['l2', 2]]);
  assert.equal(r.faltante, 0);
  assert.equal(I.asignarFEFO(inf.p1, 20).faltante, 6);
});

const cons = [{ id: 'c1', codigo: 'CO-1', personaId: 'x', fechaLimite: '2027-01-01', productos: [
  { productoId: 'p1', loteId: 'l1', cantidad: 4, valorUnitario: 50000, costo: 30000 },
  { productoId: 'p1', loteId: 'l2', cantidad: 2, valorUnitario: 50000, costo: 30000 },
  { productoId: 'p2', loteId: 'l3', cantidad: 3, valorUnitario: 20000, costo: 10000 }] }];
const movs = { c1: [{ tipo: 'pago', detalle: [{ i: 0, cantidad: 3 }] }, { tipo: 'devolucion', detalle: [{ i: 2, cantidad: 1 }] }] };

t('entregas, ventas y devoluciones mueven las existencias', () => {
  const inf = I.existencias(productos, cons, id => movs[id] || []);
  const l1 = inf.p1.lotes.find(l => l.id === 'l1'), l3 = inf.p2.lotes[0];
  assert.equal(l1.disponible, 0); assert.equal(l1.enConsignacion, 1); assert.equal(l1.vendido, 3);
  assert.equal(l3.disponible, 4, '6 - 3 entregadas + 1 devuelta'); assert.equal(l3.enConsignacion, 2);
  assert.equal(inf.p1.disponible, 8); assert.equal(inf.p1.enConsignacion, 3);
});

t('validar entrega contra lo disponible (excluyendo la consignación que se edita)', () => {
  const inf = I.existencias(productos, cons, id => movs[id] || []);
  assert.equal(I.validarEntrega([{ loteId: 'l2', cantidad: 9 }], inf).length, 1);
  assert.equal(I.validarEntrega([{ loteId: 'l2', cantidad: 8 }], inf).length, 0);
  const sinEsta = I.existencias(productos, cons, id => movs[id] || [], { excluirConsignacion: 'c1' });
  assert.equal(sinEsta.p1.disponible, 14);
});

t('por vencer: bodega y consignación', () => {
  const inf = I.existencias(productos, cons, id => movs[id] || []);
  const pv = I.porVencer(inf, 30, '2026-11-26');
  assert.equal(pv.length, 1); assert.equal(pv[0].donde, 'consignacion'); assert.equal(pv[0].cantidad, 1); assert.equal(pv[0].dias, 19);
});

t('ganancia de la consignación', () => {
  const g = I.gananciaConsignacion(cons[0], movs.c1);
  assert.equal(g.realizada, 3 * 20000);
  assert.equal(g.esperada, 6 * 20000 + 2 * 10000);
});



// ---------- AQL ----------
t('AQL: planes conocidos de la norma (nivel II, normal)', () => {
  const casos = [[100, 2.5, 'F', 20, 1], [40, 1, 'D', 13, 0], [60, 2.5, 'E', 20, 1], [30, 2.5, 'D', 5, 0], [500, 1, 'H', 50, 1],
    [1000, 4, 'J', 80, 7], [20000, 6.5, 'M', 200, 21], [200, 0.65, 'G', 20, 0], [1500, 2.5, 'K', 125, 7], [3000, 1, 'K', 125, 3], [5, 6.5, 'A', 2, 0], [10, 4, 'B', 3, 0]];
  for (const [N, aql, letra, n, ac] of casos) {
    const p = I.planAQL(N, aql);
    assert.equal(p.letra, letra, `N=${N} AQL ${aql}: letra`);
    assert.equal(p.n, n, `N=${N} AQL ${aql}: muestra`);
    assert.equal(p.ac, ac, `N=${N} AQL ${aql}: Ac`);
    assert.equal(p.re, ac + 1);
  }
});
t('AQL: lote pequeño se revisa completo', () => {
  const p = I.planAQL(4, 0.65);
  assert.equal(p.n, 4); assert.equal(p.completo, true);
  assert.equal(I.planAQL(1, 1).n, 1);
});
t('muestra aleatoria sin repetir', () => {
  const m = I.muestraAleatoria([...Array(50).keys()], 13);
  assert.equal(m.length, 13); assert.equal(new Set(m).size, 13);
  assert.equal(I.muestraAleatoria([1, 2], 5).length, 2);
});
t('calificar auditoría', () => {
  const r = I.calificarAuditoria([{ sistema: 10, fisico: 10, costo: 1000 }, { sistema: 5, fisico: 4, costo: 2000 }, { sistema: 3, fisico: 3 }], { ac: 0, re: 1 });
  assert.equal(r.defectuosos, 1); assert.equal(r.aprobado, false); assert.equal(r.exactitudItems, 66.7);
  assert.equal(r.exactitudUnidades, 94.4); assert.equal(r.valorDiferencia, -2000);
});

t('venta directa descuenta inventario y la devolución lo regresa', () => {
  const productos = [{ id: 'p', nombre: 'X', lotes: [{ id: 'l1', cantidad: 10 }] }];
  const docs = [
    { id: 'v1', clase: 'venta', productos: [{ productoId: 'p', loteId: 'l1', cantidad: 4 }] },
    { id: 'c1', clase: 'consignacion', productos: [{ productoId: 'p', loteId: 'l1', cantidad: 3 }] },
  ];
  const movs = { v1: [{ tipo: 'devolucion', detalle: [{ i: 0, cantidad: 1 }] }, { tipo: 'pago', valor: 5 }, { tipo: 'inicial', valor: 2 }], c1: [{ tipo: 'pago', detalle: [{ i: 0, cantidad: 1 }] }] };
  const r = I.existencias(productos, docs, id => movs[id])['p'];
  assert.equal(r.vendidoDirecto, 3); assert.equal(r.enConsignacion, 2); assert.equal(r.vendido, 1); assert.equal(r.disponible, 10 - 3 - 3);
  const r2 = I.existencias(productos, docs, id => movs[id], { excluirConsignacion: 'v1' })['p'];
  assert.equal(r2.disponible, 7);
});
t('valor en bodega a costo y a precio, con faltantes', () => {
  const info = { a: { producto: { costo: 1000, precio: 2000 }, disponible: 3 }, b: { producto: { costo: '', precio: 500 }, disponible: 2 }, c: { producto: { costo: 10, precio: 0 }, disponible: 0 } };
  const v = I.valorBodega(info);
  assert.deepEqual([v.unidades, v.costo, v.precio, v.sinCosto, v.sinPrecio, v.productos], [5, 3000, 7000, 1, 0, 2]);
});
console.log(`\n${ok} pruebas superadas`);
