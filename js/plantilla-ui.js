// Plantilla de Excel para cargar productos en bloque, y su importación con revisión previa.
import * as S from './store.js';
import * as I from './inventario.js';
import { COLUMNAS, mapearEncabezados, planificar, normal } from './importar.js';
import { leerXlsx } from './xlsx.js';
import { cargar, descargar } from './excel.js';
import { guardarFoto } from './fotos.js';
import { icon } from './ui.js';
import { esc, q, money, F, toast, modal, conBoton } from './comun.js';

const MORADO = 'FF4F44A0', LILA = 'FFEFECFB';

export async function descargarPlantilla() {
  await cargar();
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'Mis Préstamos'; wb.created = new Date();
  const ws = wb.addWorksheet('Productos', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = COLUMNAS.map(c => ({ header: c.t, key: c.k, width: c.ancho }));
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.alignment = { vertical: 'middle', wrapText: true }; h.height = 34;
  h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MORADO } }; });
  ws.addRow({ nombre: 'EJEMPLO - Crema hidratante 250 ml (borra o deja esta fila, no se carga)', referencia: 'CH-250', codigoBarras: '7701234567890', categoria: 'Cuidado personal', costo: 18000, precio: 32000, lote: 'L2401', vence: new Date(Date.UTC(2027, 5, 30)), cantidad: 12, talla: '', condicion: 'nuevo', propietario: '', modalidad: '', comisionPct: '', moneda: 'COP', trm: '', foto: 'crema.jpg' });
  ws.getRow(2).font = { italic: true, color: { argb: 'FF8A86A6' } };
  const N = 1000;
  for (let r = 2; r <= N; r++) {
    ws.getCell(r, 3).numFmt = '@';
    ws.getCell(r, 5).numFmt = '"$"#,##0'; ws.getCell(r, 6).numFmt = '"$"#,##0';
    ws.getCell(r, 8).numFmt = 'dd/mm/yyyy';
    ws.getCell(r, 9).dataValidation = { type: 'decimal', operator: 'greaterThanOrEqual', formulae: [0], allowBlank: true, showErrorMessage: true, errorTitle: 'Cantidad', error: 'Escribe un número igual o mayor que 0.' };
    ws.getCell(r, 8).dataValidation = { type: 'date', operator: 'greaterThan', formulae: [new Date(Date.UTC(2000, 0, 1))], allowBlank: true, showErrorMessage: true, errorTitle: 'Fecha', error: 'Escribe una fecha, por ejemplo 30/06/2027.' };
    if (r > 2) ws.getRow(r).height = 48;
  }
  ws.getRow(2).height = 48;
  ws.getCell('C1').note = 'Se guarda como texto para que Excel no lo convierta en 7,7E+12.';
  ws.getCell('J1').note = 'Puedes pegar la foto sobre esta celda, o escribir el nombre del archivo (ej. crema.jpg) y elegir las fotos al cargar.';

  const ins = wb.addWorksheet('Instrucciones');
  ins.getColumn(1).width = 110;
  const lineas = [
    ['Cómo llenar la plantilla', true],
    ['1. Una fila por cada producto y lote. Si un mismo producto llega con dos lotes o fechas de vencimiento distintas, usa dos filas con el mismo nombre (o el mismo código de barras).'],
    ['2. Obligatorios: Nombre del producto y Cantidad. Escribe 0 en Cantidad si solo quieres crear el producto, sin unidades.'],
    ['3. Fecha de vencimiento: DD/MM/AAAA (ej. 30/06/2027). Déjala vacía si el producto no vence.'],
    ['4. Costo y precio: solo el número, sin puntos de miles si te resulta más fácil (ej. 32000).'],
    ['5. Foto, dos formas:'],
    ['   a) Pega la imagen encima de la celda de la columna Foto de esa fila (Insertar > Imágenes, o copiar y pegar). Ajústala para que quede dentro de la celda.'],
    ['   b) O escribe el nombre del archivo de la foto (ej. crema.jpg). Al cargar la plantilla en la app, toca "Elegir fotos" y selecciónalas todas.'],
    ['   En Google Sheets usa la forma b), porque las imágenes no se exportan.'],
    ['6. La fila que empieza por "EJEMPLO" nunca se carga.'],
    ['7. Talla: si el producto viene por tallas, una fila por talla con el mismo nombre (ej. Blusa lino: S, M, L).'],
    ['8. Usados y propietarios: Condición = nuevo o usado. Propietario = nombre exacto de una persona ya registrada en Personas (vacío si es tuyo). Modalidad = comisión (sigue siendo del propietario) o compra (se lo compraste). Comisión % = tu porcentaje.'],
    ['9. Costo en dólares: escribe el costo en USD, Moneda del costo = USD y la TRM del día de ingreso. La app guarda el costo en pesos con esa TRM.'],
    [''],
    ['Qué revisa la app antes de cargar', true],
    ['• Reconoce si el producto ya existe por código de barras, luego por referencia y luego por nombre. Si existe, solo le agrega el lote nuevo.'],
    ['• Si el mismo lote (mismo código de lote y misma fecha de vencimiento) ya está en el inventario o repetido en el archivo, lo omite para no duplicar unidades.'],
    ['• No cambia el precio ni el costo de un producto que ya existe; te avisa si son distintos. Si el producto no tenía costo o precio, sí lo completa.'],
    ['• Para completar solo costos y precios de productos ya cargados: una fila por producto con su nombre (o código), el costo, el precio y Cantidad 0.'],
    ['• Muestra cada fila con su estado (nuevo producto, lote nuevo, omitido o con error) y solo carga cuando confirmas.'],
    ['• Las filas con error no se cargan: corrígelas en el archivo y vuelve a cargarlo; lo ya cargado se reconoce y no se duplica.'],
  ];
  lineas.forEach(([t, b]) => { const r = ins.addRow([t]); r.alignment = { wrapText: true, vertical: 'top' }; if (b) { r.font = { bold: true, size: 13, color: { argb: MORADO } }; r.height = 22; } });
  ins.getRow(1).getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LILA } };
  const buf = await wb.xlsx.writeBuffer();
  descargar({ bytes: new Uint8Array(buf), nombre: 'Plantilla_carga_inventario.xlsx' });
}

const ESTADOS = {
  nuevo_producto: ['ok', 'Producto nuevo'], nuevo_lote: ['done', 'Lote nuevo'], completa: ['warn', 'Completa costo o precio'], duplicado: ['gris', 'Omitido: ya existe'],
  error: ['bad', 'Con error'], ejemplo: ['gris', 'Ejemplo'],
};

/** Ventana de carga: elegir archivo y fotos, revisar y confirmar. */
export function dialogoCarga(despues) {
  let leido = null, fotos = new Map(), plan = null;
  const pintar = box => {
    if (!leido) { q('#cmRes', box).innerHTML = ''; q('#cmOk', box).hidden = true; return; }
    plan = planificar(leido.filas, S.listar('productos'), { fecha1904: leido.fecha1904, nombresFotos: new Set(fotos.keys()), personas: S.listar('personas'), comisionDefecto: S.ajustes().comisionDefecto ?? 30 });
    const r = plan.resumen, cargables = r.nuevosProductos + r.nuevosLotes + r.completados;
    const conFoto = plan.items.filter(i => ['nuevo_producto', 'nuevo_lote'].includes(i.estado) && fotoDe(i)).length;
    q('#cmRes', box).innerHTML = `<div class="mosaico" style="margin-top:6px">
        <div class="tile t-menta"><div class="et">Productos nuevos</div><div class="val">${r.nuevosProductos}</div></div>
        <div class="tile t-cielo"><div class="et">Lotes nuevos</div><div class="val">${r.nuevosLotes}</div></div>
        <div class="tile t-lav"><div class="et">Omitidos (ya existen)</div><div class="val">${r.duplicados}</div>${r.completados ? `<small>${r.completados} completan costo o precio</small>` : ''}</div>
        <div class="tile t-rosa"><div class="et">Con error</div><div class="val">${r.errores}</div></div></div>
      <p class="muted">${r.unidades} unidades por cargar · ${conFoto} con foto · hoja "${esc(leido.hoja)}"</p>
      ${r.errores ? '<div class="alerta">Las filas con error no se cargarán. Puedes cargar las demás ahora y luego corregir el archivo y cargarlo otra vez: lo ya cargado no se duplica.</div>' : ''}
      <div class="tabla"><table><thead><tr><th>Fila</th><th>Producto</th><th>Estado</th><th class="num">Cant.</th><th>Detalle</th></tr></thead><tbody>
      ${plan.items.map(i => { const [c, t] = ESTADOS[i.estado]; const d = i.datos || {}; return `<tr><td>${i.fila}</td><td>${esc(i.nombre)}${d.lote ? `<br><small class="muted">lote ${esc(d.lote)}</small>` : ''}${d.vence ? `<br><small class="muted">vence ${F(d.vence)}</small>` : ''}</td>
        <td><span class="chip ${c}">${t}</span>${fotoDe(i) ? ' 📷' : ''}</td><td class="num">${d.cantidad ?? ''}</td><td><small>${i.mensajes.map(esc).join('<br>')}${i.estado === 'nuevo_producto' && d.precio !== null && S.rol() !== 'inventario' ? `${i.mensajes.length ? '<br>' : ''}Precio ${money(d.precio)}` : ''}</small></td></tr>`; }).join('')}
      </tbody></table></div>`;
    const b = q('#cmOk', box); b.hidden = !cargables; b.innerHTML = `${icon('check')}Cargar ${cargables} fila(s)`;
  };
  const fotoDe = i => {
    if (i.imagen) return i.imagen;
    const n = i.datos?.foto; if (!n) return null;
    return fotos.get(normal(n)) || fotos.get(normal(n.replace(/\.[a-z0-9]+$/i, ''))) || null;
  };

  modal(`<h2>Cargar productos en bloque</h2>
    <p class="muted" style="margin-top:-6px">1) Descarga la plantilla, 2) llénala en Excel, 3) cárgala aquí. Antes de guardar verás qué se va a crear y qué se omite.</p>
    <div class="acciones" style="margin-top:0"><button class="btn" id="cmPlant">${icon('respaldo')}Descargar plantilla</button></div>
    <div class="acciones"><label class="btn pri">${icon('mas')}Elegir archivo Excel<input type="file" id="cmArch" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
      <label class="btn">${icon('mas')}Elegir fotos<input type="file" id="cmFotos" accept="image/*" multiple hidden></label></div>
    <p class="hint" id="cmEst">Las fotos se eligen solo si en la columna Foto escribiste el nombre del archivo.</p>
    <div id="cmRes"></div>
    <div class="acciones"><button class="btn pri" id="cmOk" hidden></button><button class="btn ghost" data-cerrar>Cerrar</button></div>`, (box, cerrar) => {
    q('#cmPlant', box).onclick = ev => conBoton(ev.currentTarget, async () => { await descargarPlantilla(); toast('Plantilla descargada'); });
    q('#cmArch', box).onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        const x = await leerXlsx(f);
        const iHead = x.filas.slice(0, 10).findIndex(fila => { const m = mapearEncabezados(fila); return m.nombre !== undefined && m.cantidad !== undefined; });
        if (iHead < 0) throw new Error('No encontré los títulos "Nombre del producto" y "Cantidad". Usa la plantilla descargada desde aquí.');
        const m = mapearEncabezados(x.filas[iHead]);
        const filas = [];
        for (let r = iHead + 1; r < x.filas.length; r++) {
          const fila = x.filas[r], valores = {};
          for (const [k, i] of Object.entries(m)) valores[k] = fila[i] ?? null;
          const imgs = x.imagenes.get(r) || [];
          const img = imgs.find(g => g.col === m.foto) || imgs[0];
          filas.push({ fila: r + 1, valores, imagen: img?.blob || null });
        }
        leido = { filas, fecha1904: x.fecha1904, hoja: x.hoja };
        q('#cmEst', box).textContent = `Archivo: ${f.name}`;
        pintar(box);
      } catch (err) { leido = null; pintar(box); toast(err.message, true); }
    };
    q('#cmFotos', box).onchange = e => {
      for (const f of e.target.files) { fotos.set(normal(f.name), f); fotos.set(normal(f.name.replace(/\.[a-z0-9]+$/i, '')), f); }
      e.target.value = '';
      toast(`${new Set(fotos.values()).size} foto(s) elegidas`); pintar(box);
    };
    q('#cmOk', box).onclick = ev => conBoton(ev.currentTarget, async () => {
      // se recalcula contra el inventario actual por si cambió
      pintar(box);
      const hoy = new Date().toISOString().slice(0, 10), creados = new Map();
      let np = 0, nl = 0, fallasFoto = 0;
      const subirFoto = async i => { const b = fotoDe(i); if (!b) return null; try { return await guardarFoto(b); } catch { fallasFoto++; return null; } };
      const vacioV = v => v === '' || v == null || !(Number(v) > 0);
      let nc = 0;
      for (const i of plan.items) {
        if (!['nuevo_producto', 'nuevo_lote', 'completa'].includes(i.estado)) continue;
        const d = i.datos;
        if (i.estado === 'completa') {
          const p = S.obtener('productos', i.productoId); if (!p) continue;
          const extra = {};
          if (vacioV(p.costo) && d.costo > 0) extra.costo = d.costo;
          if (S.rol() !== 'inventario' && vacioV(p.precio) && d.precio > 0) extra.precio = d.precio;
          if (Object.keys(extra).length) { S.guardar('productos', { ...p, ...extra }); nc++; }
          continue;
        }
        const lote = d.cantidad > 0 ? { id: I.uidLote(), lote: d.lote, talla: d.talla || '', vence: d.vence || '', cantidad: d.cantidad, ingreso: hoy, origen: 'plantilla' } : null;
        const clasif = { condicion: d.condicion, propietarioId: d.propietarioId || '', modalidad: d.modalidad, comisionPct: d.comisionPct || 0, costoMoneda: d.moneda === 'USD' && d.costoUSD != null ? 'USD' : 'COP', costoUSD: d.costoUSD ?? '', trm: d.moneda === 'USD' ? d.trm ?? '' : '', porTalla: !!d.talla };
        const id = i.productoId || creados.get(i.claveProducto);
        if (!id) {
          const fotoId = await subirFoto(i);
          const g = S.guardar('productos', { ...clasif, nombre: d.nombre, referencia: d.referencia, codigoBarras: d.codigoBarras, categoria: d.categoria, costo: d.costo ?? '', precio: S.rol() === 'inventario' ? '' : d.precio ?? 0, lotes: lote ? [lote] : [], fotoId });
          creados.set(i.claveProducto, g.id); np++; if (lote) nl++;
        } else {
          const p = S.obtener('productos', id); if (!p) continue;
          const extra = {};
          if (!p.fotoId) { const fotoId = await subirFoto(i); if (fotoId) extra.fotoId = fotoId; }
          for (const k of ['referencia', 'codigoBarras', 'categoria']) if (!p[k] && d[k]) extra[k] = d[k];
          if (vacioV(p.costo) && d.costo > 0) extra.costo = d.costo;
          if (S.rol() !== 'inventario' && vacioV(p.precio) && d.precio > 0) extra.precio = d.precio;
          if (d.talla && !p.porTalla) extra.porTalla = true;
          S.guardar('productos', { ...p, ...extra, lotes: lote ? [...(p.lotes || []), lote] : p.lotes });
          if (lote) nl++;
        }
      }
      cerrar();
      toast(`Cargados: ${np} producto(s) nuevo(s) y ${nl} lote(s)${nc ? ` · ${nc} completado(s) con costo o precio` : ''}${fallasFoto ? ` · ${fallasFoto} foto(s) no se pudieron leer` : ''}`, !!fallasFoto);
      despues?.();
    });
  }, { ancho: true });
}
