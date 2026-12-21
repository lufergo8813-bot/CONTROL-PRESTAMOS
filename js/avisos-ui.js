// Pantallas de los avisos de cobros (v2.21): sección en Ajustes y "Cobros de hoy" (a donde lleva la notificación).
import * as S from './store.js';
import * as C from './calc.js';
import * as A from './avisos.js';
import { $app, esc, q, qa, toast, conBoton, vacio, money } from './comun.js';
import { icon } from './ui.js';

const ROLES_TXT = { admin: 'Tú (administradora)', socio: 'Tu socia' };

/** Sección de Ajustes: activar en este celular, probar y (solo la administradora) qué recibe cada una. */
export async function seccionAvisos(cont) {
  const esAdmin = S.rol() === 'admin';
  const sub = await A.suscripcionActual().catch(() => null);
  const ios = A.esIOS(), inst = A.instalada(), soporta = A.soportaPush();
  const permiso = soporta ? Notification.permission : 'no';
  let cfg = {};
  try { cfg = (await A.leerConfig()) || {}; } catch { /* sin conexión: se muestra lo de siempre */ }
  const marca = (rol, tipo) => { const c = cfg[rol] || {}; return !Array.isArray(c.tipos) || !c.tipos.length || c.tipos.includes(tipo); };
  const activo = rol => (cfg[rol] || {}).activo !== false;
  cont.innerHTML = `<p class="muted">Cada día a las 8:00 a. m. llega al celular una notificación con los cobros del día: quién, qué cuota, cuánto y si vence hoy, faltan días o está en mora. Los días sin cobros no llega nada. Al tocarla se abre la app en <b>Cobros de hoy</b>.</p>
    <div class="panel" style="margin:10px 0">
      <b>Este ${A.esIOS() ? 'celular o iPad' : 'dispositivo'}</b>
      <p class="muted" style="margin:4px 0 10px">${sub && permiso === 'granted' ? '✅ Los avisos están activados aquí.'
        : !soporta ? (ios && !inst ? 'En iPhone o iPad, primero agrega la app a la pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde el ícono; luego vuelve aquí.' : 'Este navegador no permite notificaciones.')
        : permiso === 'denied' ? 'Las notificaciones están bloqueadas para la app. Actívalas en Configuración → Notificaciones → Mis Préstamos y vuelve aquí.'
        : 'Todavía no están activados aquí.'}</p>
      <div class="acciones" style="margin:0">${sub && permiso === 'granted'
        ? `<button type="button" class="btn" id="avPrueba">${icon('alerta')}Enviar un aviso de prueba</button><button type="button" class="btn ghost" id="avQuitar">Desactivar aquí</button>`
        : soporta && permiso !== 'denied' ? `<button type="button" class="btn pri" id="avActivar">${icon('alerta')}Activar avisos en este celular</button>` : ''}</div>
    </div>
    ${esAdmin ? `<form id="avCfg" novalidate><b>Qué recibe cada una</b>
      <div class="tabla"><table><thead><tr><th></th>${Object.values(ROLES_TXT).map(t => `<th class="num">${t}</th>`).join('')}</tr></thead><tbody>
        <tr><td><b>Recibir avisos</b></td>${['admin', 'socio'].map(r => `<td class="num"><input type="checkbox" data-av-activo="${r}" ${activo(r) ? 'checked' : ''} aria-label="Avisos para ${ROLES_TXT[r]}"></td>`).join('')}</tr>
        ${Object.entries(A.TIPOS_AVISO).map(([k, v]) => `<tr><td>${v}</td>${['admin', 'socio'].map(r => `<td class="num"><input type="checkbox" data-av-tipo="${r}:${k}" ${marca(r, k) ? 'checked' : ''} aria-label="${esc(v)} para ${ROLES_TXT[r]}"></td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      <p class="hint">Tu socia activa los avisos en su propio celular desde aquí mismo (Ajustes). Los nombres y montos se ven en la pantalla bloqueada.</p>
      <div class="acciones"><button class="btn pri" id="avGuardar">${icon('check')}Guardar</button></div></form>`
      : `<p class="hint">La administradora decide qué avisos recibes.</p>`}`;
  q('#avActivar', cont)?.addEventListener('click', ev => conBoton(ev.currentTarget, async () => { await A.activarEnEsteCelular(); toast('Avisos activados en este celular'); seccionAvisos(cont); }));
  q('#avQuitar', cont)?.addEventListener('click', ev => conBoton(ev.currentTarget, async () => { await A.desactivarEnEsteCelular(); toast('Avisos desactivados aquí'); seccionAvisos(cont); }));
  q('#avPrueba', cont)?.addEventListener('click', ev => conBoton(ev.currentTarget, async () => {
    const r = await A.enviarPrueba();
    toast(r?.enviados ? 'Aviso de prueba enviado: debe llegarte en unos segundos' : 'No se pudo enviar el aviso de prueba. Desactiva y vuelve a activar aquí.', !r?.enviados);
  }));
  q('#avCfg', cont)?.addEventListener('submit', ev => {
    ev.preventDefault();
    const nuevo = {};
    for (const r of ['admin', 'socio']) nuevo[r] = { activo: q(`[data-av-activo="${r}"]`, cont).checked, tipos: Object.keys(A.TIPOS_AVISO).filter(k => q(`[data-av-tipo="${r}:${k}"]`, cont).checked) };
    conBoton(q('#avGuardar', cont), async () => { await A.guardarConfig(nuevo); toast('Avisos guardados'); });
  });
}

/** Cobros de hoy: lo mismo que dice la notificación, calculado con los datos actuales. */
export function vistaCobros() {
  const hoy = C.hoyISO(), dias = A.construirAvisos(hoy, 7);
  const items = dias[hoy] || [], orden = { mora: 0, hoy: 1, previo: 2 };
  const prox = Object.entries(dias).filter(([d]) => d > hoy).slice(0, 7);
  const tit = { mora: 'En mora', hoy: 'Vencen hoy', previo: 'Próximos (según sus recordatorios)' };
  const grupo = t => { const l = items.filter(i => i.t === t); return l.length ? `<h2>${tit[t]} <span class="muted">(${l.length} · ${money(l.reduce((s, i) => s + i.monto, 0))})</span></h2>
    <div class="lista">${l.map(i => `<a class="fila" href="#/prestamo/${esc(i.id)}"><div class="cuerpo"><div class="t1">${esc(i.txt.split(' · ')[0])}</div><div class="t2">${esc(i.txt.split(' · ').slice(1).join(' · '))}</div></div><span class="muted" style="font-size:22px">›</span></a>`).join('')}</div>` : ''; };
  $app.innerHTML = `<div class="cabecera"><div><h1>Cobros de hoy</h1><p>${C.hoyISO()} · lo mismo que te llega en la notificación de las 8:00 a. m.</p></div></div>
    ${items.length ? Object.keys(orden).map(grupo).join('') : `<div class="panel">${vacio('check', 'Hoy no hay cobros pendientes.')}</div>`}
    ${prox.length ? `<h2>Próximos días</h2><div class="lista">${prox.map(([d, l]) => `<div class="fila"><div class="cuerpo"><div class="t1">${d}</div><div class="t2">${l.length} cobro(s) · ${money(l.reduce((s, i) => s + i.monto, 0))}${l.some(i => i.t === 'mora') ? ' · incluye mora' : ''}</div></div></div>`).join('')}</div>` : ''}
    ${['admin', 'socio'].includes(S.rol()) ? `<p class="hint"><a href="#/ajustes">Configurar los avisos en el celular</a></p>` : ''}`;
}
