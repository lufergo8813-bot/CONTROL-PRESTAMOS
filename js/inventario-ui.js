// Pantallas del inventario de mercancía.
import * as S from './store.js';
import * as Cont from './continuidad.js';
import { enlazarFila, botonTodas, dialogoCategorias } from './categorias-ui.js';
import * as I from './inventario.js';
export { agregarFilasFEFO } from './inventario.js';
const { agregarFilasFEFO } = I;
import { icon, ilus } from './ui.js';
import { guardarFoto, borrarFoto, obtenerFoto, pintarMinis } from './fotos.js';
import { escanear } from './escaner.js';
import { dialogoCarga } from './plantilla-ui.js';
import { excelInventario, descargar, infoInventario, MIME_XLSX } from './excel.js';
import { enviarCorreo, plantilla } from './email.js';
import { $app, esc, q, qa, aj, money, F, Fc, num, toast, modal, confirmar, conBoton, vacio, render, persona, opciones } from './comun.js';
import { editarPersona } from './editores.js';
import { trmDe } from './trm.js';
import * as K from './kits.js';
import { dialogoPrecios, pctPara, precioConGanancia, precioEsAutomatico } from './precios-ui.js';

export const diasAlerta = () => Number(aj().diasAlertaVencimiento || 30);
const miniHTML = (fotoId, clase = 'mini-foto') => `<span class="${clase}">${fotoId ? `<img data-foto="${esc(fotoId)}" alt="" hidden>` : ''}<span class="sin-foto">${icon('caja')}</span></span>`;
export const chipVence = (vence, dias) => {
  if (!vence) return '';
  const d = I.diasPara(vence);
  const cls = d < 0 ? 'bad' : d <= dias ? 'warn' : 'gris';
  return `<span class="chip ${cls}">${d < 0 ? 'Vencido' : 'Vence'} ${Fc(vence)}</span>`;
};
const categorias = () => [...new Set(S.listar('productos').map(p => p.categoria).filter(Boolean))].sort();

let filtroInv = { texto: '', categoria: '', soloAlerta: false, clase: '' };
const filaInv = { scroll: 0, centrar: false, arrastrado: false }; // posición de la fila de categorías
export const cancelarSelPrecio = () => { selPrecio = null; document.querySelector('.barra-precio')?.remove(); };
let selPrecio = null; // v2.20: Set de productos marcados para cambiarles el precio en grupo (null = no se está seleccionando)
const FILTROS_CLASE = { usado: 'Usados', comision: 'De propietarios', nuevo: 'Nuevos' };
const pasaClase = p => !filtroInv.clase || (filtroInv.clase === 'comision' ? I.esComision(p) : (p.condicion || 'nuevo') === filtroInv.clase);
/** Chips de clasificación y tallas de un producto. */
export function chipsClase(p, x) {
  const c = [];
  if (p.condicion === 'usado') c.push('<span class="chip t-durazno">Usado</span>');
  if (p.propietarioId) c.push(`<span class="chip t-lav">${I.esComision(p) ? `Comisión ${Number(p.comisionPct || 0)}%` : 'Comprado'} · ${esc(persona(p.propietarioId).nombre)}</span>`);
  if (!I.esComision(p) && p.costo !== '' && p.costo != null && Number(p.costo) > 0) c.push(`<span class="chip gris">Costo ${money(Number(p.costo))}${p.costoMoneda === 'USD' && p.costoUSD ? ` <small>(US$ ${esc(p.costoUSD)})</small>` : ''}</span>`);
  if (p.costoEstimado) c.push('<span class="chip warn" title="Costo calculado con precios de internet; reemplázalo por el real">Costo estimado</span>');
  if (p.porTalla && x) { const t = I.tallasDisponibles(x).filter(y => y.disponible > 0); if (t.length) c.push(`<span class="tallas">${t.map(y => `<span>${esc(y.talla)}: ${y.disponible}</span>`).join('')}</span>`); }
  return c.join(' ');
}
export function vistaInventario() {
  const pintar = () => {
    const info = infoInventario(), dias = diasAlerta();
    const pv = I.porVencer(info, dias);
    const t = filtroInv.texto.toLowerCase();
    const cats = Object.entries(Object.values(info).reduce((m, x) => { const c = x.producto.categoria; if (c) m[c] = (m[c] || 0) + 1; return m; }, {})).sort((a, b) => a[0].localeCompare(b[0]));
    if (filtroInv.categoria && !cats.some(([c]) => c === filtroInv.categoria)) filtroInv.categoria = '';
    const lista = Object.values(info)
      .filter(x => !filtroInv.categoria || x.producto.categoria === filtroInv.categoria)
      .filter(x => !t || [x.producto.nombre, x.producto.referencia, x.producto.codigoBarras, x.producto.categoria].join(' ').toLowerCase().includes(t))
      .filter(x => !filtroInv.soloAlerta || pv.some(v => v.producto.id === x.producto.id))
      .filter(x => pasaClase(x.producto))
      .sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre));
    const tot = Object.values(info).reduce((s, x) => ({ cons: s.cons + x.enConsignacion * Number(x.producto.precio || 0) }), { cons: 0 });
    const vb = I.valorBodega(info);
    $app.innerHTML = `<a class="volver" href="#/ajustes">${icon('atras')}Ajustes</a>
      <div class="cabecera"><div><h1>Inventario</h1><p>Productos, lotes y existencias a la fecha.</p></div><button class="btn pri" id="nuevoProd">${icon('mas')}Producto</button></div>
      <div class="mosaico" style="margin-top:0">
        <div class="tile t-lav"><div class="et">${icon('lista')}En bodega</div><div class="val">${vb.unidades} und.</div><small>${vb.productos} producto(s)</small></div>
        <div class="tile t-cielo"><div class="et">${icon('dinero')}Valor en bodega a costo</div><div class="val">${money(vb.costo)}</div>${vb.sinCosto ? `<small>Faltan ${vb.sinCosto} producto(s) sin costo</small>` : '<small>Todos con costo</small>'}</div>
        <div class="tile t-menta"><div class="et">${icon('dinero')}Valor en bodega a precio de venta</div><div class="val">${money(vb.precio)}</div>${vb.sinPrecio ? `<small>Faltan ${vb.sinPrecio} producto(s) sin precio</small>` : '<small>Todos con precio</small>'}</div>
        <div class="tile t-durazno"><div class="et">${icon('personas')}En consignación (precio)</div><div class="val">${money(tot.cons)}</div></div>
        <button class="tile t-rosa tile-btn" id="verAlertas"><div class="et">${icon('alerta')}Vencen en ${dias} días</div><div class="val">${pv.length} lote(s)</div></button>
      </div>
      ${vb.sinCosto || vb.sinPrecio ? `<div class="alerta">El valor de la bodega está incompleto: ${vb.sinCosto} producto(s) con existencias no tienen costo${vb.sinPrecio ? ` y ${vb.sinPrecio} no tienen precio de venta` : ''}. <button class="btn sm pri" id="completarValores" style="margin-top:8px">${icon('editar')}${S.rol() === 'inventario' ? 'Completar costos' : 'Completar costos y precios'}</button></div>` : ''}
      ${vb.comisionUnidades ? `<p class="hint">Además hay ${vb.comisionUnidades} und. de propietarios por comisión (${money(vb.comisionPrecio)} a precio de venta, incluidas arriba). No son tu inversión: no cuentan en el valor a costo.</p>` : ''}
      ${S.rol() === 'inventario' ? '' : `<div class="acciones"><button class="btn pri" id="recibir">${icon('mas')}Recibir de un propietario</button><a class="btn" href="#/propietarios">${icon('personas')}Propietarios</a><a class="btn" href="#/catalogo">${icon('caja')}Ver catálogo</a><a class="btn" href="#/kits">${icon('mas')}Kits</a><button class="btn" id="selPrecioBtn">${icon('check')}Cambiar precio a varios</button><button class="btn" id="preciosPct">${icon('dinero')}Precios con %</button><button class="btn" id="verBajas">${icon('atras')}Bajas</button></div>`}
      <div class="acciones"><button class="btn" id="excel">${icon('respaldo')}Excel del inventario</button><button class="btn" id="carga">${icon('mas')}Cargar en bloque (plantilla)</button><a class="btn" href="#/auditoria">${icon('check')}Auditoría</a></div>
      <div class="fila-campo" style="margin-top:6px"><div class="buscar">${icon('buscar')}<input id="bInv" type="search" placeholder="Buscar por nombre, referencia o código" value="${esc(filtroInv.texto)}"></div><button class="btn" id="scanBuscar" aria-label="Escanear">${icon('barras')}</button></div>
      <div class="filtros filtros-tipo"><button data-cat="" class="${!filtroInv.categoria && !filtroInv.soloAlerta && !filtroInv.clase ? 'on' : ''}">Todos</button>${Object.entries(FILTROS_CLASE).map(([k, v]) => `<button data-clase="${k}" class="${filtroInv.clase === k ? 'on' : ''}">${v}</button>`).join('')}${filtroInv.soloAlerta ? '<button class="on" data-alerta>Por vencer ✕</button>' : ''}</div>
      ${cats.length ? `<div class="cat-barra">${botonTodas('invCatTodas', cats.length)}<div class="cat-cats-wrap"><button type="button" class="cat-flecha izq" id="invIzq" aria-label="Ver categorías anteriores" hidden>‹</button><div class="filtros cat-cats" id="invCats"><button data-invcat="" class="${!filtroInv.categoria ? 'on' : ''}">Todas las categorías</button>${cats.map(([c]) => `<button data-invcat="${esc(c)}" class="${filtroInv.categoria === c ? 'on' : ''}">${esc(c)}</button>`).join('')}</div><button type="button" class="cat-flecha der" id="invDer" aria-label="Ver más categorías" hidden>›</button></div></div>` : ''}
      ${selPrecio ? (() => { const marcables = lista.filter(x => !I.esComision(x.producto)); const todosMarcados = marcables.length && marcables.every(x => selPrecio.has(x.producto.id)); return `<div class="info sel-info"><b>Marca los productos</b> a los que quieres cambiar el precio de venta. Usa la búsqueda y las categorías para encontrarlos.
        ${marcables.length ? `<button class="btn sm" id="selVisibles">${todosMarcados ? 'Quitar' : 'Marcar'} los ${marcables.length} que se ven</button>` : ''}</div>`; })() : ''}
      ${lista.length ? `<div class="lista">${lista.map(x => { const { producto: p, disponible, enConsignacion, proximoVence } = x; const prop = I.esComision(p), mar = selPrecio?.has(p.id); return `<button class="fila fila-btn${selPrecio ? ' fila-sel' + (mar ? ' on' : '') + (prop ? ' no-sel' : '') : ''}" data-prod="${p.id}">${selPrecio ? `<span class="caja-sel" aria-hidden="true">${mar ? '✓' : ''}</span>` : ''}${miniHTML(p.fotoId)}
          <div class="cuerpo"><div class="t1">${esc(p.nombre)}</div><div class="t2">${esc([p.referencia, p.categoria].filter(Boolean).join(' · '))} ${chipVence(proximoVence, dias)} ${chipsClase(p, x)}</div></div>
          <div class="lado">${selPrecio ? `${money(p.precio)}<small>${prop ? 'de propietario' : disponible + ' und.'}</small>` : `${disponible} und.<small>${enConsignacion ? enConsignacion + ' en consignación' : money(p.precio)}</small>`}</div></button>`; }).join('')}</div>`
        : `<div class="panel">${vacio('billetera', S.listar('productos').length ? 'No hay productos con este filtro.' : 'Registra tus productos con foto, precio y lotes. Luego los eliges al entregar mercancía en consignación.', `<button class="btn pri" id="nuevoProd2">${icon('mas')}Agregar producto</button>`)}</div>`}`;
    pintarMinis($app);
    q('#nuevoProd').onclick = () => editarProducto(null, pintar);
    q('#nuevoProd2')?.addEventListener('click', () => editarProducto(null, pintar));
    q('#bInv').oninput = e => { filtroInv.texto = e.target.value; const pos = e.target.selectionStart; pintar(); const n = q('#bInv'); n.focus(); n.setSelectionRange(pos, pos); };
    q('#scanBuscar').onclick = async () => {
      const c = await escanear(); if (!c) return;
      const p = S.listar('productos').find(x => x.codigoBarras === c);
      if (p) editarProducto(p, pintar);
      else if (await confirmar(`No hay ningún producto con el código ${c}. ¿Crear uno nuevo con ese código?`, 'Crear producto')) editarProducto({ codigoBarras: c }, pintar);
    };
    q('#verBajas')?.addEventListener('click', () => historialBajas(pintar));
  qa('[data-cat]').forEach(b => (b.onclick = () => { filtroInv.categoria = ''; filtroInv.soloAlerta = false; filtroInv.clase = ''; filaInv.scroll = 0; pintar(); }));
    const elegirCat = c => { filtroInv.categoria = c; filtroInv.soloAlerta = false; filaInv.centrar = true; pintar(); };
    enlazarFila(q('#invCats'), q('#invIzq'), q('#invDer'), filaInv);
    q('#invCats')?.addEventListener('click', e => { const b = e.target.closest('[data-invcat]'); if (b && !filaInv.arrastrado) elegirCat(b.dataset.invcat); });
    q('#invCatTodas')?.addEventListener('click', () => dialogoCategorias({ cats, activa: filtroInv.categoria, elegir: elegirCat }));
    qa('[data-clase]').forEach(b => (b.onclick = () => { filtroInv.clase = filtroInv.clase === b.dataset.clase ? '' : b.dataset.clase; pintar(); }));
    q('#recibir')?.addEventListener('click', () => recibirDePropietario(null, pintar));
    q('[data-alerta]')?.addEventListener('click', () => { filtroInv.soloAlerta = false; pintar(); });
    q('#verAlertas').onclick = () => verPorVencer();
    q('#completarValores')?.addEventListener('click', () => completarValores(pintar));
    q('#preciosPct')?.addEventListener('click', () => dialogoPrecios(pintar));
    q('#excel').onclick = () => dialogoExcel();
    q('#carga').onclick = () => dialogoCarga(pintar);
    $app.onclick = e => {
      const b = e.target.closest('[data-prod]'); if (!b) return;
      if (!selPrecio) return editarProducto(S.obtener('productos', b.dataset.prod), pintar);
      const pr = S.obtener('productos', b.dataset.prod);
      if (I.esComision(pr)) return toast('Es de un propietario: su precio se cambia abriéndolo, fuera de la selección', true);
      selPrecio.has(pr.id) ? selPrecio.delete(pr.id) : selPrecio.add(pr.id);
      const y = window.scrollY; pintar(); window.scrollTo(0, y);
    };
    q('#selPrecioBtn')?.addEventListener('click', () => { selPrecio = new Set(); pintar(); });
    q('#selVisibles')?.addEventListener('click', () => {
      const marcables = lista.filter(x => !I.esComision(x.producto)).map(x => x.producto.id);
      const todos = marcables.every(id => selPrecio.has(id));
      marcables.forEach(id => (todos ? selPrecio.delete(id) : selPrecio.add(id)));
      const y = window.scrollY; pintar(); window.scrollTo(0, y);
    });
    document.querySelector('.barra-precio')?.remove();
    if (selPrecio) {
      const bar = document.createElement('div');
      bar.className = 'barra-kit barra-precio';
      bar.innerHTML = `<div><b>${selPrecio.size} marcado(s)</b><br><small>${selPrecio.size ? 'Toca "Poner precio" para todos' : 'Toca los productos para marcarlos'}</small></div>
        <button class="btn ghost sm" id="selCancelarP">Cancelar</button><button class="btn pri sm" id="selPoner" ${selPrecio.size ? '' : 'disabled'}>${icon('dinero')}Poner precio</button>`;
      document.body.appendChild(bar);
      q('#selCancelarP').onclick = () => { selPrecio = null; pintar(); };
      q('#selPoner').onclick = () => dialogoPrecioGrupo([...selPrecio], () => { selPrecio = null; pintar(); });
    }
  };
  pintar();
}

export function verPorVencer() {
  const dias = diasAlerta(), pv = I.porVencer(infoInventario(), dias);
  modal(`<h2>Vencen en los próximos ${dias} días</h2>
    ${pv.length ? `<div class="lista" style="box-shadow:none;padding:0">${pv.map(x => `<div class="fila">${miniHTML(x.producto.fotoId)}<div class="cuerpo"><div class="t1">${esc(x.producto.nombre)}${x.lote.lote ? ' · lote ' + esc(x.lote.lote) : ''}</div>
      <div class="t2">${x.donde === 'bodega' ? 'En bodega' : `En poder de <b>${esc(persona(x.personaId).nombre)}</b> (${esc(x.codigo)})`} · ${chipVence(x.lote.vence, dias)}</div></div><div class="lado">${x.cantidad} und.<small>${x.dias < 0 ? 'hace ' + -x.dias + ' días' : x.dias === 0 ? 'hoy' : 'en ' + x.dias + ' días'}</small></div></div>`).join('')}</div>`
      : '<p class="muted">Ningún producto vence en este periodo.</p>'}
    <p class="hint">Los que están en consignación conviene recogerlos o liquidarlos antes de que venzan.</p>
    <div class="acciones"><button class="btn ghost" data-cerrar>Cerrar</button></div>`, box => pintarMinis(box));
}

function dialogoExcel() {
  const a = aj(), para = a.correoInformes || a.copiaOculta || a.prestamistaEmail || '';
  modal(`<h2>Excel del inventario</h2><p class="muted" style="margin-top:-6px">Tres hojas: inventario por lote, mercancía en consignación por persona y productos por vencer.</p>
    <div class="opciones" style="grid-template-columns:1fr 1fr">
      <label class="opcion"><input type="radio" name="fotos" value="no" checked><span><b>Sin fotos</b><small>Más liviano y fácil de filtrar.</small></span></label>
      <label class="opcion"><input type="radio" name="fotos" value="si"><span><b>Con fotos</b><small>Miniatura de cada producto.</small></span></label></div>
    ${S.rol() === 'inventario' ? '' : `<label for="exPara">Enviar a</label><input id="exPara" type="email" value="${esc(para)}" placeholder="tu correo">`}
    <div class="acciones">${S.rol() === 'inventario' ? '' : `<button class="btn pri" id="exEnviar">${icon('correo')}Enviar por correo</button>`}<button class="btn" id="exDesc">${icon('respaldo')}Descargar</button><button class="btn ghost" data-cerrar>Cancelar</button></div>`, (box, cerrar) => {
    const opc = () => ({ conFotos: q('[name=fotos]:checked', box).value === 'si', diasAlerta: diasAlerta() });
    q('#exDesc', box).onclick = ev => conBoton(ev.currentTarget, async () => { const x = await excelInventario(opc()); descargar(x); cerrar(); toast('Excel descargado'); });
    q('#exEnviar', box)?.addEventListener('click', ev => conBoton(ev.currentTarget, async () => {
      const to = q('#exPara', box).value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('Escribe un correo válido');
      const x = await excelInventario(opc());
      const info = infoInventario(), dias = diasAlerta();
      const filas = [['Productos', String(Object.keys(info).length)], ['Unidades en bodega', String(Object.values(info).reduce((s, i) => s + i.disponible, 0))],
        ['Unidades en consignación', String(Object.values(info).reduce((s, i) => s + i.enConsignacion, 0))], [`Lotes que vencen en ${dias} días`, String(I.porVencer(info, dias).length)]];
      const html = plantilla({ titulo: 'Inventario a la fecha', saludo: 'Hola,', parrafos: ['Adjuntamos el inventario en Excel con el detalle por lote, la mercancía en consignación y los productos por vencer.'], filas, aj: aj() });
      await enviarCorreo({ to, asunto: `Inventario a la fecha · ${F(new Date().toISOString().slice(0, 10))}`, html, text: filas.map(f => f.join(': ')).join('\n'),
        adjunto: { base64: x.base64, nombre: x.nombre, tipo: MIME_XLSX } }, aj());
      cerrar(); toast(`Excel enviado a ${to}`);
    }));
  });
}

/** Ficha de producto: foto, datos, precios y lotes. */
// iPad: si la app se cerró con este formulario abierto, se vuelve a abrir con lo que se había escrito
Cont.registrarAbridor('producto', (ref, est) => editarProducto(est?.p || (ref ? S.obtener('productos', ref) : null)));
export function editarProducto(prod, despues) {
  const p = prod?.id ? structuredClone(prod) : { nombre: '', referencia: '', codigoBarras: '', categoria: '', costo: '', precio: '', lotes: [], condicion: 'nuevo', propietarioId: '', modalidad: 'propio', comisionPct: aj().comisionDefecto ?? 30, costoMoneda: 'COP', ...(prod || {}) };
  p.condicion = p.condicion || 'nuevo'; p.modalidad = p.modalidad || 'propio'; p.costoMoneda = p.costoMoneda || 'COP';
  p.lotes = (p.lotes || []).map(l => ({ ...l }));
  if (!p.id && !p.lotes.length) p.lotes.push({ id: I.uidLote(), lote: '', vence: '', cantidad: '', ingreso: new Date().toISOString().slice(0, 10) });
  let fotoNueva = null, quitarFoto = false, autoPrecio = precioEsAutomatico(p);
  const info = p.id ? infoInventario()[p.id] : null;
  const estLote = id => info?.lotes.find(l => l.id === id);
  modal(`<h2>${p.id ? 'Producto' : 'Nuevo producto'}</h2><form id="fprod" novalidate>
    <div class="foto-prod"><div class="foto-caja" id="fotoCaja">${p.fotoId ? `<img data-foto="${esc(p.fotoId)}" data-grande="1" alt="Foto del producto" hidden>` : ''}<span class="sin-foto">${icon('caja')}<small>Sin foto</small></span></div>
      <div class="foto-acc"><label class="btn sm">${icon('mas')}Tomar foto<input type="file" class="foto-input" id="fotoIn" accept="image/*" capture="environment" hidden></label><label class="btn sm">${icon('pdf')}Elegir de la galería<input type="file" class="foto-input" id="fotoGal" accept="image/*" hidden></label>${p.fotoId ? `<button type="button" class="btn sm ghost" id="fotoQuitar">Quitar foto</button>` : ''}</div></div>
    <label for="prNom">Nombre del producto</label><input id="prNom" name="nombre" required value="${esc(p.nombre)}">
    <div class="f2"><div><label for="prRef">Referencia</label><input id="prRef" name="referencia" value="${esc(p.referencia)}"></div>
      <div><label for="prCat">Categoría</label><input id="prCat" name="categoria" list="cats" value="${esc(p.categoria)}" placeholder="Ej.: Perfumes"><datalist id="cats">${categorias().map(c => `<option value="${esc(c)}">`).join('')}</datalist></div></div>
    <label for="prBar">Código de barras</label><div class="fila-campo"><input id="prBar" name="codigoBarras" inputmode="numeric" value="${esc(p.codigoBarras)}"><button type="button" class="btn sm" id="prScan">${icon('barras')}Escanear</button></div>
    <h3 style="margin:16px 0 4px">Clasificación</h3>
    <div class="chips-sel">${Object.entries(I.CONDICIONES).map(([k, v]) => `<label><input type="radio" name="condicion" value="${k}" ${p.condicion === k ? 'checked' : ''}>${v}</label>`).join('')}</div>
    <label for="prProp">Propietario <span class="muted">(déjalo libre si es tuyo)</span></label>
    <div class="fila-campo"><select id="prProp" name="propietarioId"><option value="">Libre: es mío</option>${p.propietarioId && !S.obtener('personas', p.propietarioId) ? `<option value="${esc(p.propietarioId)}" selected>Propietario asignado</option>` : ''}${S.listar('personas').sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => `<option value="${x.id}" ${x.id === p.propietarioId ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>${S.rol() === 'inventario' ? '' : `<button type="button" class="btn sm" id="prNuevaPers">${icon('mas')}Nueva</button>`}</div>
    <div id="prModWrap"><label>¿Cómo lo vas a vender?</label>
      <div class="opciones compacta">${[['comision', 'Por comisión', 'Sigue siendo del propietario; le pagas cuando se venda y te quedas con tu comisión.'], ['compra', 'Compra directa', 'Se lo compraste para revenderlo; ahora es tuyo.']].map(([k, t, d]) => `<label class="opcion"><input type="radio" name="modalidad" value="${k}" ${p.modalidad === k ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</div>
      <div id="prComWrap"><label for="prCom">Tu comisión (%)</label><input id="prCom" name="comisionPct" type="number" inputmode="decimal" min="0" max="100" step="any" value="${esc(p.comisionPct ?? 30)}"></div></div>
    ${p.costoEstimado ? `<p class="alerta" style="margin:8px 0"><b>Costo estimado</b> con precios de internet${p.costoFuente ? ': ' + esc(p.costoFuente) : ''}. Si conoces el costo real, escríbelo y deja de ser estimado.</p>` : ''}
    <div id="prCostoWrap"><div class="f2"><div><label for="prMon">Costo en</label><select id="prMon" name="costoMoneda">${opciones({ COP: 'Pesos (COP)', USD: 'Dólares (USD)' }, p.costoMoneda)}</select></div>
      <div id="prCopWrap"><label for="prCosto">Costo unitario en pesos <span class="muted" id="prCopNota">(lo que te costó)</span></label><input id="prCosto" name="costo" type="number" inputmode="decimal" min="0" step="any" value="${esc(p.costo ?? '')}"></div>
      <div id="prUsdWrap"><label for="prUsd">Costo unitario en USD</label><input id="prUsd" name="costoUSD" type="number" inputmode="decimal" min="0" step="any" value="${esc(p.costoUSD ?? '')}"></div></div>
      <div id="prTrmWrap"><label for="prTrm">TRM del día de ingreso</label><div class="fila-campo"><input id="prTrm" name="trm" type="number" inputmode="decimal" min="0" step="any" value="${esc(p.trm ?? '')}" placeholder="Ej.: 3.950"><button type="button" class="btn sm" id="prTrmHoy">${icon('dinero')}Traer TRM</button></div><div class="hint" id="prPesos"></div></div></div>
    <label for="prPrecio">Precio de venta</label><input id="prPrecio" name="precio" type="number" inputmode="decimal" min="0" step="any" value="${esc(p.precio)}" ${S.rol() === 'inventario' ? 'readonly' : ''}><div class="hint" id="prAuto">${S.rol() === 'inventario' ? 'El precio de venta lo pone la administradora.' : ''}</div>
    <div class="hint" id="prMargen"></div>
    <label class="check"><input type="checkbox" name="porTalla" id="prTalla" ${p.porTalla ? 'checked' : ''}> Se vende por tallas <span class="muted">(cada lote o entrada lleva su talla)</span></label>
    ${S.rol() === 'inventario' ? '' : `<label class="check"><input type="checkbox" name="ocultoCatalogo" ${p.ocultoCatalogo ? 'checked' : ''}> Ocultar del catálogo de vendedores <span class="muted">(tú y tu socia sí lo ven)</span></label>`}
    <h3 style="margin:16px 0 4px">Lotes y existencias</h3><p class="hint" style="margin-top:0">Registra cada entrada de mercancía como un lote, con su fecha de vencimiento si la tiene.</p>
    <div id="lotes"></div>
    <button type="button" class="btn sm" id="addLote">${icon('mas')}Agregar lote / entrada</button>
    ${info?.lotes.some(l => l.personas.length) ? `<h3 style="margin:16px 0 4px">Dónde está</h3><ul class="muted">${info.lotes.flatMap(l => l.personas.map(x => `<li>${x.cantidad} und. con ${esc(persona(x.personaId).nombre)} (${esc(x.codigo)})${l.lote ? ', lote ' + esc(l.lote) : ''}</li>`)).join('')}</ul>` : ''}
    <div class="acciones"><button class="btn pri">${icon('check')}Guardar producto</button>${p.id && puedeBaja() && (info?.disponible || 0) > 0 && !I.esComision(p) ? `<button type="button" class="btn" id="prBaja">${icon('atras')}Dar de baja</button>` : ''}${p.id ? `<button type="button" class="btn dan" id="prDel">${icon('borrar')}Eliminar</button>` : ''}<button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    Cont.borrador('producto:' + (p.id || 'nuevo'), () => ({ p }), { el: q('#fprod', box), modal: true, tipo: 'producto', ref: p.id || null, campos: true });
    const f = q('#fprod', box);
    pintarMinis(box);
    const pintarLotes = () => {
      const ct = p.porTalla ? ' con-talla' : '';
      q('#lotes', box).innerHTML = `<div class="lote-head${ct}">${p.porTalla ? '<span>Talla</span>' : ''}<span>Lote</span><span>Vence</span><span>Cantidad</span><span>En bodega</span><span></span></div>` + p.lotes.map((l, i) => {
        const e = estLote(l.id), usado = e ? e.entregado - e.devuelto + (e.vendidoDirecto || 0) : 0;
        return `<div class="lote-row${ct}">${p.porTalla ? `<input data-l="${i}" data-k="talla" value="${esc(l.talla || '')}" placeholder="Talla" list="tallasLista" aria-label="Talla">` : ''}<input data-l="${i}" data-k="lote" value="${esc(l.lote)}" placeholder="N° lote" aria-label="Lote"><input type="date" data-l="${i}" data-k="vence" value="${esc(l.vence)}" aria-label="Vence">
          <input type="number" min="${usado}" step="any" inputmode="decimal" data-l="${i}" data-k="cantidad" value="${esc(l.cantidad)}" aria-label="Cantidad ingresada"><span class="num">${e ? e.disponible : num(l.cantidad)}</span>
          <button type="button" class="btn sm dan" data-ldel="${i}" aria-label="Quitar lote" ${usado > 0 ? 'disabled title="Tiene unidades entregadas"' : ''}>${icon('borrar')}</button></div>`;
      }).join('');
    };
    const val = n => f.querySelector(`[name=${n}]:checked`)?.value;
    const margen = () => {
      const prop = f.propietarioId.value, mod = prop ? (val('modalidad') || 'comision') : 'propio';
      q('#prModWrap', box).hidden = !prop;
      q('#prComWrap', box).hidden = mod !== 'comision';
      q('#prCostoWrap', box).hidden = mod === 'comision';
      const usd = f.costoMoneda.value === 'USD';
      q('#prUsdWrap', box).hidden = !usd; q('#prTrmWrap', box).hidden = !usd;
      const c = mod === 'comision' ? null : usd ? I.costoEnPesos({ costoMoneda: 'USD', costoUSD: f.costoUSD.value, trm: f.trm.value }) : num(f.costo.value);
      const pctAuto = mod === 'comision' ? null : pctPara({ categoria: f.categoria.value });
      const inv = S.rol() === 'inventario';
      if (!inv && autoPrecio && pctAuto != null && c > 0) f.precio.value = precioConGanancia(c, pctAuto);
      if (!inv) q('#prAuto', box).textContent = autoPrecio && pctAuto != null ? (c > 0 ? `Automático: ${pctAuto}% sobre el costo. Si escribes otro precio, queda fijo.` : `Se calcula solo con ${pctAuto}% cuando tenga costo.`) : !autoPrecio && pctAuto != null ? 'Precio fijo, escrito a mano. Bórralo para que se calcule con el %.' : '';
      const pr = num(f.precio.value);
      // en dólares, el costo en pesos se calcula con la TRM y se muestra en su casilla
      f.costo.readOnly = usd; if (usd) f.costo.value = c === '' || c == null ? '' : c;
      q('#prCopNota', box).textContent = usd ? '(calculado: dólares × TRM)' : '(lo que te costó)';
      q('#prPesos', box).textContent = usd && !c ? 'Escribe el costo en dólares y la TRM.' : '';
      if (mod === 'comision') { const pct = num(f.comisionPct.value); q('#prMargen', box).textContent = pr ? `Tu comisión por unidad: ${money(pr * pct / 100)}. Al propietario le corresponden ${money(pr * (1 - pct / 100))}.` : ''; }
      else q('#prMargen', box).textContent = c && pr ? `Ganancia por unidad: ${money(pr - c)} (${(((pr - c) / pr) * 100).toFixed(1)}% del precio).` : '';
    };
    box.insertAdjacentHTML('beforeend', `<datalist id="tallasLista">${['XS', 'S', 'M', 'L', 'XL', 'XXL', '6', '8', '10', '12', '14', '16', '35', '36', '37', '38', '39', '40', 'Única'].map(t => `<option value="${t}">`).join('')}</datalist>`);
    pintarLotes(); margen();
    f.addEventListener('change', e => { if (e.target.name === 'porTalla') { p.porTalla = e.target.checked; pintarLotes(); } margen(); });
    q('#prTrmHoy', box).onclick = ev => conBoton(ev.currentTarget, async () => {
      const fecha = p.lotes.at(-1)?.ingreso || new Date().toISOString().slice(0, 10);
      try { f.trm.value = await trmDe(fecha); margen(); toast(`TRM del ${F(fecha)}: ${money(f.trm.value)}`); } catch (e) { toast(e.message + '. Escríbela a mano.', true); }
    });
    if (q('#prNuevaPers', box)) q('#prNuevaPers', box).onclick = () => {
      const valores = Object.fromEntries(new FormData(f));
      editarPersona(null, n => editarProductoReabrir({ ...p, ...valores, porTalla: !!valores.porTalla, propietarioId: n.id, modalidad: valores.modalidad || 'comision' }, despues, fotoNueva));
    };
    f.addEventListener('input', e => {
      const t = e.target;
      if (t.name === 'precio') autoPrecio = t.value.trim() === '';
      if (t.dataset.l !== undefined) {
        p.lotes[t.dataset.l][t.dataset.k] = t.value;
        if (t.dataset.k === 'cantidad') { const e = estLote(p.lotes[t.dataset.l].id); t.parentElement.querySelector('.num').textContent = Math.max(0, num(t.value) - (e ? e.entregado - e.devuelto : 0)); }
      }
      if (['costo', 'precio', 'costoUSD', 'trm', 'comisionPct', 'categoria'].includes(t.name)) margen();
    });
    q('#addLote', box).onclick = () => { p.lotes.push({ id: I.uidLote(), lote: '', vence: '', cantidad: '', ingreso: new Date().toISOString().slice(0, 10) }); pintarLotes(); };
    q('#lotes', box).onclick = e => { const b = e.target.closest('[data-ldel]'); if (b && !b.disabled) { p.lotes.splice(+b.dataset.ldel, 1); pintarLotes(); } };
    q('#prScan', box).onclick = async () => {
      const valores = Object.fromEntries(new FormData(f));
      const c = await escanear();
      editarProductoReabrir({ ...p, ...valores, codigoBarras: c || valores.codigoBarras }, despues, fotoNueva);
    };
    qa('.foto-input', box).forEach(inp => (inp.onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      e.target.value = '';
      try {
        fotoNueva = await guardarFoto(file);
        const fo = await obtenerFoto(fotoNueva);
        q('#fotoCaja', box).innerHTML = `<img src="${fo.img}" alt="Foto del producto">`;
        quitarFoto = false;
      } catch (err) { toast(err.message, true); }
    }));
    q('#fotoQuitar', box)?.addEventListener('click', () => { quitarFoto = true; fotoNueva = null; q('#fotoCaja', box).innerHTML = `<span class="sin-foto">${icon('caja')}<small>Sin foto</small></span>`; });
    q('#prBaja', box)?.addEventListener('click', () => { cerrar(); dialogoBaja(p.id, despues); });
    q('#prDel', box)?.addEventListener('click', async () => {
      if ((info?.enConsignacion || 0) > 0) return toast('No se puede eliminar: tiene unidades en consignación', true);
      cerrar();
      if (await confirmar(`Se eliminará ${p.nombre} del inventario.`)) { S.borrar('productos', p.id); if (p.fotoId) borrarFoto(p.fotoId).catch(() => {}); toast('Producto eliminado'); despues ? despues() : render(); }
    });
    f.onsubmit = async ev => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(f)); Object.keys(d).forEach(k => (d[k] = String(d[k]).trim()));
      if (!d.nombre) return toast('Escribe el nombre del producto', true);
      if (d.codigoBarras && S.listar('productos').some(x => x.codigoBarras === d.codigoBarras && x.id !== p.id)) return toast('Ya existe otro producto con ese código de barras', true);
      const lotes = p.lotes.map(l => ({ ...l, lote: String(l.lote || '').trim(), talla: p.porTalla ? String(l.talla || '').trim() : (l.talla || ''), cantidad: num(l.cantidad) })).filter(l => l.cantidad > 0 || estLote(l.id));
      if (p.porTalla && lotes.some(l => !l.talla)) return toast('Escribe la talla de cada lote', true);
      const prop = d.propietarioId || '', modalidad = prop ? (d.modalidad || 'comision') : 'propio';
      if (modalidad === 'comision' && !(num(d.comisionPct) >= 0 && num(d.comisionPct) <= 100)) return toast('La comisión debe estar entre 0 y 100 %', true);
      const usd = d.costoMoneda === 'USD' && modalidad !== 'comision';
      if (usd && d.costoUSD !== '' && !(num(d.trm) > 0)) return toast('Escribe la TRM del día de ingreso (o toca "Traer TRM")', true);
      const costo = modalidad === 'comision' ? '' : usd ? I.costoEnPesos({ costoMoneda: 'USD', costoUSD: num(d.costoUSD), trm: num(d.trm) }) : (d.costo === '' ? '' : num(d.costo));
      const clasif = { condicion: d.condicion || 'nuevo', propietarioId: prop, modalidad, comisionPct: modalidad === 'comision' ? num(d.comisionPct) : 0,
        costoMoneda: usd ? 'USD' : 'COP', costoUSD: usd && d.costoUSD !== '' ? num(d.costoUSD) : '', trm: usd && d.trm !== '' ? num(d.trm) : '', porTalla: !!p.porTalla, ...(S.rol() === 'inventario' ? {} : { ocultoCatalogo: !!d.ocultoCatalogo }) };
      // si cambian el costo, deja de ser estimado
      if (p.costoEstimado) { const igual = String(costo) === String(p.costo ?? '') && clasif.costoMoneda === (p.costoMoneda || 'COP'); clasif.costoEstimado = igual; if (!igual) clasif.costoFuente = ''; }
      for (const l of lotes) { const e = estLote(l.id); if (e && l.cantidad < e.entregado - e.devuelto) return toast(`El lote ${l.lote || ''} no puede quedar con menos de ${e.entregado - e.devuelto} unidades (ya entregadas)`, true); }
      let fotoId = p.fotoId || null;
      if (fotoNueva) { if (fotoId) borrarFoto(fotoId).catch(() => {}); fotoId = fotoNueva; }
      if (quitarFoto && fotoId) { borrarFoto(fotoId).catch(() => {}); fotoId = null; }
      const g = S.guardar('productos', { ...p, ...clasif, nombre: d.nombre, referencia: d.referencia, codigoBarras: d.codigoBarras, categoria: d.categoria, costo, ...(S.rol() === 'inventario' ? { precio: p.precio ?? '', precioAuto: !!p.precioAuto } : { precio: num(d.precio), precioAuto: autoPrecio }), lotes, fotoId });
      cerrar(); toast('Producto guardado'); despues ? despues(g) : render();
    };
  });
}
// reabre la ficha conservando lo escrito (después de escanear)
function editarProductoReabrir(p, despues, fotoNueva) { editarProducto(fotoNueva ? { ...p, fotoId: fotoNueva } : p, despues); }

/**
 * Selector de productos del inventario para una consignación.
 * alElegir([{ productoId, loteId, descripcion, cantidad, valorUnitario, costo, vence, fotoId, lote }])
 */
export function elegirDelInventario({ excluirConsignacion = null, yaElegidos = [] } = {}, alElegir) {
  const productos = S.listar('productos');
  const cons = S.listar('prestamos').filter(I.mueveInventario);
  const info = I.existencias(productos, cons, id => S.listar('abonos').filter(a => a.prestamoId === id), { excluirConsignacion });
  // descontar lo que ya está en el formulario sin guardar
  for (const it of yaElegidos) for (const x of Object.values(info)) { const l = x.lotes.find(l => l.id === it.loteId); if (l) { l.disponible -= Number(it.cantidad || 0); x.disponible -= Number(it.cantidad || 0); } }
  let texto = '';
  const pintar = box => {
    const t = texto.toLowerCase();
    const lista = Object.values(info).filter(x => !t || [x.producto.nombre, x.producto.referencia, x.producto.codigoBarras, x.producto.categoria].join(' ').toLowerCase().includes(t)).sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre));
    const fila = (p, x, disponible, key, extra) => `<div class="fila sel-prod ${disponible <= 0 ? 'agotado' : ''}">${miniHTML(p.fotoId)}
      <div class="cuerpo"><div class="t1">${esc(p.nombre)}${extra}</div><div class="t2">${disponible} disponibles · ${money(p.precio)} ${chipVence(x.proximoVence, diasAlerta())} ${p.condicion === 'usado' ? '<span class="chip t-durazno">Usado</span>' : ''}${I.esComision(p) ? '<span class="chip t-lav">Comisión</span>' : ''}</div></div>
      <input type="number" class="mini" min="0" max="${Math.max(0, disponible)}" step="any" inputmode="decimal" data-sel="${esc(key)}" placeholder="0" ${disponible <= 0 ? 'disabled' : ''} aria-label="Cantidad de ${esc(p.nombre)}"></div>`;
    const ks = K.kits().filter(k => !t || [k.nombre, 'kit'].join(' ').toLowerCase().includes(t));
    const filaKit = k => { const d = K.disponibleKit(k, info); return `<div class="fila sel-prod ${d <= 0 ? 'agotado' : ''}">${miniHTML(K.miniKit(k))}
      <div class="cuerpo"><div class="t1">${esc(k.nombre)} <span class="chip t-rosa">Kit</span></div><div class="t2">${d} disponible(s) · ${money(k.precio)} · ${esc(K.contenidoKit(k).join(', '))}</div></div>
      <input type="number" class="mini" min="0" max="${Math.max(0, d)}" step="1" inputmode="numeric" data-sel="kit:${esc(k.id)}" placeholder="0" ${d <= 0 ? 'disabled' : ''} aria-label="Cantidad del kit ${esc(k.nombre)}"></div>`; };
    q('#selLista', box).innerHTML = (ks.length ? ks.map(filaKit).join('') : '') + (lista.length ? lista.map(x => {
      const p = x.producto;
      if (!p.porTalla) return fila(p, x, x.disponible, p.id, '');
      const ts = I.tallasDisponibles(x);
      return ts.length ? ts.map(t => fila(p, x, t.disponible, `${p.id}|${t.talla}`, ` <span class="chip t-cielo">Talla ${esc(t.talla || '—')}</span>`)).join('') : fila(p, x, 0, p.id, '');
    }).join('')
      : ks.length ? '' : `<p class="muted">${productos.length ? 'Sin resultados.' : 'Aún no hay productos en el inventario. Agrégalos en Ajustes > Inventario.'}</p>`);
    pintarMinis(box);
  };
  modal(`<h2>Agregar del inventario</h2><p class="muted" style="margin-top:-6px">Escribe la cantidad de cada producto. Se toman primero los lotes que vencen antes.</p>
    <div class="fila-campo"><div class="buscar">${icon('buscar')}<input id="selBus" type="search" placeholder="Buscar producto"></div><button type="button" class="btn" id="selScan" aria-label="Escanear">${icon('barras')}</button></div>
    <div id="selLista" class="lista sel-lista" style="box-shadow:none;padding:0;margin-top:10px"></div>
    <div class="acciones"><button class="btn pri" id="selOk">${icon('check')}Agregar</button><button class="btn ghost" data-cerrar>Cancelar</button></div>`, (box, cerrar) => {
    const cant = {};
    pintar(box);
    q('#selBus', box).oninput = e => { texto = e.target.value; pintar(box); qa('[data-sel]', box).forEach(i => (i.value = cant[i.dataset.sel] || '')); };
    q('#selLista', box).addEventListener('input', e => { if (e.target.dataset.sel) cant[e.target.dataset.sel] = e.target.value; });
    q('#selScan', box).onclick = async () => {
      const guardado = { ...cant };
      const c = await escanear();
      elegirDelInventarioConCodigo({ excluirConsignacion, yaElegidos }, alElegir, c, guardado);
    };
    q('#selOk', box).onclick = () => {
      const filas = [], errores = [];
      // los kits primero; cada elección descuenta lo que toma para que no se repita
      for (const [key, v] of Object.entries(cant).sort(([a], [b]) => K.esClaveKit(b) - K.esClaveKit(a))) {
        const n = num(v); if (!(n > 0)) continue;
        const nuevas = [];
        if (K.esClaveKit(key)) { const k = K.kitDe(key); if (!k) continue; if (n % 1) { errores.push(`${k.nombre}: los kits van completos`); continue; } K.filasKit(k, n, info, nuevas, errores); }
        else { const [pid, ...resto] = key.split('|'), talla = resto.length ? resto.join('|') : null; agregarFilasFEFO(info[pid], n, talla, nuevas, errores); }
        I.descontarFilas(info, nuevas); filas.push(...nuevas);
      }
      if (errores.length) return toast(errores.join('. '), true);
      if (!filas.length) return toast('Escribe la cantidad de al menos un producto', true);
      cerrar(); alElegir(filas);
    };
  }, { ancho: true });
}
function elegirDelInventarioConCodigo(opts, alElegir, codigo, cantPrevias) {
  elegirDelInventario(opts, alElegir);
  const box = q('.modal-box');
  if (!codigo) return;
  const p = S.listar('productos').find(x => x.codigoBarras === codigo);
  if (!p) { toast(`No hay ningún producto con el código ${codigo}`, true); return; }
  const inp = q(`[data-sel="${p.id}"]`, box) || [...box.querySelectorAll(`[data-sel^="${p.id}|"]`)].find(i => !i.disabled);
  Object.entries(cantPrevias || {}).forEach(([k, v]) => { const i = q(`[data-sel="${k}"]`, box); if (i) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } });
  if (inp && !inp.disabled) { inp.value = num(inp.value) + 1; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); inp.scrollIntoView({ block: 'center' }); }
}

/** Pantalla rápida para escribir costo y precio de los productos que no los tienen. */
export function completarValores(despues) {
  const info = infoInventario();
  const falta = v => v === '' || v == null || !(Number(v) > 0);
  const inv = S.rol() === 'inventario';
  const lista = Object.values(info).filter(x => falta(x.producto.costo) || (!inv && falta(x.producto.precio)))
    .sort((a, b) => (b.disponible > 0) - (a.disponible > 0) || a.producto.nombre.localeCompare(b.producto.nombre));
  if (!lista.length) return toast(inv ? 'Todos los productos tienen costo' : 'Todos los productos tienen costo y precio');
  modal(`<h2>${inv ? 'Completar costos' : 'Completar costos y precios'}</h2>
    <p class="muted" style="margin-top:-6px">${lista.length} producto(s) sin costo o sin precio. Escribe solo los que sepas; los demás quedan igual. Primero aparecen los que tienen existencias.</p>
    <form id="fcv" novalidate><div class="tabla"><table><thead><tr><th>Producto</th><th class="num">Und.</th><th class="num">Costo</th>${inv ? '' : '<th class="num">Precio</th>'}</tr></thead><tbody>
      ${lista.map(({ producto: p, disponible }) => `<tr><td>${esc(p.nombre)}${p.referencia ? `<div class="muted">${esc(p.referencia)}</div>` : ''}</td><td class="num">${disponible}</td>
        <td class="num"><input class="mini" style="width:84px" type="number" inputmode="decimal" min="0" step="any" data-id="${p.id}" data-k="costo" value="${falta(p.costo) ? '' : esc(p.costo)}" aria-label="Costo de ${esc(p.nombre)}"></td>
        ${inv ? '' : `<td class="num"><input class="mini" style="width:84px" type="number" inputmode="decimal" min="0" step="any" data-id="${p.id}" data-k="precio" value="${falta(p.precio) ? '' : esc(p.precio)}" aria-label="Precio de ${esc(p.nombre)}"></td>`}</tr>`).join('')}
    </tbody></table></div>
    <p class="hint" id="cvTot"></p>
    <div class="acciones"><button class="btn pri">${icon('check')}Guardar valores</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    const f = q('#fcv', box);
    const leer = () => { const m = {}; qa('[data-id]', box).forEach(i => { if (i.value !== '') (m[i.dataset.id] = m[i.dataset.id] || {})[i.dataset.k] = num(i.value); }); return m; };
    const total = () => { const m = leer(); let c = 0, pr = 0; for (const { producto: p, disponible } of lista) { c += disponible * Number(m[p.id]?.costo ?? (falta(p.costo) ? 0 : p.costo)); pr += disponible * Number(m[p.id]?.precio ?? (falta(p.precio) ? 0 : p.precio)); } q('#cvTot', box).textContent = `Con lo escrito, estos productos suman en bodega ${money(c)} a costo y ${money(pr)} a precio de venta.`; };
    f.addEventListener('input', total); total();
    f.onsubmit = ev => {
      ev.preventDefault();
      const m = leer(); let n = 0;
      for (const [id, v] of Object.entries(m)) {
        if (Object.values(v).some(x => !(x >= 0))) return toast('Revisa los valores: deben ser números', true);
        const p = S.obtener('productos', id); if (!p) continue;
        const cambioCosto = v.costo !== undefined && String(v.costo) !== String(p.costo ?? '');
        const cambioPrecio = v.precio !== undefined && String(v.precio) !== String(p.precio ?? '') && Number(v.precio) > 0;
        S.guardar('productos', { ...p, ...v, ...(cambioCosto ? { costoMoneda: 'COP', costoUSD: '', costoEstimado: false, costoFuente: '' } : {}), ...(cambioPrecio ? { precioAuto: false } : {}) }); n++;
      }
      cerrar(); toast(n ? `Valores guardados en ${n} producto(s)` : 'No escribiste ningún valor'); despues?.();
    };
  }, { ancho: true });
}

/**
 * Recibir varios artículos de un mismo propietario (o usados comprados) en una sola pantalla.
 * Las filas con el mismo nombre se unen en un producto con una entrada por talla.
 */
export function recibirDePropietario(previo, despues) {
  const st = previo || { propietarioId: '', condicion: 'usado', modalidad: 'comision', comisionPct: aj().comisionDefecto ?? 30, categoria: '', costoMoneda: 'COP', trm: '', fecha: new Date().toISOString().slice(0, 10),
    filas: [0, 1, 2].map(() => ({ nombre: '', talla: '', cantidad: 1, precio: '', costo: '', fotoId: null })) };
  const filaVacia = () => ({ nombre: '', talla: '', cantidad: 1, precio: '', costo: '', fotoId: null });
  modal(`<h2>Recibir artículos</h2><p class="muted" style="margin-top:-6px">Registra de una vez varios artículos de un mismo propietario, o usados que compraste para revender.</p>
    <form id="frec" novalidate>
      <label for="rcProp">Propietario</label>
      <div class="fila-campo"><select id="rcProp" name="propietarioId"><option value="">Libre: es mío</option>${S.listar('personas').sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => `<option value="${x.id}" ${x.id === st.propietarioId ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select><button type="button" class="btn sm" id="rcNueva">${icon('mas')}Nueva</button></div>
      <div class="chips-sel" style="margin-top:8px">${Object.entries(I.CONDICIONES).map(([k, v]) => `<label><input type="radio" name="condicion" value="${k}" ${st.condicion === k ? 'checked' : ''}>${v}</label>`).join('')}</div>
      <div id="rcModWrap"><label>¿Cómo lo vas a vender?</label>
        <div class="chips-sel">${[['comision', 'Por comisión'], ['compra', 'Compra directa']].map(([k, v]) => `<label><input type="radio" name="modalidad" value="${k}" ${st.modalidad === k ? 'checked' : ''}>${v}</label>`).join('')}</div></div>
      <div class="f3"><div id="rcComWrap"><label for="rcCom">Tu comisión (%)</label><input id="rcCom" name="comisionPct" type="number" min="0" max="100" step="any" inputmode="decimal" value="${esc(st.comisionPct)}"></div>
        <div><label for="rcCat">Categoría</label><input id="rcCat" name="categoria" list="cats2" value="${esc(st.categoria)}" placeholder="Ej.: Ropa"><datalist id="cats2">${categorias().map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div><label for="rcFecha">Fecha de ingreso</label><input id="rcFecha" name="fecha" type="date" value="${esc(st.fecha)}"></div></div>
      <div id="rcMonWrap" class="f2"><div><label for="rcMon">Costo en</label><select id="rcMon" name="costoMoneda">${opciones({ COP: 'Pesos (COP)', USD: 'Dólares (USD)' }, st.costoMoneda)}</select></div>
        <div id="rcTrmWrap"><label for="rcTrm">TRM del día</label><div class="fila-campo"><input id="rcTrm" name="trm" type="number" min="0" step="any" inputmode="decimal" value="${esc(st.trm)}"><button type="button" class="btn sm" id="rcTrmHoy">Traer</button></div></div></div>
      <h3 style="margin:14px 0 6px">Artículos</h3>
      <div id="rcFilas"></div>
      <button type="button" class="btn sm" id="rcAdd">${icon('mas')}Otra fila</button>
      <p class="hint">Mismo nombre en varias filas con tallas distintas = un solo producto con sus tallas. Toca el cuadro de la cámara para ponerle foto.</p>
      <div class="hint" id="rcRes"></div>
      <div class="acciones"><button class="btn pri">${icon('check')}Guardar artículos</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div>
    </form>`, (box, cerrar) => {
    const f = q('#frec', box);
    const val = n => f.querySelector(`[name=${n}]:checked`)?.value;
    const leerCab = () => { const d = Object.fromEntries(new FormData(f)); Object.assign(st, { propietarioId: d.propietarioId, condicion: d.condicion, modalidad: d.modalidad || st.modalidad, comisionPct: d.comisionPct, categoria: d.categoria, fecha: d.fecha, costoMoneda: d.costoMoneda, trm: d.trm }); };
    const modalidad = () => (f.propietarioId.value ? val('modalidad') || 'comision' : 'propio');
    const pintarFilas = () => {
      const conCosto = modalidad() !== 'comision', usd = f.costoMoneda.value === 'USD', cc = conCosto ? ' con-costo' : '';
      q('#rcFilas', box).innerHTML = `<div class="rec-row rec-head${cc}"><span>Nombre</span><span>Talla</span><span>Cant.</span><span>Precio</span>${conCosto ? `<span>Costo${usd ? ' US$' : ''}</span>` : ''}<span>Foto</span><span></span></div>` + st.filas.map((r, i) => `<div class="rec-row${cc}">
        <input class="nom" data-r="${i}" data-k="nombre" value="${esc(r.nombre)}" placeholder="Nombre del artículo" aria-label="Nombre">
        <input data-r="${i}" data-k="talla" value="${esc(r.talla)}" placeholder="Talla" list="tallasRec" aria-label="Talla">
        <input data-r="${i}" data-k="cantidad" type="number" min="1" step="any" inputmode="decimal" value="${esc(r.cantidad)}" aria-label="Cantidad">
        <input data-r="${i}" data-k="precio" type="number" min="0" step="any" inputmode="decimal" value="${esc(r.precio)}" placeholder="Precio" aria-label="Precio de venta">
        ${conCosto ? `<input data-r="${i}" data-k="costo" type="number" min="0" step="any" inputmode="decimal" value="${esc(r.costo)}" placeholder="${usd ? 'US$' : 'Costo'}" aria-label="Costo">` : ''}
        <label class="foto-mini" aria-label="Foto">${r.fotoId ? `<img data-foto="${esc(r.fotoId)}" alt="" hidden>` : icon('caja')}<input type="file" accept="image/*" data-foto-r="${i}" hidden></label>
        <button type="button" class="btn sm dan" data-rdel="${i}" aria-label="Quitar fila">${icon('borrar')}</button></div>`).join('') + `<datalist id="tallasRec">${['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Única'].map(t => `<option value="${t}">`).join('')}</datalist>`;
      pintarMinis(q('#rcFilas', box));
      resumen();
    };
    const resumen = () => {
      const filas = st.filas.filter(r => r.nombre.trim()), mod = modalidad(), pct = num(f.comisionPct.value);
      const total = filas.reduce((s, r) => s + num(r.cantidad) * num(r.precio), 0);
      q('#rcRes', box).textContent = filas.length ? `${filas.length} fila(s), ${filas.reduce((s, r) => s + num(r.cantidad), 0)} und., ${money(total)} a precio de venta${mod === 'comision' ? ` · tu comisión ${money(total * pct / 100)}` : ''}.` : '';
    };
    const cabecera = () => {
      const mod = modalidad();
      q('#rcModWrap', box).hidden = !f.propietarioId.value;
      q('#rcComWrap', box).hidden = mod !== 'comision';
      q('#rcMonWrap', box).hidden = mod === 'comision';
      q('#rcTrmWrap', box).hidden = f.costoMoneda.value !== 'USD';
    };
    cabecera(); pintarFilas();
    f.addEventListener('change', e => { if (['propietarioId', 'modalidad', 'costoMoneda'].includes(e.target.name)) { cabecera(); pintarFilas(); } else resumen(); });
    f.addEventListener('input', e => { const t = e.target; if (t.dataset.r !== undefined) { st.filas[t.dataset.r][t.dataset.k] = t.value; resumen(); } if (t.name === 'comisionPct') resumen(); });
    q('#rcFilas', box).addEventListener('change', async e => {
      const i = e.target.dataset.fotoR; if (i === undefined) return;
      const file = e.target.files[0]; if (!file) return;
      try { st.filas[i].fotoId = await guardarFoto(file); pintarFilas(); } catch (err) { toast(err.message, true); }
    });
    q('#rcFilas', box).addEventListener('click', e => { const b = e.target.closest('[data-rdel]'); if (b) { st.filas.splice(+b.dataset.rdel, 1); if (!st.filas.length) st.filas.push(filaVacia()); pintarFilas(); } });
    q('#rcAdd', box).onclick = () => { st.filas.push({ ...filaVacia(), talla: '' }); pintarFilas(); q(`[data-r="${st.filas.length - 1}"][data-k="nombre"]`, box)?.focus(); };
    q('#rcNueva', box).onclick = () => { leerCab(); editarPersona(null, n => recibirDePropietario({ ...st, propietarioId: n.id }, despues)); };
    q('#rcTrmHoy', box).onclick = ev => conBoton(ev.currentTarget, async () => {
      try { f.trm.value = await trmDe(f.fecha.value || new Date().toISOString().slice(0, 10)); toast(`TRM: ${money(f.trm.value)}`); } catch (e) { toast(e.message + '. Escríbela a mano.', true); }
    });
    f.onsubmit = ev => {
      ev.preventDefault(); leerCab();
      const mod = modalidad(), usd = mod !== 'comision' && f.costoMoneda.value === 'USD', pct = num(f.comisionPct.value), trm = num(f.trm.value);
      const filas = st.filas.map(r => ({ ...r, nombre: r.nombre.trim(), talla: r.talla.trim(), cantidad: num(r.cantidad), precio: num(r.precio) })).filter(r => r.nombre);
      if (!filas.length) return toast('Escribe al menos un artículo', true);
      if (filas.some(r => !(r.cantidad > 0))) return toast('Revisa las cantidades', true);
      if (mod === 'comision' && !(pct >= 0 && pct <= 100)) return toast('La comisión debe estar entre 0 y 100 %', true);
      if (usd && filas.some(r => r.costo !== '') && !(trm > 0)) return toast('Escribe la TRM del día (o toca "Traer")', true);
      const grupos = new Map();
      for (const r of filas) { const k = r.nombre.toLowerCase(); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); }
      let n = 0;
      for (const rs of grupos.values()) {
        const r0 = rs[0], porTalla = rs.some(r => r.talla);
        const costoUnit = r => (mod === 'comision' || r.costo === '' ? '' : usd ? I.costoEnPesos({ costoMoneda: 'USD', costoUSD: num(r.costo), trm }) : num(r.costo));
        S.guardar('productos', {
          nombre: r0.nombre, referencia: '', codigoBarras: '', categoria: st.categoria.trim(), precio: r0.precio, costo: costoUnit(r0),
          condicion: st.condicion || 'usado', propietarioId: st.propietarioId || '', modalidad: mod, comisionPct: mod === 'comision' ? pct : 0,
          costoMoneda: usd ? 'USD' : 'COP', costoUSD: usd && r0.costo !== '' ? num(r0.costo) : '', trm: usd ? trm : '', porTalla,
          fotoId: rs.find(r => r.fotoId)?.fotoId || null,
          lotes: rs.map(r => ({ id: I.uidLote(), lote: '', talla: r.talla || (porTalla ? 'Única' : ''), vence: '', cantidad: r.cantidad, ingreso: st.fecha || new Date().toISOString().slice(0, 10), origen: 'recepcion' })),
        });
        n++;
      }
      cerrar(); toast(`${n} producto(s) registrados`); despues ? despues() : render();
    };
  }, { ancho: true });
}


// ---------- Bajas de inventario (v2.19) ----------
const puedeBaja = () => ['admin', 'socio'].includes(S.rol());
const quienSoy = () => S.syncCfg().nombre || (S.rol() === 'admin' ? (aj().prestamistaNombre || 'Administradora') : S.syncCfg().session?.email) || '';

/** Dar de baja unidades de un producto: uso personal, regalo, dañado/vencido o pérdida. Sale de bodega por lotes (vence primero, sale primero). */
export function dialogoBaja(productoId, despues) {
  const prod = S.obtener('productos', productoId), info = infoInventario()[productoId];
  if (!prod || !info) return toast('No se encontró el producto', true);
  if (I.esComision(prod)) return toast('Es mercancía de un propietario: regístrala como venta directa para liquidarle', true);
  const tallas = I.tallasDisponibles(info), costoU = Number(I.costoEnPesos(prod)) || 0;
  modal(`<h2>Dar de baja</h2>
    <p class="muted" style="margin-top:-6px">${esc(prod.nombre)} · ${info.disponible} disponible(s) en bodega. Sale del inventario sin venderse y queda en el historial.</p>
    <form id="fbaja" novalidate>
      <label>Motivo</label>
      <div class="opciones">${Object.entries(I.MOTIVOS_BAJA).map(([k, v], i) => `<label class="opcion"><input type="radio" name="motivo" value="${k}" ${i === 0 ? 'checked' : ''}><span><b>${v}</b></span></label>`).join('')}</div>
      <div id="bjPara" hidden><label for="bjQuien">¿A quién se lo regalas? <span class="muted">(opcional)</span></label><input id="bjQuien" name="para" placeholder="Ej.: mi mamá"></div>
      ${tallas.length > 1 || (tallas[0] && tallas[0].talla) ? `<label for="bjTalla">Talla</label><select id="bjTalla" name="talla">${tallas.map(t => `<option value="${esc(t.talla)}">${esc(t.talla || 'Sin talla')} (${t.disponible})</option>`).join('')}</select>` : ''}
      <label for="bjCant">Cantidad</label><input id="bjCant" name="cantidad" type="number" inputmode="numeric" min="1" step="1" value="1">
      <label for="bjFecha">Fecha</label><input id="bjFecha" name="fecha" type="date" value="${new Date().toLocaleDateString('en-CA')}">
      <label for="bjNota">Nota <span class="muted">(opcional)</span></label><input id="bjNota" name="nota">
      <p class="hint" id="bjValor"></p>
      <div class="acciones"><button class="btn pri" id="bjOk">${icon('check')}Dar de baja</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div>
    </form>`, (box, cerrar) => {
    const f = q('#fbaja', box);
    const act = () => {
      q('#bjPara', box).hidden = f.motivo.value !== 'regalo';
      const n = Math.max(0, Math.floor(num(f.cantidad.value)));
      q('#bjValor', box).innerHTML = costoU ? `Valor a costo: <b>${money(n * costoU)}</b> (${money(costoU)} c/u).` : 'Este producto no tiene costo registrado: la baja queda con valor $0.';
    };
    f.addEventListener('input', act); f.addEventListener('change', act); act();
    f.onsubmit = ev => {
      ev.preventDefault();
      const n = Math.floor(num(f.cantidad.value));
      if (!(n > 0)) return toast('Escribe cuántas unidades', true);
      const talla = f.talla ? f.talla.value : null;
      const fres = infoInventario()[productoId]; // recalcular por si algo cambió
      const { filas, faltante } = I.filasBaja(fres, n, talla);
      if (faltante > 0) return toast(`Solo hay ${n - faltante} disponible(s)${talla ? ' en esa talla' : ''} en bodega`, true);
      const creado = new Date().toISOString(), actual = S.obtener('productos', productoId), grupo = 'bg' + Math.random().toString(36).slice(2, 10);
      const nuevas = filas.map(x => ({ id: 'bj' + Math.random().toString(36).slice(2, 10), grupo, fecha: f.fecha.value || creado.slice(0, 10), creado, motivo: f.motivo.value, para: f.motivo.value === 'regalo' ? f.para.value.trim() : '',
        nota: f.nota.value.trim(), loteId: x.loteId, lote: x.lote || '', talla: x.talla || '', cantidad: x.cantidad, costoUnit: costoU, por: quienSoy() }));
      S.guardar('productos', { ...actual, bajas: [...(actual.bajas || []), ...nuevas] });
      cerrar(); toast(`${n} unidad(es) dadas de baja: ${I.MOTIVOS_BAJA[f.motivo.value].toLowerCase()}`);
      despues ? despues() : render();
    };
  });
}

/** Historial de bajas con totales por motivo y opción de deshacer. */
export function historialBajas(repintar) {
  const pintarH = () => {
    const filasB = I.bajasEntre(S.listar('productos'), '0000-01-01', '9999-12-31', { incluirDeshechas: true });
    // una baja de varias unidades puede salir de varios lotes: se muestra y se deshace como una sola
    const porGrupo = new Map();
    for (const b of filasB) { const k = b.producto.id + '|' + (b.grupo || b.id); const g = porGrupo.get(k); if (g) { g.cantidad += Number(b.cantidad || 0); g.valor += b.valor; } else porGrupo.set(k, { ...b, clave: k, cantidad: Number(b.cantidad || 0) }); }
    const todas = [...porGrupo.values()];
    const vig = todas.filter(b => !b.deshecha), r = I.resumenBajas(vig);
    return `<h2>Bajas de inventario</h2>
      <p class="muted" style="margin-top:-6px">Mercancía que salió sin venderse. Para dar de baja, abre el producto y toca "Dar de baja".</p>
      ${vig.length ? `<div class="mosaico" style="margin-top:0">${Object.entries(I.MOTIVOS_BAJA).filter(([k]) => r.porMotivo[k]).map(([k, v]) => `<div class="tile t-lav"><div class="et">${v}</div><div class="val">${money(r.porMotivo[k].valor)}</div><small>${r.porMotivo[k].unidades} und. a costo</small></div>`).join('')}</div>` : ''}
      <div class="lista" style="box-shadow:none;padding:0">${todas.length ? todas.map(b => `<div class="fila${b.deshecha ? ' tachada' : ''}"><div class="cuerpo"><div class="t1">${esc(b.producto.nombre)} · ${b.cantidad} und.${b.talla ? ' · talla ' + esc(b.talla) : ''}</div>
        <div class="t2">${F(b.fecha)} · ${I.MOTIVOS_BAJA[b.motivo] || esc(b.motivo)}${b.para ? ' para ' + esc(b.para) : ''}${b.por ? ' · ' + esc(b.por) : ''} · ${money(b.valor)}${b.nota ? '<br>' + esc(b.nota) : ''}${b.deshecha ? '<br><b>Deshecha</b>' : ''}</div></div>
        ${!b.deshecha && puedeBaja() ? `<button class="btn sm ghost" data-deshacer="${esc(b.clave)}">Deshacer</button>` : ''}</div>`).join('') : '<div class="fila"><div class="cuerpo t2">Todavía no hay bajas.</div></div>'}</div>
      <div class="acciones"><button class="btn ghost" data-cerrar>Cerrar</button></div>`;
  };
  modal(pintarH(), function enlazar(box) {
    qa('[data-deshacer]', box).forEach(btn => (btn.onclick = async () => {
      const [pid, bid] = btn.dataset.deshacer.split('|');
      if (!(await confirmar('Las unidades vuelven a la bodega y la baja queda marcada como deshecha.', 'Deshacer baja'))) return historialBajas(repintar);
      const pr = S.obtener('productos', pid);
      S.guardar('productos', { ...pr, bajas: (pr.bajas || []).map(b => ((b.grupo || b.id) === bid ? { ...b, deshecha: true, deshechaEl: new Date().toISOString(), deshechaPor: quienSoy() } : b)) });
      toast('Baja deshecha: las unidades volvieron a la bodega');
      historialBajas(repintar); repintar?.();
    }));
  });
}

// ---------- Precio para varios productos a la vez (v2.20) ----------
/** Un mismo precio de venta para todos los productos marcados. Queda fijo (deja de ajustarse con el % automático). */
function dialogoPrecioGrupo(ids, despues) {
  const prods = ids.map(id => S.obtener('productos', id)).filter(Boolean);
  const nombres = prods.slice(0, 6).map(p => esc(p.nombre)).join(', ') + (prods.length > 6 ? ` y ${prods.length - 6} más` : '');
  modal(`<h2>Poner precio a ${prods.length} producto(s)</h2>
    <p class="muted" style="margin-top:-6px">${nombres}</p>
    <form id="fpg" novalidate>
      <label for="pgPrecio">Precio de venta para todos</label><input id="pgPrecio" type="number" inputmode="decimal" min="0" step="any" placeholder="Ej.: 35000">
      <p class="hint" id="pgAviso">Queda fijo: deja de ajustarse con el % automático, igual que cuando lo cambias a mano.</p>
      <div class="acciones"><button class="btn pri" id="pgOk">${icon('check')}Poner precio</button><button type="button" class="btn ghost" data-cerrar>Volver</button></div></form>`, (box, cerrar) => {
    const inp = q('#pgPrecio', box);
    inp.oninput = () => {
      const v = num(inp.value), bajo = v > 0 ? prods.filter(p => Number(I.costoEnPesos(p)) > 0 && v < Number(I.costoEnPesos(p))) : [];
      q('#pgAviso', box).innerHTML = (bajo.length ? `<b>Ojo:</b> ${bajo.length} quedarían por debajo de su costo (${bajo.slice(0, 3).map(p => esc(p.nombre)).join(', ')}${bajo.length > 3 ? '…' : ''}). ` : '') + 'Queda fijo: deja de ajustarse con el % automático, igual que cuando lo cambias a mano.';
    };
    setTimeout(() => inp.focus(), 50);
    q('#fpg', box).onsubmit = ev => {
      ev.preventDefault();
      const v = num(inp.value);
      if (!(v > 0)) return toast('Escribe el precio', true);
      S.guardarLote('productos', prods.map(p => ({ ...S.obtener('productos', p.id), precio: v, precioAuto: false })));
      cerrar(); toast(`Precio ${money(v)} puesto a ${prods.length} producto(s)`);
      despues?.();
    };
  });
}
