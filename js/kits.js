// Kits: varios artículos del inventario que se venden juntos por un precio propio.
// Al entregarlos (consignación o venta directa) se descuentan del inventario artículo por artículo.
import * as S from './store.js';
import * as I from './inventario.js';

export const kits = () => S.listar('kits').sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
export const kitDe = id => S.obtener('kits', String(id).replace(/^kit:/, ''));
export const esClaveKit = k => String(k || '').startsWith('kit:');
/** Foto propia del kit (la que se le subió), o null: sin foto propia se muestran las de sus artículos. */
export const fotoPropiaKit = k => (k.fotoPropia ? k.fotoId || null : null);
/** Fotos de los artículos del kit (hasta 4), para mostrarlas en pequeño en el mismo cuadro. */
export const fotosKit = k => [...new Set((k.componentes || []).map(c => S.obtener('productos', c.productoId)?.fotoId).filter(Boolean))].slice(0, 4);
/** Una foto para miniaturas: la propia o la del primer artículo que tenga. */
export const miniKit = k => fotoPropiaKit(k) || fotosKit(k)[0] || null;

/** Unidades disponibles de un componente (con su talla, si la tiene). */
function dispComp(info, c) {
  const x = info[c.productoId];
  if (!x) return 0;
  return c.talla ? (I.tallasDisponibles(x).find(t => t.talla === c.talla)?.disponible || 0) : x.disponible;
}

/** Cuántos kits completos se pueden armar con lo que hay en bodega. */
export function disponibleKit(kit, info) {
  const comps = (kit.componentes || []).filter(c => Number(c.cantidad) > 0);
  if (!comps.length) return 0;
  return Math.max(0, Math.min(...comps.map(c => Math.floor(dispComp(info, c) / Number(c.cantidad)))));
}

/** Suma de los precios y de los costos individuales de los componentes (por kit). */
export function sumasKit(kit, productos = null) {
  const prod = id => (productos ? productos[id] : S.obtener('productos', id)) || {};
  let precio = 0, costo = 0, sinCosto = false;
  for (const c of kit.componentes || []) {
    const p = prod(c.productoId), n = Number(c.cantidad || 0);
    precio += Number(p.precio || 0) * n;
    const cu = I.esComision(p) ? Number(p.precio || 0) * (1 - Number(p.comisionPct || 0) / 100) : Number(p.costo);
    if (p.costo === '' || p.costo == null || !(cu >= 0)) sinCosto = true; else costo += cu * n;
  }
  return { precio, costo, sinCosto };
}

/** Texto corto con el contenido del kit: "Perfume × 1, Crema × 2". */
export function contenidoKit(kit) {
  return (kit.componentes || []).map(c => {
    const p = S.obtener('productos', c.productoId);
    return `${p?.nombre || 'Producto'}${c.talla ? ` (talla ${c.talla})` : ''} × ${c.cantidad}`;
  });
}

/**
 * Filas de consignación/venta para n kits: cada componente por FEFO, con el precio del kit
 * repartido entre los componentes según su precio individual (la suma da exactamente el precio del kit).
 */
export function filasKit(kit, n, info, filas, errores) {
  const comps = (kit.componentes || []).filter(c => Number(c.cantidad) > 0);
  if (!comps.length) { errores.push(`El kit ${kit.nombre} no tiene artículos`); return; }
  if (disponibleKit(kit, info) < n) { errores.push(`${kit.nombre}: solo alcanza para ${disponibleKit(kit, info)} kit(s)`); return; }
  // precio unitario de cada componente dentro del kit
  const base = comps.map(c => Number(info[c.productoId]?.producto.precio || 0));
  const totalBase = base.reduce((s, b, i) => s + b * Number(comps[i].cantidad), 0);
  const precioKit = Number(kit.precio || 0);
  const unit = comps.map((c, i) => totalBase > 0 ? Math.floor((base[i] * precioKit) / totalBase) : Math.floor(precioKit / comps.reduce((s, x) => s + Number(x.cantidad), 0)));
  let resto = precioKit - unit.reduce((s, u, i) => s + u * Number(comps[i].cantidad), 0);
  // el sobrante (por redondeo) va al componente de cantidad 1, o se reparte en el primero
  const j = comps.findIndex(c => Number(c.cantidad) === 1);
  if (resto) { const k = j >= 0 ? j : 0; unit[k] += resto / Number(comps[k].cantidad); resto = 0; }
  comps.forEach((c, i) => {
    const propias = [];
    I.agregarFilasFEFO(info[c.productoId], Number(c.cantidad) * n, c.talla || null, propias, errores);
    for (const f of propias) filas.push({ ...f, valorUnitario: unit[i], kitId: kit.id, kitNombre: kit.nombre, kitCant: Number(c.cantidad), kitFotoId: fotoPropiaKit(kit), descripcion: `Kit ${kit.nombre}: ${f.descripcion}` });
  });
}
