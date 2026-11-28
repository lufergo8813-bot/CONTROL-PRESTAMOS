// Lector mínimo de archivos .xlsx en el navegador (sin librerías): celdas de la primera hoja e imágenes por fila.
// Usa DecompressionStream (Safari 16.4+, Chrome 80+) y DOMParser.

async function inflar(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}

/** Lee el índice del zip y devuelve { nombres, leer(nombre) → Uint8Array | null }. */
function abrirZip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('El archivo no es un Excel válido (.xlsx). Si es .xls o .csv, ábrelo en Excel y guárdalo como "Libro de Excel (.xlsx)".');
  const total = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entradas = new Map(), dec = new TextDecoder();
  for (let k = 0; k < total; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true), comp = dv.getUint32(p + 20, true);
    const ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const nombre = dec.decode(u8.subarray(p + 46, p + 46 + ln));
    entradas.set(nombre, { metodo, comp, off });
    p += 46 + ln + le + lc;
  }
  return {
    nombres: [...entradas.keys()],
    async leer(nombre) {
      const e = entradas.get(nombre); if (!e) return null;
      const ini = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true);
      const datos = u8.subarray(ini, ini + e.comp);
      if (e.metodo === 0) return datos.slice();
      if (e.metodo === 8) return inflar(datos);
      throw new Error('Formato de compresión no soportado en ' + nombre);
    },
  };
}

const xml = async (zip, n) => { const b = await zip.leer(n); return b ? new DOMParser().parseFromString(new TextDecoder().decode(b), 'application/xml') : null; };
const hijos = (el, local) => [...el.getElementsByTagNameNS('*', local)];
const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const attrR = (el, a) => el.getAttributeNS(RNS, a) || el.getAttribute('r:' + a);

function resolver(base, destino) {
  if (destino.startsWith('/')) return destino.slice(1);
  const partes = base.split('/'); partes.pop();
  for (const s of destino.split('/')) { if (s === '..') partes.pop(); else if (s !== '.') partes.push(s); }
  return partes.join('/');
}
async function rels(zip, parte) {
  const i = parte.lastIndexOf('/');
  const doc = await xml(zip, parte.slice(0, i) + '/_rels/' + parte.slice(i + 1) + '.rels');
  const m = {};
  if (doc) for (const r of hijos(doc, 'Relationship')) m[r.getAttribute('Id')] = { destino: resolver(parte, r.getAttribute('Target')), tipo: r.getAttribute('Type') || '' };
  return m;
}
const colNum = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };

/**
 * Devuelve { filas: [[valores]] (índice 0 = fila 1), imagenes: Map(filaIndex0 → [{ col, blob, nombre }]), fecha1904, hoja }
 * Los números llegan como Number, el texto como String.
 */
export async function leerXlsx(archivo, { hojaPreferida = 'Productos' } = {}) {
  const zip = abrirZip(await archivo.arrayBuffer());
  const wb = await xml(zip, 'xl/workbook.xml');
  if (!wb) throw new Error('El archivo no parece un libro de Excel.');
  const fecha1904 = hijos(wb, 'workbookPr')[0]?.getAttribute('date1904') === '1';
  const wbRels = await rels(zip, 'xl/workbook.xml');
  const hojas = hijos(wb, 'sheet').map(s => ({ nombre: s.getAttribute('name'), parte: wbRels[attrR(s, 'id')]?.destino }));
  const hoja = hojas.find(h => h.nombre.toLowerCase() === hojaPreferida.toLowerCase()) || hojas[0];
  if (!hoja?.parte) throw new Error('No se encontró ninguna hoja en el archivo.');

  const sst = await xml(zip, 'xl/sharedStrings.xml');
  const textos = sst ? hijos(sst, 'si').map(si => hijos(si, 't').map(t => t.textContent).join('')) : [];
  const ws = await xml(zip, hoja.parte);
  const filas = [], valorMeta = new Map();
  for (const f of hijos(ws, 'row')) {
    const r = Number(f.getAttribute('r')) - 1, fila = filas[r] = [];
    for (const c of hijos(f, 'c')) {
      const i = colNum(c.getAttribute('r') || ''), t = c.getAttribute('t'), v = hijos(c, 'v')[0]?.textContent;
      if (c.getAttribute('vm')) valorMeta.set(`${r}:${i}`, Number(c.getAttribute('vm')));
      let val = null;
      if (t === 's') val = textos[Number(v)] ?? '';
      else if (t === 'inlineStr') val = hijos(c, 't').map(x => x.textContent).join('');
      else if (t === 'str') val = v ?? '';
      else if (t === 'b') val = v === '1';
      else if (t === 'e') val = null;
      else if (v !== undefined) { const n = Number(v); val = Number.isFinite(n) ? (Math.abs(n) >= 1e15 ? v : n) : v; }
      fila[i] = val;
    }
  }
  for (let i = 0; i < filas.length; i++) filas[i] = filas[i] || [];

  // ---- imágenes flotantes (dibujos anclados a una celda) ----
  const imagenes = new Map();
  const poner = (fila, col, blob, nombre) => { if (!imagenes.has(fila)) imagenes.set(fila, []); imagenes.get(fila).push({ col, blob, nombre }); };
  const blobDe = async parte => { const b = await zip.leer(parte); const ext = parte.split('.').pop().toLowerCase(); return b && MIME[ext] ? new Blob([b], { type: MIME[ext] }) : null; };
  const wsRels = await rels(zip, hoja.parte);
  for (const d of hijos(ws, 'drawing')) {
    const parte = wsRels[attrR(d, 'id')]?.destino; if (!parte) continue;
    const dib = await xml(zip, parte); if (!dib) continue;
    const dRels = await rels(zip, parte);
    for (const anc of [...hijos(dib, 'twoCellAnchor'), ...hijos(dib, 'oneCellAnchor'), ...hijos(dib, 'absoluteAnchor')]) {
      const from = hijos(anc, 'from')[0], blip = hijos(anc, 'blip')[0]; if (!from || !blip) continue;
      const fila = Number(hijos(from, 'row')[0]?.textContent), col = Number(hijos(from, 'col')[0]?.textContent);
      const destino = dRels[attrR(blip, 'embed')]?.destino; if (!destino) continue;
      const blob = await blobDe(destino);
      if (blob) poner(fila, col, blob, destino.split('/').pop());
    }
  }
  // ---- imágenes dentro de la celda (Excel 365: "Colocar en la celda") ----
  if (valorMeta.size) {
    try {
      const rv = await xml(zip, 'xl/richData/rdrichvalue.xml');
      const rvr = await xml(zip, 'xl/richData/richValueRel.xml');
      if (rv && rvr) {
        const relsRv = await rels(zip, 'xl/richData/richValueRel.xml');
        const relIds = hijos(rvr, 'rel').map(r => attrR(r, 'id'));
        const valores = hijos(rv, 'rv').map(x => Number(hijos(x, 'v')[0]?.textContent));
        // metadata.xml: valueMetadata (vm, base 1) → rc v → futureMetadata XLRICHVALUE bk → rvb i
        let vmARv = vm => vm - 1;
        const meta = await xml(zip, 'xl/metadata.xml');
        if (meta) {
          const fm = hijos(meta, 'futureMetadata').find(x => x.getAttribute('name') === 'XLRICHVALUE');
          const rvb = fm ? hijos(fm, 'bk').map(bk => Number(hijos(bk, 'rvb')[0]?.getAttribute('i'))) : null;
          const vmBk = hijos(hijos(meta, 'valueMetadata')[0] || meta, 'bk').map(bk => Number(hijos(bk, 'rc')[0]?.getAttribute('v')));
          if (rvb && vmBk.length) vmARv = vm => rvb[vmBk[vm - 1]];
        }
        for (const [k, vm] of valorMeta) {
          const [fila, col] = k.split(':').map(Number);
          const rel = relIds[valores[vmARv(vm)]]; const destino = rel && relsRv[rel]?.destino;
          const blob = destino && await blobDe(destino);
          if (blob) poner(fila, col, blob, destino.split('/').pop());
        }
      }
    } catch { /* si falla, se puede usar el nombre del archivo */ }
  }
  return { filas, imagenes, fecha1904, hoja: hoja.nombre };
}
