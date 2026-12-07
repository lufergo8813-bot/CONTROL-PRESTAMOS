// Auditoría del inventario por muestreo AQL (ISO 2859-1, nivel general II, inspección normal, muestreo simple).
import * as S from './store.js';
import * as I from './inventario.js';
import { icon } from './ui.js';
import { pintarMinis } from './fotos.js';
import { escanear } from './escaner.js';
import { infoInventario } from './excel.js';
import { $app, esc, q, qa, money, F, Fc, num, toast, modal, confirmar, conBoton, vacio } from './comun.js';
import { chipVence, diasAlerta } from './inventario-ui.js';

const AQL_TXT = { 0.65: 'Muy exigente', 1: 'Exigente', 1.5: 'Exigente', 2.5: 'Intermedio', 4: 'Flexible', 6.5: 'Muy flexible' };
const fmtAQL = v => String(v).replace('.', ',');
const mini = id => `<span class="mini-foto">${id ? `<img data-foto="${esc(id)}" alt="" hidden>` : ''}<span class="sin-foto">${icon('caja')}</span></span>`;
const puedeDecidir = () => S.rol() !== 'inventario';
const hoyLocal = () => new Date().toISOString();
const miEmail = () => S.syncCfg().session?.email || 'local';

export const SIN_CATEGORIA = 'Sin categoría';
const segmentoDe = p => (p.categoria || '').trim() || SIN_CATEGORIA;
const textoSegmentos = a => (a.segmentos?.length ? a.segmentos.join(', ') : 'Todo el inventario');

/** Ítems auditables: lotes con unidades en bodega. */
function poblacion() {
  const out = [];
  for (const { producto: p, lotes } of Object.values(infoInventario())) for (const l of lotes) {
    if (l.disponible > 0) out.push({ productoId: p.id, loteId: l.id, segmento: segmentoDe(p), nombre: p.nombre, referencia: p.referencia || '', codigoBarras: p.codigoBarras || '', lote: l.lote || '', vence: l.vence || '', fotoId: p.fotoId || null, costo: Number(p.costo || 0), sistemaInicial: l.disponible });
  }
  return out;
}
const sistemaActual = it => {
  const x = infoInventario()[it.productoId]; const l = x?.lotes.find(y => y.id === it.loteId);
  return l ? l.disponible : 0;
};

export function vistaAuditoria(id) {
  if (id) { const a = S.obtener('auditorias', id); if (a?.estado === 'en_curso') return contar(id); history.replaceState(null, '', '#/auditoria'); }
  const lista = S.listar('auditorias').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const enCurso = lista.find(a => a.estado === 'en_curso');
  const pob = poblacion();
  $app.innerHTML = `${S.rol() === 'inventario' ? '' : `<a class="volver" href="#/inventario">${icon('atras')}Inventario</a>`}
    <div class="cabecera"><div><h1>Auditoría de inventario</h1><p>Muestra aleatoria según la norma AQL, conteo físico y calificación.</p></div></div>
    ${enCurso ? `<button class="aviso-venc tile-btn" id="continuar" style="background:var(--lav-cl);color:var(--lav-osc)">${icon('check')}<span><b>Auditoría en curso</b><br>${enCurso.items.filter(x => x.fisico !== '' && x.fisico != null).length} de ${enCurso.items.length} ítems contados · AQL ${fmtAQL(enCurso.aql)}</span><span class="btn sm">Continuar</span></button>`
      : `<div class="panel"><p style="margin-top:0">Hay <b>${pob.length}</b> ítems (lotes con unidades en bodega) para auditar.</p><div class="acciones" style="margin-top:0"><button class="btn pri" id="nueva" ${pob.length ? '' : 'disabled'}>${icon('mas')}Nueva auditoría</button></div>${pob.length ? '' : '<p class="muted">Registra productos con existencias en el inventario para poder auditar.</p>'}</div>`}
    <h2>Historial</h2>
    ${lista.filter(a => a.estado !== 'en_curso').length ? `<div class="lista">${lista.filter(a => a.estado !== 'en_curso').map(a => `<button class="fila fila-btn" data-aud="${a.id}">
        <div class="avatar" style="background:${a.resultado.aprobado ? 'var(--menta)' : 'var(--rosa)'};color:${a.resultado.aprobado ? 'var(--menta-t)' : 'var(--rosa-t)'}">${icon(a.resultado.aprobado ? 'check' : 'alerta')}</div>
        <div class="cuerpo"><div class="t1">${F(String(a.fecha).slice(0, 10))} · ${esc(a.auditor || '')}</div><div class="t2">${esc(textoSegmentos(a))} · AQL ${fmtAQL(a.aql)} · ${a.items.length} de ${a.N} ítems · ${a.comentarios?.length ? `<span class="chip t-lav">${a.comentarios.length} comentario(s)</span> ` : ''}<span class="chip ${a.resultado.aprobado ? 'ok' : 'bad'}">${a.resultado.aprobado ? 'Aprobada' : 'Rechazada'}</span>${a.resultado.defectuosos && !a.ajuste ? ' <span class="chip warn">Diferencias sin decidir</span>' : ''}</div></div>
        <div class="lado">${a.resultado.exactitudItems}%<small>${esc(a.resultado.nota)}</small></div></button>`).join('')}</div>`
      : `<div class="panel">${vacio('frasco', 'Aquí quedará el registro de cada auditoría con su calificación.')}</div>`}
    <p class="hint">Cómo funciona: la app toma al azar una muestra de ítems según el tamaño del inventario y el nivel AQL (norma ISO 2859-1, nivel general II). Cuentas lo físico sin ver la cifra del sistema y, al terminar, se compara. Un ítem con diferencia cuenta como defectuoso; si hay más defectuosos que el número de aceptación (Ac), la auditoría se rechaza.</p>`;
  q('#nueva')?.addEventListener('click', () => nuevaAuditoria(poblacion()));
  q('#continuar')?.addEventListener('click', () => (location.hash = '#/auditoria/' + enCurso.id));
  $app.onclick = e => { const b = e.target.closest('[data-aud]'); if (b) verAuditoria(b.dataset.aud); };
}

function nuevaAuditoria(pobTotal) {
  const segs = {};
  for (const x of pobTotal) segs[x.segmento] = (segs[x.segmento] || 0) + 1;
  const nombresSeg = Object.keys(segs).sort((a, b) => (a === SIN_CATEGORIA) - (b === SIN_CATEGORIA) || a.localeCompare(b));
  let pob = pobTotal, N = pob.length;
  modal(`<h2>Nueva auditoría</h2>
    <label>¿Qué parte del inventario vas a auditar?</label>
    <div class="chips-sel" id="segs"><label><input type="checkbox" id="segTodos" checked>Todo (${pobTotal.length})</label>${nombresSeg.map(n => `<label><input type="checkbox" name="seg" value="${esc(n)}" checked>${esc(n)} (${segs[n]})</label>`).join('')}</div>
    <p class="hint" id="segTxt" style="margin-top:4px"></p>
    <label>Nivel de calidad aceptable (AQL)</label>
    <div class="chips-sel" id="aqls">${I.AQL_NIVELES.map(v => `<label><input type="radio" name="aql" value="${v}" ${v === 1 ? 'checked' : ''}>${fmtAQL(v)}</label>`).join('')}</div>
    <div id="planTxt" class="info"></div>
    <label for="audNom">Quién cuenta</label><input id="audNom" value="${esc(S.syncCfg().nombre || '')}" placeholder="Nombre de quien hace el conteo">
    <label class="check"><input type="checkbox" id="ciego" checked> Conteo ciego: no mostrar la cantidad del sistema mientras se cuenta (recomendado)</label>
    <div class="acciones"><button class="btn pri" id="gen">${icon('check')}Generar muestra al azar</button><button class="btn ghost" data-cerrar>Cancelar</button></div>`, (box, cerrar) => {
    const plan = () => I.planAQL(N, Number(q('[name=aql]:checked', box).value));
    const elegidos = () => qa('[name=seg]:checked', box).map(i => i.value);
    const pintarPlan = () => {
      const sel = elegidos(), todos = sel.length === nombresSeg.length;
      q('#segTodos', box).checked = todos;
      pob = pobTotal.filter(x => sel.includes(x.segmento)); N = pob.length;
      q('#segTxt', box).textContent = !sel.length ? 'Elige al menos una categoría.' : `${todos ? 'Todo el inventario' : sel.join(', ')}: ${N} ítem(s) (lotes con unidades en bodega).`;
      q('#gen', box).disabled = !N;
      if (!N) { q('#planTxt', box).innerHTML = ''; return; }
      const p = plan(), a = Number(q('[name=aql]:checked', box).value);
      q('#planTxt', box).innerHTML = `<b>${AQL_TXT[a]}.</b> Letra de código <b>${p.letra}</b>${p.letraPlan !== p.letra ? ` (plan ${p.letraPlan})` : ''}: se revisarán <b>${p.n}</b> de ${N} ítems${p.completo ? ' (todos)' : ''}.<br>Se aprueba con máximo <b>${p.ac}</b> ítem(s) con diferencia (Ac = ${p.ac}, Re = ${p.re}).`;
    };
    q('#aqls', box).addEventListener('change', pintarPlan);
    q('#segTodos', box).addEventListener('change', e => { qa('[name=seg]', box).forEach(i => (i.checked = e.target.checked)); pintarPlan(); });
    qa('[name=seg]', box).forEach(i => i.addEventListener('change', pintarPlan));
    pintarPlan();
    q('#gen', box).onclick = () => {
      const p = plan(), aql = Number(q('[name=aql]:checked', box).value);
      const items = I.muestraAleatoria(pob, p.n).map(x => ({ ...x, fisico: '', nota: '' }));
      if (!N) return toast('Elige al menos una categoría con productos en bodega', true);
      const sel = elegidos();
      const rec = S.guardar('auditorias', { fecha: hoyLocal(), auditor: q('#audNom', box).value.trim(), aql, nivel: 'II', N, plan: p, segmentos: sel.length === nombresSeg.length ? null : sel, ciego: q('#ciego', box).checked, items, estado: 'en_curso' });
      cerrar(); location.hash = '#/auditoria/' + rec.id;
    };
  });
}

function contar(id) {
  const a = S.obtener('auditorias', id);
  if (!a) return vistaAuditoria();
  let guardarT;
  const guardar = () => { clearTimeout(guardarT); guardarT = setTimeout(() => S.guardar('auditorias', { ...S.obtener('auditorias', id), items: a.items }), 600); };
  $app.onclick = null;
  $app.innerHTML = `<a class="volver" href="#/auditoria">${icon('atras')}Auditoría</a>
    <div class="cabecera"><div><h1>Conteo físico</h1><p>${esc(textoSegmentos(a))} · AQL ${fmtAQL(a.aql)} · muestra de ${a.items.length} de ${a.N} ítems · Ac ${a.plan.ac} / Re ${a.plan.re}</p></div></div>
    <div class="barra"><i id="prog"></i></div><p class="muted" id="progTxt"></p>
    <div class="fila-campo" style="margin:8px 0"><button class="btn" id="scan">${icon('barras')}Buscar por código de barras</button></div>
    <div class="lista" id="items" data-edit>${a.items.map((x, i) => `<div class="fila conteo" id="it${i}">${mini(x.fotoId)}
      <div class="cuerpo"><div class="t1">${esc(x.nombre)}</div><div class="t2">${esc([x.referencia, x.lote && 'lote ' + x.lote].filter(Boolean).join(' · '))} ${chipVence(x.vence, diasAlerta())}${a.ciego ? '' : ` · sistema: <b>${x.sistemaInicial}</b>`}</div></div>
      <input type="number" class="mini" min="0" step="any" inputmode="decimal" data-i="${i}" value="${esc(x.fisico)}" placeholder="Físico" aria-label="Cantidad física de ${esc(x.nombre)}"></div>`).join('')}</div>
    <div class="acciones"><button class="btn pri" id="fin">${icon('check')}Terminar y calificar</button><button class="btn ghost" id="cancelar">${icon('borrar')}Anular auditoría</button></div>`;
  pintarMinis($app);
  const progreso = () => {
    const c = a.items.filter(x => x.fisico !== '' && x.fisico != null).length;
    q('#prog').style.width = (c / a.items.length) * 100 + '%';
    q('#progTxt').textContent = `${c} de ${a.items.length} contados. El avance se guarda solo.`;
  };
  progreso();
  q('#items').addEventListener('input', e => {
    const i = e.target.dataset.i; if (i === undefined) return;
    a.items[i].fisico = e.target.value === '' ? '' : num(e.target.value);
    e.target.closest('.fila').classList.toggle('hecho', e.target.value !== '');
    progreso(); guardar();
  });
  qa('[data-i]').forEach(inp => inp.closest('.fila').classList.toggle('hecho', inp.value !== ''));
  q('#scan').onclick = async () => {
    const c = await escanear(); if (!c) return;
    const i = a.items.findIndex(x => x.codigoBarras === c);
    if (i < 0) return toast('Ese código no está en la muestra de esta auditoría', true);
    const inp = q(`[data-i="${i}"]`); inp.scrollIntoView({ block: 'center' }); inp.focus();
  };
  q('#cancelar').onclick = async () => {
    if (!await confirmar('Se anulará esta auditoría y no quedará en el historial.', 'Anular')) return;
    clearTimeout(guardarT); S.borrar('auditorias', id); location.hash = '#/auditoria';
  };
  q('#fin').onclick = () => {
    clearTimeout(guardarT);
    const faltan = a.items.filter(x => x.fisico === '' || x.fisico == null).length;
    if (faltan) return toast(`Faltan ${faltan} ítem(s) por contar. Si no hay unidades, escribe 0.`, true);
    const items = a.items.map(x => ({ ...x, sistema: sistemaActual(x) }));
    const resultado = I.calificarAuditoria(items, a.plan);
    const rec = S.guardar('auditorias', { ...S.obtener('auditorias', id), items, resultado, estado: 'terminada', terminada: hoyLocal(), ajuste: resultado.defectuosos ? null : 'sin_diferencias' });
    location.hash = '#/auditoria';
    setTimeout(() => verAuditoria(rec.id, true), 80);
  };
}

// repinta el historial detrás de la ventana y la vuelve a abrir
function refrescar(id) { if (/^#\/auditoria\/?$/.test(location.hash)) vistaAuditoria(); verAuditoria(id); }

function verAuditoria(id, recien = false) {
  const a = S.obtener('auditorias', id); if (!a) return;
  const r = a.resultado, difs = a.items.filter(x => Number(x.fisico) !== Number(x.sistema));
  modal(`<h2>Auditoría del ${F(String(a.fecha).slice(0, 10))}</h2>
    <div class="resultado-aud ${r.aprobado ? 'ok' : 'bad'}"><div class="r1">${icon(r.aprobado ? 'check' : 'alerta')}${r.aprobado ? 'Aprobada' : 'Rechazada'}<span>${r.exactitudItems}% · ${esc(r.nota)}</span></div>
      <p>${r.defectuosos} ítem(s) con diferencia de ${a.items.length} revisados (máximo permitido ${a.plan.ac}). Exactitud en unidades ${r.exactitudUnidades}%. Valor de las diferencias a costo: ${money(r.valorDiferencia)}.</p></div>
    ${!r.aprobado ? '<div class="alerta">Rechazada: según la norma, la muestra indica que el inventario no cumple el nivel de calidad. Se recomienda un conteo completo del inventario.</div>' : ''}
    <p class="muted"><b>${esc(textoSegmentos(a))}</b> · AQL ${fmtAQL(a.aql)} · nivel general II · letra ${a.plan.letra} · ${a.N} ítems en bodega · contó ${esc(a.auditor || 'sin nombre')}${a.ciego ? ' · conteo ciego' : ''}</p>
    <div class="tabla"><table><thead><tr><th>Producto</th><th>Lote</th><th class="num">Sistema</th><th class="num">Físico</th><th class="num">Diferencia</th></tr></thead><tbody>
      ${a.items.map(x => { const d = Number(x.fisico) - Number(x.sistema); return `<tr class="${d ? 'fila-dif' : ''}"><td>${esc(x.nombre)}</td><td>${esc(x.lote || '-')}</td><td class="num">${x.sistema}</td><td class="num">${x.fisico}</td><td class="num"><b>${d > 0 ? '+' : ''}${d}</b></td></tr>`; }).join('')}</tbody></table></div>
    <div id="decision" style="margin-top:12px">${difs.length ? (a.ajuste === 'ajustado' ? `<div class="info">El inventario se ajustó con lo contado${a.ajustadoPor ? ' por ' + esc(a.ajustadoPor) : ''}.</div>`
      : a.ajuste === 'no_ajustado' ? '<div class="info">Se decidió no ajustar el inventario.</div>'
      : puedeDecidir() ? `<div class="alerta">Hay ${difs.length} ítem(s) con diferencia. ¿Ajustar el inventario para que quede igual a lo contado?</div><div class="acciones"><button class="btn pri" id="ajustar">${icon('check')}Sí, ajustar inventario</button><button class="btn" id="noAjustar">No, solo registrar</button></div>`
      : '<div class="info">Las diferencias quedaron registradas. La administradora decidirá si ajusta el inventario.</div>') : '<div class="info">Sin diferencias: el inventario coincide con lo contado.</div>'}</div>
    <h3 style="margin:16px 0 6px">Comentarios</h3>
    <div id="comentarios">${(a.comentarios || []).length ? a.comentarios.map(c => `<div class="comentario"><div class="t1"><b>${esc(c.autor || 'Administradora')}</b> · ${Fc(String(c.fecha).slice(0, 10))}${puedeDecidir() && c.autorEmail === miEmail() ? ` <button class="btn sm ghost" data-delcom="${c.id}" aria-label="Borrar comentario">${icon('borrar')}</button>` : ''}</div><div>${esc(c.texto).replace(/\n/g, '<br>')}</div></div>`).join('') : '<p class="muted" style="margin:0">Sin comentarios.</p>'}</div>
    ${puedeDecidir() ? `<label for="nuevoCom" class="sr">Nuevo comentario</label><textarea id="nuevoCom" placeholder="Ej.: recontar la categoría Perfumes la próxima semana"></textarea><div class="acciones" style="margin-top:6px"><button class="btn" id="addCom">${icon('mas')}Agregar comentario</button></div>` : ''}
    <div class="acciones"><button class="btn ghost" data-cerrar>Cerrar</button></div>`, box => {
    q('#addCom', box)?.addEventListener('click', () => {
      const texto = q('#nuevoCom', box).value.trim(); if (!texto) return toast('Escribe el comentario', true);
      const actual = S.obtener('auditorias', id);
      S.guardar('auditorias', { ...actual, comentarios: [...(actual.comentarios || []), { id: Math.random().toString(36).slice(2, 10), fecha: new Date().toISOString(), texto, autor: S.syncCfg().nombre || (S.rol() === 'socio' ? 'Socia' : 'Administradora'), autorEmail: miEmail() }] });
      toast('Comentario agregado'); refrescar(id);
    });
    qa('[data-delcom]', box).forEach(b => (b.onclick = async () => {
      if (!await confirmar('Se borrará este comentario.', 'Borrar')) return verAuditoria(id);
      const actual = S.obtener('auditorias', id);
      S.guardar('auditorias', { ...actual, comentarios: (actual.comentarios || []).filter(c => c.id !== b.dataset.delcom) }); refrescar(id);
    }));
    q('#ajustar', box)?.addEventListener('click', ev => conBoton(ev.currentTarget, async () => {
      if (!await confirmar(`Se cambiarán las existencias de ${difs.length} lote(s) para que coincidan con lo contado.`, 'Ajustar')) return verAuditoria(id);
      const info = infoInventario(), cambios = [];
      for (const x of difs) {
        const p = S.obtener('productos', x.productoId); if (!p) continue;
        const actual = info[p.id]?.lotes.find(l => l.id === x.loteId); if (!actual) continue;
        const dif = Number(x.fisico) - actual.disponible; // contra lo que dice el sistema ahora
        if (!dif) continue;
        const lotes = p.lotes.map(l => (l.id === x.loteId ? { ...l, cantidad: Number(l.cantidad) + dif } : l));
        S.guardar('productos', { ...p, lotes });
        cambios.push({ productoId: p.id, loteId: x.loteId, nombre: x.nombre, lote: x.lote, antes: actual.disponible, despues: Number(x.fisico) });
      }
      S.guardar('auditorias', { ...S.obtener('auditorias', id), ajuste: 'ajustado', ajustadoEn: hoyLocal(), ajustadoPor: S.syncCfg().session?.email || 'administradora', cambios });
      toast(`Inventario ajustado en ${cambios.length} lote(s)`); refrescar(id);
    }));
    q('#noAjustar', box)?.addEventListener('click', () => { S.guardar('auditorias', { ...S.obtener('auditorias', id), ajuste: 'no_ajustado' }); refrescar(id); });
  }, { ancho: true });
  if (recien) toast(r.aprobado ? 'Auditoría aprobada' : 'Auditoría rechazada', !r.aprobado);
}
