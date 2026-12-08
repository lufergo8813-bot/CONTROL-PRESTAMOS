// Carga masiva de productos desde la plantilla: validación y detección de duplicados (funciones puras, sin pantalla).

export const COLUMNAS = [
  { k: 'nombre', t: 'Nombre del producto *', ancho: 34 },
  { k: 'referencia', t: 'Referencia', ancho: 16 },
  { k: 'codigoBarras', t: 'Código de barras', ancho: 18 },
  { k: 'categoria', t: 'Categoría', ancho: 16 },
  { k: 'costo', t: 'Costo unitario', ancho: 14 },
  { k: 'precio', t: 'Precio de venta', ancho: 14 },
  { k: 'lote', t: 'Lote', ancho: 12 },
  { k: 'vence', t: 'Fecha de vencimiento', ancho: 16 },
  { k: 'cantidad', t: 'Cantidad *', ancho: 11 },
  { k: 'talla', t: 'Talla', ancho: 9 },
  { k: 'condicion', t: 'Condición (nuevo o usado)', ancho: 14 },
  { k: 'propietario', t: 'Propietario (nombre en Personas)', ancho: 22 },
  { k: 'modalidad', t: 'Modalidad (comisión o compra)', ancho: 16 },
  { k: 'comisionPct', t: 'Comisión %', ancho: 11 },
  { k: 'moneda', t: 'Moneda del costo (COP o USD)', ancho: 14 },
  { k: 'trm', t: 'TRM', ancho: 10 },
  { k: 'foto', t: 'Foto (pegar imagen o nombre del archivo)', ancho: 26 },
];

const sinTildes = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const normal = s => sinTildes(s).toLowerCase().replace(/\s+/g, ' ').trim();

/** Ubica cada columna por su título (tolerante a tildes, mayúsculas y asteriscos). */
export function mapearEncabezados(fila) {
  const pistas = { nombre: ['nombre', 'producto'], referencia: ['referencia', 'ref'], codigoBarras: ['codigo de barras', 'codigo', 'barras', 'ean'], categoria: ['categoria'],
    costo: ['costo'], precio: ['precio'], lote: ['lote'], vence: ['vencimiento', 'vence'], cantidad: ['cantidad', 'unidades'], foto: ['foto', 'imagen'],
    talla: ['talla'], condicion: ['condicion', 'estado'], propietario: ['propietario', 'dueno'], modalidad: ['modalidad'], comisionPct: ['comision'], moneda: ['moneda'], trm: ['trm', 'tasa de cambio'] };
  const map = {};
  fila.forEach((v, i) => {
    const t = normal(v).replace(/\*/g, '').trim(); if (!t) return;
    for (const [k, ps] of Object.entries(pistas)) if (map[k] === undefined && ps.some(p => t === p || t.startsWith(p + ' ') || t.includes(p))) { map[k] = i; break; }
  });
  return map;
}

/** Número desde Excel o texto colombiano ("$ 12.500", "12.500,50", "12500.5"). */
export function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  let s = String(v).replace(/[$\s]/g, '').replace(/cop/i, '');
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Fecha desde número de serie de Excel, Date, "AAAA-MM-DD" o "DD/MM/AAAA". Devuelve 'AAAA-MM-DD', '' o null si es inválida. */
export function fecha(v, fecha1904 = false) {
  if (v === null || v === undefined || v === '') return '';
  const iso = d => (isNaN(d) ? null : d.toISOString().slice(0, 10));
  if (v instanceof Date) return iso(v);
  if (typeof v === 'number') return v > 0 && v < 200000 ? iso(new Date(Date.UTC(1899, 11, 30) + (v + (fecha1904 ? 1462 : 0)) * 86400000)) : null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) return valida(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  if (/^\d+(\.\d+)?$/.test(s)) return fecha(Number(s), fecha1904);
  return null;
}
function valida(a, mes, d) {
  const f = new Date(Date.UTC(a, mes - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : null;
}

/** Código de barras como texto exacto. */
export function codigo(v) {
  if (v === null || v === undefined || v === '') return { valor: '' };
  if (typeof v === 'number') v = Number.isSafeInteger(v) ? String(v) : String(v);
  const s = String(v).trim();
  if (/e\+?\d+$/i.test(s)) return { valor: s, error: 'El código de barras quedó en notación científica (ej. 7,7E+12). Formatea la columna como Texto y vuelve a escribirlo.' };
  return { valor: s.replace(/\.0+$/, '') };
}

const esEjemplo = n => /^ejemplo\b/i.test(String(n || '').trim());

/**
 * Compara las filas de la plantilla con el inventario actual.
 * filas: [{ fila, valores: {...por clave}, imagen? }] · productos: lista actual · fotosArchivos: Set de nombres normalizados elegidos
 * Devuelve { items: [{ fila, estado, mensajes[], producto, lote, claveProducto, ... }], resumen }
 * estado: 'nuevo_producto' | 'nuevo_lote' | 'completa' (solo completa costo/precio vacíos) | 'duplicado' | 'error' | 'ejemplo'
 */
export function planificar(filas, productos, { fecha1904 = false, nombresFotos = new Set(), personas = [], comisionDefecto = 30 } = {}) {
  const vivos = productos.filter(p => !p.deleted);
  const porCodigo = new Map(), porRef = new Map(), porNombre = new Map();
  for (const p of vivos) {
    if (p.codigoBarras) porCodigo.set(String(p.codigoBarras).trim(), p);
    if (p.referencia) porRef.set(normal(p.referencia), p);
    porNombre.set(normal(p.nombre), p);
  }
  const nuevos = new Map(); // clave -> { datos, lotes: Set }
  const lotesVistos = new Map(); // claveProducto -> Set(lote|vence)
  const items = [];
  for (const { fila, valores: v, imagen } of filas) {
    const it = { fila, mensajes: [], imagen: imagen || null };
    const nombre = String(v.nombre ?? '').trim();
    const todasVacias = Object.values(v).every(x => x === null || x === undefined || String(x).trim() === '') && !imagen;
    if (todasVacias) continue;
    if (esEjemplo(nombre)) { items.push({ ...it, estado: 'ejemplo', nombre, mensajes: ['Fila de ejemplo: no se carga.'] }); continue; }
    const cb = codigo(v.codigoBarras);
    const d = {
      nombre, referencia: String(v.referencia ?? '').trim(), codigoBarras: cb.valor, categoria: String(v.categoria ?? '').trim(),
      costo: numero(v.costo), precio: numero(v.precio), lote: String(v.lote ?? '').trim(), vence: fecha(v.vence, fecha1904), cantidad: numero(v.cantidad),
      foto: String(v.foto ?? '').trim(), talla: String(v.talla ?? '').trim(),
    };
    // clasificación
    const cond = normal(v.condicion), mod = normal(v.modalidad), mon = normal(v.moneda), propTxt = String(v.propietario ?? '').trim();
    d.condicion = !cond ? 'nuevo' : cond.startsWith('usad') ? 'usado' : cond.startsWith('nuev') ? 'nuevo' : null;
    d.propietarioId = '';
    if (propTxt) { const per = personas.find(x => normal(x.nombre) === normal(propTxt)); d.propietarioId = per ? per.id : null; }
    d.modalidad = !d.propietarioId ? 'propio' : !mod || mod.startsWith('comis') ? 'comision' : mod.startsWith('compra') ? 'compra' : null;
    d.comisionPct = d.modalidad === 'comision' ? (numero(v.comisionPct) ?? comisionDefecto) : 0;
    d.moneda = !mon || mon === 'cop' || mon.startsWith('peso') ? 'COP' : mon === 'usd' || mon.startsWith('dolar') || mon === 'us$' ? 'USD' : null;
    d.trm = numero(v.trm);
    if (d.moneda === 'USD' && d.costo !== null && d.modalidad !== 'comision') { d.costoUSD = d.costo; d.costo = d.trm > 0 ? Math.round(d.costo * d.trm) : NaN; }
    if (d.modalidad === 'comision') d.costo = null;
    const err = [];
    if (!d.nombre) err.push('Falta el nombre del producto.');
    if (cb.error) err.push(cb.error);
    if (d.cantidad === null) err.push('Falta la cantidad (escribe 0 si solo quieres crear el producto).');
    else if (Number.isNaN(d.cantidad) || d.cantidad < 0) err.push(`Cantidad no válida: "${v.cantidad}".`);
    if (Number.isNaN(d.costo) || d.costo < 0) err.push(`Costo no válido: "${v.costo}".`);
    if (Number.isNaN(d.precio) || d.precio < 0) err.push(`Precio no válido: "${v.precio}".`);
    if (d.vence === null) err.push(`Fecha de vencimiento no válida: "${v.vence}". Usa DD/MM/AAAA.`);
    if (d.condicion === null) err.push(`Condición no válida: "${v.condicion}". Escribe nuevo o usado.`);
    if (d.propietarioId === null) err.push(`El propietario "${propTxt}" no está en Personas. Créalo primero con ese mismo nombre.`);
    if (d.modalidad === null) err.push(`Modalidad no válida: "${v.modalidad}". Escribe comisión o compra.`);
    if (d.moneda === null) err.push(`Moneda no válida: "${v.moneda}". Escribe COP o USD.`);
    if (d.moneda === 'USD' && d.costoUSD != null && !(d.trm > 0)) err.push('El costo está en dólares: escribe la TRM del día de ingreso.');
    if (d.modalidad === 'comision' && !(d.comisionPct >= 0 && d.comisionPct <= 100)) err.push('La comisión debe estar entre 0 y 100.');
    if (err.length) { items.push({ ...it, estado: 'error', nombre: d.nombre || '(sin nombre)', datos: d, mensajes: err }); continue; }

    // ¿qué producto es? código de barras → referencia → nombre
    let existente = null, por = '';
    if (d.codigoBarras && porCodigo.has(d.codigoBarras)) { existente = porCodigo.get(d.codigoBarras); por = 'código de barras'; }
    else if (d.referencia && porRef.has(normal(d.referencia))) { existente = porRef.get(normal(d.referencia)); por = 'referencia'; }
    else if (porNombre.has(normal(d.nombre))) { existente = porNombre.get(normal(d.nombre)); por = 'nombre'; }
    if (existente && d.codigoBarras && existente.codigoBarras && String(existente.codigoBarras) !== d.codigoBarras) {
      items.push({ ...it, estado: 'error', nombre: d.nombre, datos: d, mensajes: [`Coincide por ${por} con "${existente.nombre}", pero su código de barras es ${existente.codigoBarras}. Revisa cuál es el correcto.`] }); continue;
    }
    let clave = existente ? 'P:' + existente.id : (d.codigoBarras ? 'C:' + d.codigoBarras : d.referencia ? 'R:' + normal(d.referencia) : 'N:' + normal(d.nombre));
    // dentro del archivo: unir filas del mismo producto nuevo aunque una tenga código y otra no
    if (!existente) for (const [k, n] of nuevos) if ((d.codigoBarras && n.datos.codigoBarras === d.codigoBarras) || (d.referencia && normal(n.datos.referencia) === normal(d.referencia)) || normal(n.datos.nombre) === normal(d.nombre)) { clave = k; break; }

    const claveLote = normal(d.lote) + '|' + (d.vence || '') + '|' + normal(d.talla);
    const vistos = lotesVistos.get(clave) || new Set((existente?.lotes || []).filter(l => !l.deleted).map(l => normal(l.lote) + '|' + (l.vence || '') + '|' + normal(l.talla)));
    lotesVistos.set(clave, vistos);
    const base = { ...it, nombre: d.nombre, datos: d, claveProducto: clave, productoId: existente?.id || null };
    if (existente) {
      const vacioV = v => v === '' || v == null || !(Number(v) > 0);
      if (d.precio !== null && d.precio > 0 && vacioV(existente.precio)) base.mensajes.push('El producto no tenía precio: se completa con el de la plantilla.');
      else if (d.precio !== null && Number(existente.precio || 0) !== d.precio) base.mensajes.push(`Ya existe con precio ${existente.precio || 0}: se conserva el precio actual.`);
      if (d.costo !== null && d.costo > 0 && vacioV(existente.costo)) base.mensajes.push('El producto no tenía costo: se completa con el de la plantilla.');
      else if (d.costo !== null && !vacioV(existente.costo) && Number(existente.costo) !== d.costo) base.mensajes.push(`Ya existe con costo ${existente.costo}: se conserva el costo actual.`);
      if (normal(existente.nombre) !== normal(d.nombre)) base.mensajes.push(`Se reconoció como "${existente.nombre}" por ${por}.`);
    } else if (nuevos.has(clave)) {
      const n = nuevos.get(clave).datos;
      if (d.precio !== null && n.precio !== null && n.precio !== d.precio) base.mensajes.push(`Este producto aparece en la fila ${nuevos.get(clave).fila} con otro precio: se usa el de esa fila.`);
    }
    const completa = existente && !nuevos.has(clave) && base.mensajes.some(m => m.includes('se completa'));
    if (d.cantidad === 0) {
      if (completa) { items.push({ ...base, estado: 'completa' }); continue; }
      if (existente || nuevos.has(clave)) { items.push({ ...base, estado: 'duplicado', mensajes: ['El producto ya existe y la cantidad es 0: no hay nada que cargar.', ...base.mensajes] }); continue; }
    } else if (vistos.has(claveLote)) {
      if (completa) { items.push({ ...base, estado: 'completa', mensajes: ['El lote ya estaba cargado: no se duplica.', ...base.mensajes] }); continue; }
      items.push({ ...base, estado: 'duplicado', mensajes: [`${existente && !nuevos.has(clave) ? 'Este lote ya está en el inventario' : 'Este lote está repetido en el archivo'} (lote "${d.lote || 'sin código'}", vence ${d.vence || 'sin fecha'}): se omite. Si es una entrada nueva, ponle otro código de lote.`, ...base.mensajes] });
      continue;
    } else vistos.add(claveLote);

    if (d.foto && !imagen && !nombresFotos.has(normal(d.foto)) && !nombresFotos.has(normal(d.foto.replace(/\.[a-z0-9]+$/i, '')))) base.mensajes.push(`Foto "${d.foto}" pendiente: elígela con el botón "Elegir fotos".`);
    if (existente) items.push({ ...base, estado: 'nuevo_lote' });
    else if (nuevos.has(clave)) items.push({ ...base, estado: 'nuevo_lote' });
    else { nuevos.set(clave, { datos: d, fila }); items.push({ ...base, estado: 'nuevo_producto' }); }
  }
  const cuenta = e => items.filter(i => i.estado === e).length;
  return { items, resumen: { nuevosProductos: cuenta('nuevo_producto'), nuevosLotes: cuenta('nuevo_lote'), duplicados: cuenta('duplicado'), errores: cuenta('error'), ejemplos: cuenta('ejemplo'), completados: cuenta('completa'),
    unidades: items.filter(i => ['nuevo_producto', 'nuevo_lote'].includes(i.estado)).reduce((s, i) => s + i.datos.cantidad, 0) } };
}
