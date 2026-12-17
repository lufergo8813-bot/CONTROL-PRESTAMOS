// Vendedor de prueba (v2.18): la administradora o la socia ensayan la app del vendedor completa,
// con una persona marcada `prueba`. En su vista previa todo se guarda de verdad (pedidos, reportes,
// precios, kits) como si lo hiciera el vendedor; "Borrar ensayo" deshace todo lo de esa persona.
import * as S from './store.js';

let ensayoPid = null;
/** Persona con la que actúa la vista de vendedor: el vendedor conectado o, en ensayo, la persona de prueba. */
export const personaVend = () => ensayoPid || S.syncCfg().persona;
export const esPrueba = id => !!(id && S.obtener('personas', id)?.prueba);
export const entrarEnsayo = id => { ensayoPid = esPrueba(id) ? id : null; return !!ensayoPid; };
export const salirEnsayo = () => { ensayoPid = null; };
export const personaPrueba = () => S.listar('personas').find(p => p.prueba) || null;

export function crearPersonaPrueba() {
  return personaPrueba() || S.guardar('personas', { nombre: 'Vendedor de prueba', prueba: true, catalogoGeneral: true, notas: 'Persona para ensayar la app del vendedor. Se borra con "Borrar ensayo".' });
}

/** Lo que se borraría: para mostrarlo antes de confirmar. */
export function resumenEnsayo(pid) {
  const cons = S.listar('prestamos').filter(p => p.personaId === pid);
  const ids = new Set(cons.map(p => p.id));
  const abonos = S.listar('abonos').filter(a => ids.has(a.prestamoId));
  const reportes = S.listar('reportes').filter(r => r.personaId === pid || ids.has(r.prestamoId));
  const pagares = S.listar('pagares').filter(g => ids.has(g.refId));
  const envios = S.listar('envios').filter(e => ids.has(e.prestamoId));
  return { cons, abonos, reportes, pagares, envios };
}

/** Borra la persona de prueba y todo lo suyo. La mercancía vuelve sola al inventario (se calcula de las consignaciones). */
export function borrarEnsayo(pid) {
  if (!esPrueba(pid)) throw new Error('Solo se puede borrar el vendedor de prueba.');
  const r = resumenEnsayo(pid);
  r.abonos.forEach(a => S.borrar('abonos', a.id));
  r.reportes.forEach(x => S.borrar('reportes', x.id));
  r.pagares.forEach(x => S.borrar('pagares', x.id));
  r.envios.forEach(x => S.borrar('envios', x.id));
  r.cons.forEach(p => S.borrar('prestamos', p.id));
  S.borrar('personas', pid);
  if (ensayoPid === pid) ensayoPid = null;
  return r;
}
