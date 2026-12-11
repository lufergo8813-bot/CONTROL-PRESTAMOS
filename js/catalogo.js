// Catálogo: artículos del inventario para mostrar (administradora y socia) y publicación del catálogo general para los vendedores.
import * as S from './store.js';
import * as I from './inventario.js';
import { infoInventario } from './excel.js';
import * as K from './kits.js';

/** Artículos con existencias en bodega, listos para el catálogo. conCantidad: incluye unidades por talla. */
export function articulosInventario({ conCantidad = true, paraVendedores = false } = {}) {
  const out = [], info = infoInventario();
  // kits con existencias suficientes para al menos uno
  for (const k of K.kits()) {
    const d = K.disponibleKit(k, info);
    if (!(d > 0) || (paraVendedores && k.ocultoCatalogo)) continue;
    out.push({ productoId: 'kit:' + k.id, esKit: true, nombre: k.nombre, precio: Number(k.precio || 0), fotoId: K.fotoPropiaKit(k), fotos: K.fotoPropiaKit(k) ? [] : K.fotosKit(k), usado: false, categoria: 'Kits',
      contenido: K.contenidoKit(k), tallasOrden: [], total: conCantidad ? d : null, enConsignacion: null, oculto: !!k.ocultoCatalogo, vence: '' });
  }
  for (const x of Object.values(info)) {
    const p = x.producto;
    if (!(x.disponible > 0)) continue;
    if (paraVendedores && p.ocultoCatalogo) continue;
    const tallas = p.porTalla ? I.tallasDisponibles(x).filter(t => t.disponible > 0 && t.talla).map(t => [t.talla, conCantidad ? t.disponible : null]) : [];
    out.push({ productoId: p.id, nombre: p.nombre, precio: Number(p.precio || 0), fotoId: p.fotoId || null, usado: p.condicion === 'usado', categoria: (p.categoria || '').trim(),
      tallasOrden: tallas, total: conCantidad ? x.disponible : null, enConsignacion: conCantidad ? x.enConsignacion : null, oculto: !!p.ocultoCatalogo, vence: x.proximoVence || '' });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** Datos que se publican de cada producto (sin costo, propietario, comisión ni cantidades). */
const publico = a => ({ tipo: 'catalogo', productoId: a.productoId, nombre: a.nombre, precio: a.precio, fotoId: a.fotoId, usado: a.usado, categoria: a.categoria, tallas: a.tallasOrden.map(([t]) => t), ...(a.esKit ? { esKit: true, contenido: a.contenido, fotos: a.fotos || [] } : {}) });
const igual = (x, y) => JSON.stringify(x) === JSON.stringify(y);

let tPub = null;
/** Publica (o retira) el catálogo general para los vendedores. Solo desde la administradora o la socia con sincronización activa. */
export function publicarCatalogo() {
  if (!S.syncActiva() || !['admin', 'socio'].includes(S.rol())) return 0;
  const activo = S.ajustes().catalogoVendedores !== false;
  const nuevos = new Map(activo ? articulosInventario({ conCantidad: false, paraVendedores: true }).map(a => ['vvcat:' + a.productoId.replace(':', '-'), publico(a)]) : []);
  const actuales = S.listar('vista_vendedor').filter(v => v.tipo === 'catalogo');
  const borrar = actuales.filter(v => !nuevos.has(v.id)).map(v => v.id), guardar = [];
  for (const [id, d] of nuevos) {
    const v = S.obtener('vista_vendedor', id);
    const { id: _i, updatedAt, creado, deleted, _dirty, ...prev } = v || {};
    if (!v || v.deleted || !igual(prev, d)) guardar.push({ ...d, id, deleted: false });
  }
  S.guardarLote('vista_vendedor', guardar, borrar);
  return guardar.length + borrar.length;
}
/** Programa la publicación unos segundos después de los cambios (agrupa muchos cambios seguidos). */
export function programarPublicacion() { clearTimeout(tPub); tPub = setTimeout(() => { try { publicarCatalogo(); } catch (e) { console.error(e); } }, 4000); }
