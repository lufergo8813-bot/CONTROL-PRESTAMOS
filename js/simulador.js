// Simulador de préstamos (v2.22): sin cliente. Hasta 3 opciones para comparar, ganancia total y desglosada,
// costo total real (interés + administración) frente a la usura, referencia informativa de la tasa de
// consumo de bajo monto (la que usa Nu en su Préstamo Ligero), compartir por WhatsApp y convertir en préstamo.
import * as C from './calc.js';
import * as Cont from './continuidad.js';
import { $app, esc, q, qa, aj, dec, money, F, num, toast, opciones, usuraVigente, usuraBajoMonto, mesTexto } from './comun.js';
import { icon } from './ui.js';

const LETRAS = ['A', 'B', 'C'];
/** Tasa mensual máxima legal, redondeada hacia abajo a 2 decimales (para no pasarse por redondeo). */
const maxLegal = () => Math.floor((usuraVigente().mensual || 0) * 100) / 100;
const cuotaDe = r => r.cr.filas[0]?.cuota ?? 0; // cuota completa (capital + interés + administración)
const PLANES_SIM = { cuotas_iguales: C.TIPOS_PLAN.cuotas_iguales, interes_periodico: C.TIPOS_PLAN.interes_periodico, pago_unico: C.TIPOS_PLAN.pago_unico };
const PERIODOS_SIM = Object.fromEntries(Object.entries(C.PERIODOS).filter(([k]) => k !== 'dias').map(([k, v]) => [k, v.label]));

function opcionNueva(base) {
  const hoy = C.hoyISO();
  return base ? structuredClone(base) : {
    monto: 0, interes: { tipo: 'mensual', tasa: maxLegal() }, admin: { tipo: 'ninguno', valor: 0 },
    plan: { tipo: 'cuotas_iguales', numCuotas: 6, periodo: 'mensual', diasPeriodo: 30, fechaPrimeraCuota: C.addMonths(hoy, 1), fechaPago: C.addMonths(hoy, 6), cuotas: [] },
  };
}

/** Tasa efectiva anual del costo total (interés + administración) que paga el deudor: TIR de las cuotas. */
export function costoEfectivoAnual(monto, fecha, filas) {
  if (!(monto > 0) || !filas.length) return 0;
  const flujos = filas.map(f => ({ v: Number(f.cuota || 0), t: C.mesesEntre(fecha, f.fecha) })); // misma convención de meses que el cálculo de intereses
  const vp = r => flujos.reduce((s, x) => s + x.v / Math.pow(1 + r, Math.max(x.t, 0)), 0) - monto;
  if (vp(0) <= 0) return 0;
  let lo = 0, hi = 1;
  while (vp(hi) > 0 && hi < 64) hi *= 2;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; vp(m) > 0 ? (lo = m) : (hi = m); }
  return (Math.pow(1 + (lo + hi) / 2, 12) - 1) * 100;
}

/** Todo lo que se muestra de una opción. */
export function calcularOpcion(o, fecha = C.hoyISO()) {
  const prestamo = { ...o, fecha, monto: Number(o.monto || 0), mora: { activa: true } };
  if (prestamo.plan.tipo === 'pago_unico') prestamo.plan = { ...prestamo.plan, fechaPago: prestamo.plan.fechaPago || C.addMonths(fecha, 6) };
  const cr = C.generarCronograma(prestamo, dec());
  const ultima = cr.filas.at(-1)?.fecha || fecha;
  const meses = Math.max(C.mesesEntre(fecha, ultima), 1 / 30);
  const total = cr.filas.reduce((s, f) => s + f.cuota, 0);
  const cea = costoEfectivoAnual(prestamo.monto, fecha, cr.filas);
  // referencia: mismo monto, plan y fechas a la tasa de bajo monto, sin administración
  const bm = usuraBajoMonto(fecha);
  const crRef = bm.ea ? C.generarCronograma({ ...prestamo, interes: { tipo: 'anual_ea', tasa: bm.ea }, admin: { tipo: 'ninguno', valor: 0 } }, dec()) : null;
  return {
    prestamo, cr, total, meses, cea,
    ganancia: cr.ganancia, interes: cr.totales.interes, admin: cr.totales.admin,
    rentabilidad: prestamo.monto ? (cr.ganancia / prestamo.monto) * 100 : 0,
    porMes: cr.ganancia / meses,
    excede: usuraVigente().ea ? cea > usuraVigente().ea + 0.05 : false,
    ref: crRef ? { ea: bm.ea, mensual: bm.mensual, mes: bm.mes, cuota: crRef.filas[0]?.cuota ?? 0, intereses: crRef.totales.interes,
      total: crRef.filas.reduce((s, f) => s + f.cuota, 0), ganancia: crRef.ganancia } : null,
  };
}

export function textoSimulacion(r, nombre = '') {
  const p = r.prestamo, f = r.cr.filas;
  const plan = p.plan.tipo === 'pago_unico' ? `un solo pago de ${money(f[0]?.cuota || 0)} el ${F(f[0]?.fecha)}`
    : p.plan.tipo === 'interes_periodico' ? `${f.length} pagos ${PERIODOS_SIM[p.plan.periodo]?.toLowerCase() || ''}es de ${money(f[0]?.cuota || 0)} y el último de ${money(f.at(-1)?.cuota || 0)}`
    : `${f.length} cuotas ${(PERIODOS_SIM[p.plan.periodo] || '').toLowerCase()}es de ${money(f[0]?.cuota ?? 0)}`;
  return [
    `Hola${nombre ? ' ' + nombre : ''}, esta es la simulación de tu préstamo:`,
    '',
    `• Monto: ${money(p.monto)}`,
    `• Forma de pago: ${plan}`,
    `• Primer pago: ${F(f[0]?.fecha)} · Último pago: ${F(f.at(-1)?.fecha)}`,
    `• Total a pagar: ${money(r.total)}`,
    '',
    f.length > 1 && f.length <= 24 ? 'Fechas de pago:\n' + f.map(x => `${x.n}. ${F(x.fecha)}: ${money(x.cuota)}`).join('\n') + '\n' : '',
    'Es una simulación: los valores finales se confirman al firmar.',
  ].filter(x => x !== '').join('\n');
}

export function vistaSimulador() {
  let estado = { opciones: [opcionNueva()], activo: 0 };
  const ret = Cont.borrador('simulador', () => estado, { el: () => document.getElementById('fsim') });
  if (ret?.opciones?.length) estado = { opciones: ret.opciones.slice(0, 3), activo: Math.min(ret.activo || 0, ret.opciones.length - 1) };
  const u = usuraVigente();

  const pintar = () => {
    const o = estado.opciones[estado.activo];
    $app.innerHTML = `<a class="volver" href="#/">${icon('atras')}Inicio</a>
    <div class="cabecera"><div><h1>Simular préstamo</h1><p>Sin datos del cliente. Prueba montos, tasas y plazos; si te sirve, lo conviertes en préstamo.</p></div></div>
    <div class="sim-tabs" role="tablist">${estado.opciones.map((_, i) => `<button type="button" role="tab" class="${i === estado.activo ? 'on' : ''}" data-op="${i}">Opción ${LETRAS[i]}</button>`).join('')}
      ${estado.opciones.length < 3 ? `<button type="button" class="sim-mas" id="simAgregar">${icon('mas')}Comparar otra opción</button>` : ''}</div>
    <form id="fsim" data-edit novalidate>
      <section class="bloque"><h2>${icon('dinero')}Opción ${LETRAS[estado.activo]}${estado.opciones.length > 1 ? ` <button type="button" class="btn sm ghost" id="simQuitar">Quitar esta opción</button>` : ''}</h2>
        <div class="f2"><div><label for="sMonto">Monto a prestar</label><input id="sMonto" name="monto" type="number" inputmode="decimal" min="0" step="any" value="${o.monto || ''}" placeholder="Ej.: 2000000"></div>
          <div><label for="sTasa">Interés % mensual</label><div class="fila-campo"><input id="sTasa" name="tasa" type="number" inputmode="decimal" min="0" step="any" value="${o.interes.tasa}"><button type="button" class="btn sm" id="sMax" title="Usar la tasa máxima legal">Máxima legal</button></div></div></div>
        <div class="f2"><div><label for="sAdm">Administración</label><select id="sAdm" name="adminTipo">${opciones(C.TIPOS_ADMIN, o.admin.tipo)}</select></div>
          <div ${o.admin.tipo === 'ninguno' ? 'hidden' : ''}><label for="sAdmV">${o.admin.tipo === 'pct_saldo' ? '% mensual sobre saldo' : 'Valor'}</label><input id="sAdmV" name="adminValor" type="number" inputmode="decimal" min="0" step="any" value="${o.admin.valor || ''}"></div></div>
        <div class="f2"><div><label for="sPlan">Forma de pago</label><select id="sPlan" name="planTipo">${opciones(PLANES_SIM, o.plan.tipo)}</select></div>
          ${o.plan.tipo === 'pago_unico' ? `<div><label for="sFP">Fecha del pago</label><input id="sFP" name="fechaPago" type="date" value="${o.plan.fechaPago}"></div>`
          : `<div><label for="sN">Número de cuotas</label><input id="sN" name="numCuotas" type="number" inputmode="numeric" min="1" max="120" step="1" value="${o.plan.numCuotas}"></div>`}</div>
        ${o.plan.tipo === 'pago_unico' ? '' : `<div class="f2"><div><label for="sPer">Cada cuánto</label><select id="sPer" name="periodo">${opciones(PERIODOS_SIM, o.plan.periodo)}</select></div>
          <div><label for="sF1">Primera cuota</label><input id="sF1" name="fechaPrimeraCuota" type="date" value="${o.plan.fechaPrimeraCuota}"></div></div>`}
      </section>
      <div id="simRes"></div>
    </form>
    <div class="barra-ganancia" id="simBarra"></div>`;
    enlazar(); resultados();
  };

  const leer = () => {
    const f = q('#fsim'), o = estado.opciones[estado.activo];
    o.monto = num(f.monto.value) || 0;
    o.interes = { tipo: 'mensual', tasa: num(f.tasa.value) || 0 };
    o.admin = { tipo: f.adminTipo.value, valor: f.adminValor ? num(f.adminValor.value) || 0 : 0 };
    o.plan.tipo = f.planTipo.value;
    if (f.numCuotas) o.plan.numCuotas = Math.max(1, Math.min(120, parseInt(f.numCuotas.value || '1', 10) || 1));
    if (f.periodo) o.plan.periodo = f.periodo.value;
    if (f.fechaPrimeraCuota) o.plan.fechaPrimeraCuota = f.fechaPrimeraCuota.value || o.plan.fechaPrimeraCuota;
    if (f.fechaPago) o.plan.fechaPago = f.fechaPago.value || o.plan.fechaPago;
  };

  const resultados = () => {
    const rs = estado.opciones.map(o => (Number(o.monto) > 0 ? calcularOpcion(o) : null));
    const r = rs[estado.activo];
    const col = (fn, cls = '') => rs.map((x, i) => `<td class="num${i === estado.activo ? ' sim-act' : ''} ${cls}">${x ? fn(x) : '—'}</td>`).join('');
    const filas = [
      ['Cuota', x => money(cuotaDe(x))],
      ['Número de pagos', x => x.cr.filas.length],
      ['Plazo', x => `${x.meses.toFixed(x.meses < 3 ? 1 : 0)} meses`],
      ['Total que paga el cliente', x => money(x.total)],
      ['Intereses', x => money(x.interes)],
      ['Administración', x => money(x.admin)],
      ['<b>Tu ganancia total</b>', x => `<b>${money(x.ganancia)}</b>`],
      ['Rentabilidad sobre el capital', x => `${x.rentabilidad.toFixed(1)}%`],
      ['Ganancia promedio por mes', x => money(x.porMes)],
      ['Costo total real (interés + administración)', x => `<span class="${x.excede ? 'sim-excede' : ''}">${x.cea.toFixed(2)}% E.A.${x.excede ? ' ⚠' : ''}</span>`],
    ];
    q('#simRes').innerHTML = !r ? '<div class="panel"><p class="muted">Escribe el monto para ver la simulación.</p></div>' : `
      <section class="bloque"><h2>${icon('porcentaje')}Resultado${rs.filter(Boolean).length > 1 ? ' y comparación' : ''}</h2>
        <div class="tabla"><table class="sim-tabla"><thead><tr><th></th>${rs.map((_, i) => `<th class="num${i === estado.activo ? ' sim-act' : ''}">Opción ${LETRAS[i]}</th>`).join('')}</tr></thead>
        <tbody>${filas.map(([t, fn]) => `<tr><td>${t}</td>${col(fn)}</tr>`).join('')}</tbody></table></div>
        ${r.excede ? `<div class="alerta">El costo total real de la opción ${LETRAS[estado.activo]} (${r.cea.toFixed(2)}% E.A., sumando interés y administración) supera la tasa máxima legal de ${esc(mesTexto(u.mes))} (${u.ea.toLocaleString('es-CO')}% E.A.). Para la usura se suman los intereses y los cobros que no tengan un servicio distinto al préstamo.</div>`
        : `<p class="hint">Tasa máxima legal ${esc(mesTexto(u.mes))}: ${u.ea ? u.ea.toLocaleString('es-CO') + '% E.A. (' + u.mensual.toFixed(2) + '% mensual)' : 'sin dato'}. El costo total real incluye interés y administración.</p>`}
        ${r.cr.advertencias.map(t => `<div class="alerta">${esc(t)}</div>`).join('')}
      </section>
      ${r.ref ? `<section class="bloque sim-ref"><h2>${icon('porcentaje')}Referencia Nu · consumo de bajo monto</h2>
        <p class="muted" style="margin-top:-4px">${r.ref.ea.toLocaleString('es-CO')}% E.A. (${r.ref.mensual.toFixed(2)}% mensual), ${esc(mesTexto(r.ref.mes))}. Solo para comparar: es la tasa de la categoría de bajo monto que usan entidades vigiladas como Nu; no se aplica a tus préstamos.</p>
        <div class="tabla"><table><thead><tr><th>Con el mismo monto y plazo de la opción ${LETRAS[estado.activo]}</th><th class="num">Tu simulación</th><th class="num">A la tasa de Nu</th><th class="num">Diferencia</th></tr></thead><tbody>
          <tr><td>Cuota</td><td class="num">${money(cuotaDe(r))}</td><td class="num">${money(r.ref.cuota)}</td><td class="num">${money(r.ref.cuota - (cuotaDe(r)))}</td></tr>
          <tr><td>Intereses / ganancia</td><td class="num">${money(r.ganancia)}</td><td class="num">${money(r.ref.ganancia)}</td><td class="num">${money(r.ref.ganancia - r.ganancia)}</td></tr>
          <tr><td>Total que pagaría el cliente</td><td class="num">${money(r.total)}</td><td class="num">${money(r.ref.total)}</td><td class="num">${money(r.ref.total - r.total)}</td></tr>
        </tbody></table></div></section>` : ''}
      <section class="bloque"><h2>${icon('lista')}Plan de cuotas · opción ${LETRAS[estado.activo]}</h2>
        <div class="tabla"><table><thead><tr><th>N°</th><th>Fecha</th><th class="num">Cuota</th><th class="num">Capital</th><th class="num">Interés</th><th class="num">Admón.</th><th class="num">Saldo</th></tr></thead>
        <tbody>${r.cr.filas.map(x => `<tr><td>${x.n}</td><td>${F(x.fecha)}</td><td class="num"><b>${money(x.cuota)}</b></td><td class="num">${money(x.capital)}</td><td class="num">${money(x.interes)}</td><td class="num">${money(x.admin)}</td><td class="num">${money(x.saldoFinal)}</td></tr>`).join('')}</tbody></table></div>
        <div class="acciones"><button type="button" class="btn" id="simWA">${icon('correo')}Compartir por WhatsApp</button><button type="button" class="btn pri" id="simConvertir">${icon('check')}Convertir en préstamo</button></div>
        <p class="hint">Al compartir, el cliente ve monto, cuotas, fechas y total a pagar; no ve tu ganancia.</p>
      </section>`;
    q('#simBarra').innerHTML = r ? `<div><small>Ganancia ${LETRAS[estado.activo]}</small><b>${money(r.ganancia)}</b></div><div><small>Cuota</small><b>${money(cuotaDe(r))}</b></div><div><small>Rentabilidad</small><b>${r.rentabilidad.toFixed(1)}%</b></div>` : '';
    q('#simWA')?.addEventListener('click', () => {
      const url = `https://wa.me/?text=${encodeURIComponent(textoSimulacion(r))}`;
      if (!window.open(url, '_blank')) location.href = url;
    });
    q('#simConvertir')?.addEventListener('click', () => {
      try { sessionStorage.setItem('prefillPrestamo', JSON.stringify(estado.opciones[estado.activo])); } catch { /* nada */ }
      Cont.soltar('simulador');
      location.hash = '#/nuevo';
    });
  };

  const enlazar = () => {
    const f = q('#fsim');
    f.addEventListener('input', e => { leer(); if (['adminTipo', 'planTipo'].includes(e.target.name)) pintar(); else resultados(); });
    f.addEventListener('change', e => { if (['adminTipo', 'planTipo'].includes(e.target.name)) { leer(); pintar(); } });
    q('#sMax').onclick = () => { f.tasa.value = maxLegal(); leer(); resultados(); };
    qa('[data-op]').forEach(b => (b.onclick = () => { leer(); estado.activo = Number(b.dataset.op); pintar(); }));
    q('#simAgregar')?.addEventListener('click', () => { leer(); estado.opciones.push(opcionNueva(estado.opciones[estado.activo])); estado.activo = estado.opciones.length - 1; pintar(); toast('Copié la opción actual: cambia lo que quieras comparar'); });
    q('#simQuitar')?.addEventListener('click', () => { estado.opciones.splice(estado.activo, 1); estado.activo = Math.max(0, estado.activo - 1); pintar(); });
  };
  pintar();
}
