// Informes: cartera y flujo de caja esperado, y ventas (directas y en consignación).
import * as C from './calc.js';
import * as S from './store.js';
import { icon } from './ui.js';
import { generarInformePDF, generarInformeVentasPDF, pdfBase64 } from './pdf.js';
import { informeVentas, rangoPeriodo, PERIODOS_VENTAS } from './informe-ventas.js';
import { enviarCorreo, plantilla } from './email.js';
import { verPorVencer, diasAlerta } from './inventario-ui.js';
import { infoInventario } from './excel.js';
import { porVencer, valorBodega, bajasEntre, resumenBajas, MOTIVOS_BAJA } from './inventario.js';
import { $app, esc, q, aj, dec, money, F, mesTexto, persona, abonosDe, scoreDe, chipScore, chip, conBoton, toast, modal } from './comun.js';

const compacto = v => '$' + new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 }).format(v);

function datosInforme(meses) {
  const items = S.listar('prestamos').map(p => ({ prestamo: p, abonos: abonosDe(p.id), nombre: persona(p.personaId).nombre }));
  const flujo = C.flujoProyectado(items, C.hoyISO(), meses, dec());
  const ests = items.map(x => ({ ...x, e: C.estadoCuenta(x.prestamo, x.abonos, C.hoyISO(), dec()) }));
  const activos = ests.filter(x => x.e.estado !== 'pagado');
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const resumen = [['Por cobrar hoy (total para saldar)', sum(activos, x => x.e.totalParaSaldar)], ['Capital por recuperar', sum(activos, x => x.e.capital)],
    ['Vencido o en mora', flujo.totalVencido], [`Cobros esperados próximos ${meses} meses`, flujo.totalProyectado], [`Ganancia esperada próximos ${meses} meses (intereses + administración)`, flujo.totalGanancia], [`Intereses por cobrar próximos ${meses} meses`, flujo.totalInteres], [`Administración por cobrar próximos ${meses} meses`, flujo.totalAdmin], ['Intereses ya cobrados', sum(ests, x => x.e.interesPagado)], ['Administración ya cobrada', sum(ests, x => x.e.adminPagado)], ['Intereses de mora cobrados', sum(ests, x => x.e.moraPagada)]];
  return { flujo, resumen, activos };
}

let pestana = 'cartera', periodoVentas = 'mes';
const tabsInforme = () => `<div class="tabs" role="tablist">${[['cartera', 'Cartera y flujo'], ['ventas', 'Ventas']].map(([k, v]) => `<button data-tabinf="${k}" class="${pestana === k ? 'on' : ''}" role="tab">${v}</button>`).join('')}</div>`;
const enlazarTabs = repintar => $app.querySelectorAll('[data-tabinf]').forEach(b => (b.onclick = () => { pestana = b.dataset.tabinf; repintar(); }));

export function vistaInformes() {
  let meses = 6;
  const pintar = () => {
    if (pestana === 'ventas') return vistaVentas(pintar);
    const { flujo, resumen } = datosInforme(meses);
    const max = Math.max(1, ...flujo.meses.map(m => m.valor));
    $app.innerHTML = `<div class="cabecera"><div><h1>Informes</h1><p>Flujo de caja esperado según los planes de pago, y quién no está al día.</p></div></div>
      ${tabsInforme()}
      <div class="acciones" style="margin-top:0"><button class="btn pri" id="enviar">${icon('correo')}Enviarme por correo</button><button class="btn" id="pdf">${icon('pdf')}Descargar PDF</button>
        <select id="meses" style="width:auto">${[3, 6, 12].map(n => `<option value="${n}" ${n === meses ? 'selected' : ''}>Próximos ${n} meses</option>`).join('')}</select></div>
      <div class="mosaico">${resumen.slice(0, 4).map(([k, v], i) => `<div class="tile ${['t-lav', 't-cielo', 't-rosa', 't-menta'][i]}"><div class="et">${esc(k)}</div><div class="val">${money(v)}</div></div>`).join('')}</div>
      <h2>Ganancia esperada</h2>
      <div class="mosaico" style="margin-top:0">
        <div class="tile t-menta"><div class="et">${icon('dinero')}Ganancia esperada</div><div class="val">${money(flujo.totalGanancia)}</div><small>Próximos ${meses} meses</small></div>
        <div class="tile t-lav"><div class="et">Por intereses</div><div class="val">${money(flujo.totalInteres)}</div><small>Ya cobrados: ${money(resumen.find(r => r[0] === 'Intereses ya cobrados')[1])}</small></div>
        <div class="tile t-cielo"><div class="et">Por administración</div><div class="val">${money(flujo.totalAdmin)}</div><small>Ya cobrada: ${money(resumen.find(r => r[0] === 'Administración ya cobrada')[1])}</small></div>
        <div class="tile t-durazno"><div class="et">Capital que regresa</div><div class="val">${money(flujo.totalCapital)}</div><small>No es ganancia</small></div>
      </div>
      <h2>Flujo de caja esperado</h2>
      <div class="panel"><div class="barras">${flujo.meses.map(m => `<button class="barra-mes" data-mes="${m.mes}" title="${esc(mesTexto(m.mes))}"><span class="v">${m.valor ? compacto(m.valor) : ''}</span><span class="b" style="height:${Math.max(2, (m.valor / max) * 100)}%"></span><span class="m">${esc(mesTexto(m.mes).split(' ')[0].slice(0, 3))}</span></button>`).join('')}</div>
        <div class="tabla" style="margin-top:12px"><table><thead><tr><th>Mes</th><th class="num">Cobros esperados</th><th class="num">Capital</th><th class="num">Intereses</th><th class="num">Administración</th><th class="num">Ganancia</th><th class="num">Cuotas</th></tr></thead><tbody>
        ${flujo.meses.map(m => `<tr data-mes="${m.mes}" style="cursor:pointer"><td>${esc(mesTexto(m.mes))}</td><td class="num"><b>${money(m.valor)}</b></td><td class="num">${money(m.capital)}</td><td class="num">${money(m.interes)}</td><td class="num">${money(m.admin)}</td><td class="num"><b>${money(m.ganancia)}</b></td><td class="num">${m.detalle.length}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td><td class="num">${money(flujo.totalProyectado)}</td><td class="num">${money(flujo.totalCapital)}</td><td class="num">${money(flujo.totalInteres)}</td><td class="num">${money(flujo.totalAdmin)}</td><td class="num">${money(flujo.totalGanancia)}</td><td class="num">${flujo.meses.reduce((s, m) => s + m.detalle.length, 0)}</td></tr></tfoot></table></div>
        <p class="hint">Toca un mes para ver el detalle. No incluye lo que ya está vencido (abajo) ni préstamos sin fecha límite. La ganancia es lo que se espera cobrar por intereses y administración si todos pagan en la fecha; no incluye la mora ni la ganancia por precio de las ventas.</p></div>
      <h2>Personas que no están al día (${flujo.vencidos.length})</h2>
      ${flujo.vencidos.length ? `<div class="lista">${flujo.vencidos.map(v => `<a class="fila" href="#/prestamo/${v.prestamo.id}"><div class="cuerpo"><div class="t1">${esc(v.nombre)} <span class="muted">${esc(v.prestamo.codigo)}</span></div><div class="t2">${chip(v.estado)} ${chipScore(scoreDe(v.prestamo.personaId))} ${v.desde ? 'desde ' + F(v.desde) : ''}</div></div><div class="lado">${money(v.valor)}<small>vencido</small></div></a>`).join('')}</div>`
        : '<div class="lista"><div class="fila"><div class="cuerpo t2">Todos están al día.</div></div></div>'}
      ${S.listar('productos').length ? (() => { const pv = porVencer(infoInventario(), diasAlerta()); return `<h2>Mercancía por vencer (${diasAlerta()} días)</h2><div class="lista"><button class="fila fila-btn" id="pvInf"><div class="cuerpo"><div class="t1">${pv.length} lote(s)</div><div class="t2">${pv.filter(x => x.donde === 'consignacion').length} en consignación · ${pv.filter(x => x.donde === 'bodega').length} en bodega</div></div><div class="lado">Ver</div></button></div>`; })() : ''}`;
    q('#pvInf')?.addEventListener('click', verPorVencer);
    enlazarTabs(pintar);
    q('#meses').onchange = e => { meses = +e.target.value; pintar(); };
    $app.querySelectorAll('[data-mes]').forEach(el => (el.onclick = () => {
      const m = flujo.meses.find(x => x.mes === el.dataset.mes);
      modal(`<h2>${esc(mesTexto(m.mes))}</h2>${m.detalle.length ? `<div class="lista" style="box-shadow:none;padding:0">${m.detalle.map(d => `<a class="fila" href="#/prestamo/${d.prestamo.id}"><div class="cuerpo"><div class="t1">${esc(d.nombre)}</div><div class="t2">${F(d.fecha)} · ${esc(d.prestamo.codigo)}<br>Capital ${money(d.capital)} · Intereses ${money(d.interes)} · Admin. ${money(d.admin)}</div></div><div class="lado">${money(d.valor)}<small>ganancia ${money(d.interes + d.admin)}</small></div></a>`).join('')}</div>
        <div class="desglose" style="margin-top:10px"><div>Intereses<b>${money(m.interes)}</b></div><div>Administración<b>${money(m.admin)}</b></div><div>Ganancia del mes<b>${money(m.ganancia)}</b></div></div>` : '<p class="muted">Sin cobros este mes.</p>'}<div class="acciones"><button class="btn ghost" data-cerrar>Cerrar</button></div>`);
    }));
    const pdf = async () => {
      const personas = [...new Set(flujo.vencidos.map(v => v.prestamo.personaId))].map(id => { const s = scoreDe(id); return { nombre: persona(id).nombre, score: s.puntaje == null ? 'Sin historial' : `${s.puntaje} ${s.etiqueta}` }; });
      return generarInformePDF({ flujo, resumen, personas, ajustes: aj() });
    };
    q('#pdf').onclick = ev => conBoton(ev.currentTarget, async () => (await pdf()).save(`Informe_cartera_${C.hoyISO()}.pdf`));
    q('#enviar').onclick = ev => conBoton(ev.currentTarget, async () => {
      const a = aj(), para = a.correoInformes || a.copiaOculta || a.prestamistaEmail;
      if (!para) throw new Error('Escribe tu correo para informes en Ajustes > Correo.');
      const doc = await pdf();
      const html = plantilla({ titulo: 'Informe de cartera y flujo de caja', saludo: 'Hola,', parrafos: [`Informe con corte al ${F(C.hoyISO())}. El detalle está en el PDF adjunto.`], filas: resumen.map(([k, v]) => [k, money(v)]), aj: a });
      await enviarCorreo({ to: para, asunto: `Informe de cartera · ${F(C.hoyISO())}`, html, text: resumen.map(([k, v]) => `${k}: ${money(v)}`).join('\n'), pdfBase64: pdfBase64(doc), filename: `Informe_cartera_${C.hoyISO()}.pdf` }, a);
      toast(`Informe enviado a ${para}`);
    });
  };
  pintar();
}

// ---------- Ventas ----------
function datosVentas() {
  return informeVentas(S.listar('prestamos'), abonosDe, id => persona(id).nombre, rangoPeriodo(periodoVentas), C.hoyISO(), dec());
}
const tituloPeriodo = r => `${PERIODOS_VENTAS[periodoVentas]} (${F(r.desde === '0000-01-01' ? (S.listar('prestamos').map(p => p.fecha).sort()[0] || r.hasta) : r.desde)} al ${F(r.hasta)})`;

function vistaVentas(repintar) {
  const r = datosVentas(), h = r.hoy, pct = v => (v == null ? 'sin costo' : `${String(v).replace('.', ',')} % de margen`);
  const maxMes = Math.max(1, ...r.porMes.map(m => m.total));
  $app.innerHTML = `<div class="cabecera"><div><h1>Informes</h1><p>Ventas directas y en consignación: cuánto se vendió, cuánto ganaste y qué está por cobrar.</p></div></div>
    ${tabsInforme()}
    <div class="acciones" style="margin-top:0"><button class="btn pri" id="vEnviar">${icon('correo')}Enviarme por correo</button><button class="btn" id="vPdf">${icon('pdf')}Descargar PDF</button>
      <select id="vPeriodo" style="width:auto" aria-label="Periodo">${Object.entries(PERIODOS_VENTAS).map(([k, v]) => `<option value="${k}" ${k === periodoVentas ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <p class="muted" style="margin:4px 0 0">${esc(tituloPeriodo(r))}</p>
    <div class="mosaico">
      <div class="tile t-lav"><div class="et">${icon('dinero')}Total vendido</div><div class="val">${money(r.total.valor)}</div><small>${r.total.unidades} unidades</small></div>
      <div class="tile t-menta"><div class="et">Ganancia en productos</div><div class="val">${money(r.total.ganancia)}</div><small>${pct(r.margen)}</small></div>
      <div class="tile t-cielo"><div class="et">Ventas directas</div><div class="val">${money(r.directas.valor)}</div><small>${r.directas.documentos} venta(s) · ganancia ${money(r.directas.ganancia)}</small></div>
      <div class="tile t-durazno"><div class="et">Vendido en consignación</div><div class="val">${money(r.consignacion.valor)}</div><small>Pagado por consignatarios · ganancia ${money(r.consignacion.ganancia)}</small></div>
    </div>
    ${r.total.sinCosto ? `<p class="hint">${money(r.total.sinCosto)} se vendieron en productos sin costo registrado: no se incluyen en la ganancia. Registra el costo en el inventario para verla completa.</p>` : ''}
    <h2>Cómo está hoy</h2>
    <div class="mosaico" style="margin-top:0">
      <div class="tile t-rosa"><div class="et">Por cobrar de ventas directas</div><div class="val">${money(h.porCobrarVentas)}</div><small>${h.vencidoVentas ? `Vencido ${money(h.vencidoVentas)}` : 'Nada vencido'}</small></div>
      <div class="tile t-rosa"><div class="et">Por cobrar de consignaciones</div><div class="val">${money(h.porCobrarConsig)}</div><small>${h.vencidoConsig ? `Vencido ${money(h.vencidoConsig)}` : 'Nada vencido'}</small></div>
      ${(() => { const vb = valorBodega(infoInventario()); return vb.productos ? `<div class="tile t-cielo"><div class="et">Mercancía en bodega</div><div class="val">${money(vb.precio)}</div><small>A precio de venta · ${vb.unidades} und. · a costo ${money(vb.costo)}${vb.sinCosto || vb.sinPrecio ? `<br>Incompleto: ${vb.sinCosto} sin costo, ${vb.sinPrecio} sin precio` : ''}</small></div>` : ''; })()}
      <div class="tile t-lav"><div class="et">Mercancía en consignación</div><div class="val">${money(h.consigValor)}</div><small>${h.consigUnidades} und. · costo ${money(h.consigCosto)}</small></div>
      <div class="tile t-menta"><div class="et">Recaudado en el periodo</div><div class="val">${money(h.recaudadoVentas + h.recaudadoConsig)}</div><small>Directas ${money(h.recaudadoVentas)} · consignación ${money(h.recaudadoConsig)}</small></div>
    </div>
    <h2>Ventas por mes</h2>
    ${r.porMes.length ? `<div class="panel"><div class="barras">${r.porMes.slice(-12).map(m => `<div class="barra-mes" title="${esc(mesTexto(m.mes))}"><span class="v">${compacto(m.total)}</span><span class="b" style="height:${Math.max(2, (m.total / maxMes) * 100)}%"></span><span class="m">${esc(mesTexto(m.mes).split(' ')[0].slice(0, 3))}</span></div>`).join('')}</div>
      <div class="tabla" style="margin-top:12px"><table><thead><tr><th>Mes</th><th class="num">Directas</th><th class="num">Consignación</th><th class="num">Total</th><th class="num">Costo</th><th class="num">Ganancia</th></tr></thead><tbody>
      ${r.porMes.map(m => `<tr><td>${esc(mesTexto(m.mes))}</td><td class="num">${money(m.directas)}</td><td class="num">${money(m.consignacion)}</td><td class="num"><b>${money(m.total)}</b></td><td class="num">${money(m.costo)}</td><td class="num"><b>${money(m.ganancia)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${money(r.directas.valor)}</td><td class="num">${money(r.consignacion.valor)}</td><td class="num">${money(r.total.valor)}</td><td class="num">${money(r.total.costo)}</td><td class="num">${money(r.total.ganancia)}</td></tr></tfoot></table></div></div>`
      : '<div class="lista"><div class="fila"><div class="cuerpo t2">No hay ventas en este periodo.</div></div></div>'}
    ${r.productos.length ? `<h2>Productos más vendidos</h2><div class="panel"><div class="tabla"><table><thead><tr><th>Producto</th><th class="num">Unidades</th><th class="num">Vendido</th><th class="num">Ganancia</th></tr></thead><tbody>
      ${r.productos.slice(0, 10).map(x => `<tr><td>${esc(x.nombre)}</td><td class="num">${x.unidades}</td><td class="num">${money(x.valor)}</td><td class="num">${x.sinCosto === x.valor ? '<span class="muted">sin costo</span>' : money(x.ganancia)}</td></tr>`).join('')}</tbody></table></div>
      ${r.productos.length > 10 ? `<p class="hint">Se muestran los 10 primeros de ${r.productos.length}. El PDF trae la lista completa.</p>` : ''}</div>` : ''}
    ${(() => { const bj = bajasEntre(S.listar('productos'), r.desde, r.hasta), rb = resumenBajas(bj); return bj.length ? `<h2>Bajas de inventario</h2>
      <div class="panel"><div class="tabla"><table><thead><tr><th>Motivo</th><th class="num">Unidades</th><th class="num">Valor a costo</th></tr></thead><tbody>
      ${Object.entries(MOTIVOS_BAJA).filter(([k]) => rb.porMotivo[k]).map(([k, v]) => `<tr><td>${v}</td><td class="num">${rb.porMotivo[k].unidades}</td><td class="num">${money(rb.porMotivo[k].valor)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${rb.unidades}</td><td class="num">${money(rb.valor)}</td></tr></tfoot></table></div>
      <p class="hint" style="margin:8px 0 0">Mercancía que salió sin venderse (uso personal, regalos, daños y pérdidas). No cuenta como venta ni resta de la ganancia de ventas.${rb.sinCosto ? ` ${rb.sinCosto} und. no tenían costo registrado.` : ''}</p></div>` : ''; })()}
    ${r.personas.length ? `<h2>Por cliente y consignatario</h2><div class="lista">${r.personas.map(x => `<div class="fila"><div class="cuerpo"><div class="t1">${esc(x.nombre)}</div>
      <div class="t2">${[x.directas ? `Compró ${money(x.directas)}` : '', x.consignacion ? `Vendió en consignación ${money(x.consignacion)}` : '', x.enConsignacion ? `Tiene en consignación ${money(x.enConsignacion)}` : ''].filter(Boolean).join(' · ') || 'Sin ventas en el periodo'}</div></div>
      <div class="lado">${money(x.porCobrar)}<small>por cobrar</small></div></div>`).join('')}</div>` : ''}
    <p class="hint">Ventas directas: cuentan en la fecha de la venta, ya descontadas las devoluciones y el descuento. Consignación: cuenta lo que el consignatario pagó como vendido, en la fecha de ese pago. La ganancia es precio menos costo del producto; los intereses de las ventas a cuotas están en "Cartera y flujo".</p>`;
  enlazarTabs(repintar);
  q('#vPeriodo').onchange = e => { periodoVentas = e.target.value; repintar(); };
  const pdf = () => generarInformeVentasPDF({ inf: r, periodo: tituloPeriodo(r), ajustes: aj() });
  q('#vPdf').onclick = ev => conBoton(ev.currentTarget, async () => (await pdf()).save(`Informe_ventas_${C.hoyISO()}.pdf`));
  q('#vEnviar').onclick = ev => conBoton(ev.currentTarget, async () => {
    const a = aj(), para = a.correoInformes || a.copiaOculta || a.prestamistaEmail;
    if (!para) throw new Error('Escribe tu correo para informes en Ajustes > Correo.');
    const doc = await pdf();
    const filas = [['Total vendido', money(r.total.valor)], ['Ganancia en productos', money(r.total.ganancia)], ['Ventas directas', money(r.directas.valor)], ['Vendido en consignación', money(r.consignacion.valor)],
      ['Por cobrar de ventas directas', money(h.porCobrarVentas)], ['Por cobrar de consignaciones', money(h.porCobrarConsig)], ['Mercancía en consignación', money(h.consigValor)]];
    const html = plantilla({ titulo: 'Informe de ventas', saludo: 'Hola,', parrafos: [`Periodo: ${tituloPeriodo(r)}. El detalle está en el PDF adjunto.`], filas });
    await enviarCorreo({ to: para, asunto: `Informe de ventas · ${PERIODOS_VENTAS[periodoVentas]}`, html, text: filas.map(([k, v]) => `${k}: ${v}`).join('\n'), pdfBase64: pdfBase64(doc), filename: `Informe_ventas_${C.hoyISO()}.pdf` });
    toast(`Informe enviado a ${para}`);
  });
}
