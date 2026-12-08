// Pruebas de la carga masiva. Ejecutar: node tests/importar.test.js
import assert from 'node:assert/strict';
import * as M from '../js/importar.js';

let ok = 0;
const t = (nombre, fn) => { try { fn(); ok++; console.log('✔', nombre); } catch (e) { console.error('✘', nombre, '\n ', e.message); process.exitCode = 1; } };
const actuales = [
  { id: 'p1', nombre: 'Perfume Rosa', referencia: 'PR-1', codigoBarras: '7701234567890', precio: 50000, costo: 30000, lotes: [{ id: 'l1', lote: 'A', vence: '2027-01-31', cantidad: 5 }] },
  { id: 'p2', nombre: 'Crema Facial', referencia: '', codigoBarras: '', precio: 20000, costo: '', lotes: [] },
];
const F = (fila, v) => ({ fila, valores: v });

t('números y fechas colombianas', () => {
  assert.equal(M.numero('$ 12.500'), 12500); assert.equal(M.numero('12.500,5'), 12500.5); assert.equal(M.numero('1,250,000'), 1250000); assert.equal(M.numero(''), null); assert.ok(Number.isNaN(M.numero('abc')));
  assert.equal(M.fecha('31/03/2027'), '2027-03-31'); assert.equal(M.fecha('2027-03-31'), '2027-03-31'); assert.equal(M.fecha(46477), '2027-03-31'); assert.equal(M.fecha('31/02/2027'), null); assert.equal(M.fecha(''), '');
  assert.equal(M.codigo('7.7E+12').error !== undefined, true); assert.equal(M.codigo(7701234567890).valor, '7701234567890');
});
t('encabezados con tildes y asteriscos', () => {
  const m = M.mapearEncabezados(M.COLUMNAS.map(c => c.t));
  assert.deepEqual(Object.keys(m).sort(), M.COLUMNAS.map(c => c.k).sort());
  M.COLUMNAS.forEach((c, i) => assert.equal(m[c.k], i, c.k));
});
t('estados: nuevo, lote nuevo, duplicado, error, ejemplo', () => {
  const { items, resumen } = M.planificar([
    F(2, { nombre: 'EJEMPLO - Crema', cantidad: 3 }),
    F(3, { nombre: 'perfume rosa', codigoBarras: '7701234567890', lote: 'A', vence: '31/01/2027', cantidad: 2 }), // lote existente
    F(4, { nombre: 'Perfume Rosa', codigoBarras: '7701234567890', lote: 'B', vence: '30/06/2027', cantidad: 4, precio: 55000 }), // lote nuevo, precio distinto
    F(5, { nombre: 'Labial Mate', referencia: 'LM-9', precio: '15.000', lote: 'X1', cantidad: 10 }), // nuevo
    F(6, { nombre: 'labial mate', lote: 'X1', cantidad: 10 }), // repetido en el archivo
    F(7, { nombre: 'Labial Mate', lote: 'X2', cantidad: 3 }), // lote nuevo del producto nuevo
    F(8, { nombre: '', cantidad: 3 }), // error
    F(9, { nombre: 'Gel', cantidad: -1 }), // error
    F(10, { nombre: 'Crema facial', cantidad: 6 }), // por nombre, lote nuevo sin código
    F(11, { nombre: 'Crema facial', cantidad: 6 }), // mismo lote vacío → duplicado
    F(12, { nombre: 'Rubor', vence: '45/2027', cantidad: 1 }), // fecha mala
    F(13, {}),
  ], actuales);
  const e = Object.fromEntries(items.map(i => [i.fila, i.estado]));
  assert.deepEqual(e, { 2: 'ejemplo', 3: 'duplicado', 4: 'nuevo_lote', 5: 'nuevo_producto', 6: 'duplicado', 7: 'nuevo_lote', 8: 'error', 9: 'error', 10: 'nuevo_lote', 11: 'duplicado', 12: 'error' });
  assert.ok(items.find(i => i.fila === 4).mensajes.some(m => m.includes('se conserva el precio')));
  assert.equal(items.find(i => i.fila === 7).claveProducto, items.find(i => i.fila === 5).claveProducto);
  assert.equal(items.find(i => i.fila === 5).datos.precio, 15000);
  assert.deepEqual([resumen.nuevosProductos, resumen.nuevosLotes, resumen.duplicados, resumen.errores], [1, 3, 3, 3]);
  assert.equal(resumen.unidades, 4 + 10 + 3 + 6);
});
t('código de barras en conflicto', () => {
  const { items } = M.planificar([F(2, { nombre: 'Perfume Rosa', codigoBarras: '999', cantidad: 1 })], actuales);
  assert.equal(items[0].estado, 'error'); // mismo nombre con otro código: se pide revisar
  const r = M.planificar([F(2, { nombre: 'X', referencia: 'PR-1', codigoBarras: '999', cantidad: 1 })], actuales);
  assert.equal(r.items[0].estado, 'error');
});
t('completa costo y precio vacíos sin duplicar lotes', () => {
  const { items, resumen } = M.planificar([
    F(2, { nombre: 'Crema Facial', costo: 9000, precio: 21000, cantidad: 0 }), // solo completa costo (precio ya tenía)
    F(3, { nombre: 'Perfume Rosa', codigoBarras: '7701234567890', costo: 1, precio: 2, lote: 'A', vence: '31/01/2027', cantidad: 5 }), // ya tiene ambos: duplicado
  ], actuales);
  assert.equal(items[0].estado, 'completa'); assert.ok(items[0].mensajes.some(m => m.includes('no tenía costo')));
  assert.ok(items[0].mensajes.some(m => m.includes('se conserva el precio')));
  assert.equal(items[1].estado, 'duplicado'); assert.equal(resumen.completados, 1);
});
t('usados, propietario, comisión, dólares y tallas', () => {
  const personas = [{ id: 'P1', nombre: 'Laura Díaz' }];
  const { items } = M.planificar([
    F(2, { nombre: 'Chaqueta jean', talla: 'M', cantidad: 1, precio: 120000, condicion: 'Usado', propietario: 'laura diaz', modalidad: 'Comisión', comisionPct: 35 }),
    F(3, { nombre: 'Chaqueta jean', talla: 'L', cantidad: 1, precio: 120000, condicion: 'usado', propietario: 'Laura Díaz' }),
    F(4, { nombre: 'Bolso', cantidad: 1, precio: 300000, costo: 50, moneda: 'USD', trm: 4000, condicion: 'usado', propietario: 'Laura Díaz', modalidad: 'compra' }),
    F(5, { nombre: 'Gorra', cantidad: 1, costo: 10, moneda: 'USD' }),
    F(6, { nombre: 'Zapatos', cantidad: 1, propietario: 'Nadie' }),
    F(7, { nombre: 'Chaqueta jean', talla: 'M', cantidad: 1, condicion: 'usado', propietario: 'Laura Díaz' }),
  ], [], { personas, comisionDefecto: 30 });
  const e = Object.fromEntries(items.map(i => [i.fila, i]));
  assert.equal(e[2].estado, 'nuevo_producto'); assert.equal(e[2].datos.propietarioId, 'P1'); assert.equal(e[2].datos.modalidad, 'comision'); assert.equal(e[2].datos.comisionPct, 35); assert.equal(e[2].datos.costo, null);
  assert.equal(e[3].estado, 'nuevo_lote'); assert.equal(e[3].datos.comisionPct, 30); assert.equal(e[3].datos.talla, 'L');
  assert.equal(e[4].datos.costo, 200000); assert.equal(e[4].datos.costoUSD, 50); assert.equal(e[4].datos.modalidad, 'compra');
  assert.equal(e[5].estado, 'error'); assert.equal(e[6].estado, 'error');
  assert.equal(e[7].estado, 'duplicado');
});
console.log(`\n${ok} pruebas correctas`);
