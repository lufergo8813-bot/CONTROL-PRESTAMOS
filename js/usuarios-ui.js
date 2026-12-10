// Panel de la administradora: usuarios con acceso y dispositivos conectados.
import * as S from './store.js';
import { icon, avatar } from './ui.js';
import { esc, q, qa, modal, toast, confirmar, conBoton } from './comun.js';

export const ROLES = {
  admin: { label: 'Administradora', desc: 'Todo, incluidos usuarios y dispositivos.' },
  socio: { label: 'Socia / socio', desc: 'Todos los datos del negocio, sin administrar usuarios.' },
  inventario: { label: 'Inventario', desc: 'Solo el inventario y la auditoría. No ve préstamos, personas ni montos.' },
  vendedor: { label: 'Vendedor', desc: 'Solo la mercancía que tiene en consignación (sin tu costo). Reporta ventas y devoluciones que tú confirmas. El catálogo general solo lo ve si le das permiso.' },
};
const nombrePersona = id => S.obtener('personas', id)?.nombre || 'persona no encontrada';

export function dispositivo(ua = '') {
  const so = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Dispositivo';
  const nav = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [so, nav].filter(Boolean).join(' · ');
}
const hace = iso => {
  if (!iso) return 'sin datos';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 2 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
};
function sesionActual() {
  try { return JSON.parse(atob(S.syncCfg().session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id || null; } catch { return null; }
}

/** Pinta la sección dentro de `cont` (solo para la administradora con sincronización activa). */
export async function seccionUsuarios(cont, repintar) {
  if (!S.syncActiva()) { cont.innerHTML = '<p class="muted">Primero activa la sincronización en este dispositivo (sección de arriba). Luego podrás dar acceso a otras personas y ver los dispositivos conectados.</p>'; return; }
  cont.innerHTML = '<p class="muted">Cargando…</p>';
  let usuarios, sesiones;
  try { [usuarios, sesiones] = await Promise.all([S.rpc('usuarios_del_espacio'), S.rpc('sesiones_del_espacio')]); }
  catch (e) { cont.innerHTML = `<div class="alerta">No se pudo cargar: ${esc(e.message)}. Si acabas de actualizar la app, ejecuta de nuevo supabase/schema.sql en Supabase.</div>`; return; }
  const actual = sesionActual();
  // Última actividad real: la sesión se renueva cada vez que la app sincroniza; el "ingreso" solo cambia al escribir la contraseña.
  const actividad = id => [...sesiones.filter(x => x.user_id === id).map(x => x.ultima), usuarios.find(u => u.user_id === id)?.ultimo_ingreso].filter(Boolean).sort().at(-1);
  cont.innerHTML = `
    <h3 style="margin:8px 0 6px">Personas con acceso</h3>
    <div class="lista" style="box-shadow:none;padding:0">${usuarios.map(u => `<div class="fila">${avatar(u.nombre || u.email)}
      <div class="cuerpo"><div class="t1">${esc(u.nombre || u.email)}</div><div class="t2">${esc(u.email)} · <span class="chip ${u.rol === 'admin' ? 't-lav' : u.rol === 'socio' ? 'done' : 't-durazno'}">${ROLES[u.rol]?.label || u.rol}</span>${u.rol === 'vendedor' && u.persona_id ? ' · ' + esc(nombrePersona(u.persona_id)) : ''}${u.rol === 'vendedor' && u.persona_id ? ` · <a href="#/ver-vendedor/${esc(u.persona_id)}">Ver como este vendedor</a>` : ''}${u.activo ? '' : ' <span class="chip bad">Sin acceso</span>'}<br>Última actividad: ${hace(actividad(u.user_id))}${u.ultimo_ingreso ? ` · entró con contraseña ${hace(u.ultimo_ingreso)}` : ''}
        ${u.rol === 'vendedor' && u.persona_id && S.obtener('personas', u.persona_id) ? `<label class="check" style="margin-top:6px"><input type="checkbox" data-permcat="${esc(u.persona_id)}" ${S.obtener('personas', u.persona_id).catalogoGeneral ? 'checked' : ''}> Puede ver el catálogo general y pedir artículos</label>` : ''}</div></div>
      ${u.rol === 'admin' ? '' : u.activo ? `<button class="btn sm dan" data-quitar="${u.user_id}" data-nombre="${esc(u.nombre || u.email)}">Quitar acceso</button>` : `<button class="btn sm" data-reactivar="${esc(u.email)}" data-rol="${u.rol}" data-persona="${esc(u.persona_id || '')}" data-nombre="${esc(u.nombre || '')}">Dar acceso de nuevo</button>`}</div>`).join('')}</div>
    <div class="acciones"><button class="btn sm pri" id="darAcceso">${icon('mas')}Dar acceso a una persona</button></div>
    <h3 style="margin:18px 0 6px">Dispositivos conectados (${sesiones.length})</h3>
    ${sesiones.length ? `<div class="lista" style="box-shadow:none;padding:0">${sesiones.map(s => `<div class="fila"><div class="avatar" style="background:var(--cielo);color:var(--cielo-t)">${icon('nube')}</div>
      <div class="cuerpo"><div class="t1">${esc(dispositivo(s.user_agent))}${s.id === actual ? ' <span class="chip ok">Este dispositivo</span>' : ''}</div>
      <div class="t2">${esc(s.email)} · ${ROLES[s.rol]?.label || 'Sin acceso'} · activo ${hace(s.ultima)}${s.ip ? ' · IP ' + esc(s.ip) : ''}</div></div>
      ${s.id === actual ? '' : `<button class="btn sm dan" data-cerrar-sesion="${s.id}" data-disp="${esc(dispositivo(s.user_agent))} de ${esc(s.email)}">Desconectar</button>`}</div>`).join('')}</div>` : '<p class="muted">No hay dispositivos conectados.</p>'}
    <p class="hint">Al desconectar un dispositivo, deja de sincronizar en menos de una hora y deberá escribir la contraseña de nuevo. Al quitar el acceso a una persona, pierde el acceso a los datos de inmediato y se cierran todos sus dispositivos. Los datos que ya tenía en su dispositivo no se pueden borrar a distancia.</p>
    <div class="acciones"><button class="btn sm ghost" id="recargarUs">Actualizar lista</button></div>`;
  q('#recargarUs', cont).onclick = () => seccionUsuarios(cont, repintar);
  qa('[data-permcat]', cont).forEach(c => (c.onchange = () => {
    const per = S.obtener('personas', c.dataset.permcat); if (!per) return;
    S.guardar('personas', { ...per, catalogoGeneral: c.checked });
    toast(c.checked ? `${per.nombre} ya puede ver el catálogo general` : `${per.nombre} solo verá su mercancía`);
  }));
  q('#darAcceso', cont).onclick = () => dialogoDarAcceso({}, () => seccionUsuarios(cont, repintar));
  qa('[data-reactivar]', cont).forEach(b => (b.onclick = () => dialogoDarAcceso({ email: b.dataset.reactivar, rol: b.dataset.rol, nombre: b.dataset.nombre, persona: b.dataset.persona }, () => seccionUsuarios(cont, repintar))));
  qa('[data-quitar]', cont).forEach(b => (b.onclick = async () => {
    if (!await confirmar(`${b.dataset.nombre} dejará de ver tus datos de inmediato y se cerrarán todos sus dispositivos. Podrás darle acceso de nuevo cuando quieras.`, 'Quitar acceso')) return;
    try { await S.rpc('quitar_acceso', { p_user: b.dataset.quitar }); toast('Acceso quitado'); } catch (e) { toast(e.message, true); }
    seccionUsuarios(cont, repintar);
  }));
  qa('[data-cerrar-sesion]', cont).forEach(b => (b.onclick = async () => {
    if (!await confirmar(`Se desconectará ${b.dataset.disp}. Para volver a sincronizar deberá escribir la contraseña.`, 'Desconectar')) return;
    try { await S.rpc('cerrar_sesion', { p_id: b.dataset.cerrarSesion }); toast('Dispositivo desconectado'); } catch (e) { toast(e.message, true); }
    seccionUsuarios(cont, repintar);
  }));
}

function dialogoDarAcceso(pre, despues) {
  const c = S.syncCfg();
  modal(`<h2>Dar acceso a una persona</h2>
    <div class="info"><b>Antes:</b> crea su usuario en Supabase: <b>Authentication → Users → Add user → Create new user</b>, con su correo y una contraseña, y "Auto Confirm User" marcado.</div>
    <form id="fda" novalidate>
      <label for="daMail">Correo de la persona</label><input id="daMail" type="email" required value="${esc(pre.email || '')}">
      <label for="daNom">Nombre</label><input id="daNom" value="${esc(pre.nombre || '')}" placeholder="Ej.: Pedro (inventario)">
      <label>¿Qué puede hacer?</label>
      <div class="opciones">${['socio', 'inventario', 'vendedor'].map(r => `<label class="opcion"><input type="radio" name="rol" value="${r}" ${(pre.rol || 'inventario') === r ? 'checked' : ''}><span><b>${ROLES[r].label}</b><small>${ROLES[r].desc}</small></span></label>`).join('')}</div>
      <div id="daPersCont" hidden><label for="daPers">¿Qué persona registrada es este vendedor?</label>
        <select id="daPers"><option value="">Elige la persona…</option>${S.listar('personas').sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => `<option value="${x.id}" ${x.id === pre.persona ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
        <p class="hint">Verá solo las consignaciones entregadas a esa persona. Si no está, créala primero en Personas.</p></div>
      <div class="acciones"><button class="btn pri" id="daOk">${icon('check')}Dar acceso</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    const verPers = () => { q('#daPersCont', box).hidden = q('[name=rol]:checked', box).value !== 'vendedor'; };
    q('#fda', box).addEventListener('change', verPers); verPers();
    q('#fda', box).onsubmit = ev => {
      ev.preventDefault();
      const email = q('#daMail', box).value.trim(), nombre = q('#daNom', box).value.trim(), rol = q('[name=rol]:checked', box).value;
      const pers = rol === 'vendedor' ? q('#daPers', box).value : null;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Escribe un correo válido', true);
      if (rol === 'vendedor' && !pers) return toast('Elige qué persona es este vendedor', true);
      conBoton(q('#daOk', box), async () => {
        if (pers) await S.sincronizar(); // que la persona ya esté en la nube
        await S.rpc('dar_acceso', { p_email: email, p_rol: rol, p_nombre: nombre, p_persona: pers });
        cerrar();
        modal(`<h2>Acceso concedido</h2><p>Comparte con ${esc(nombre || email)} estos datos para que conecte su app en <b>Ajustes → Sincronización</b>:</p>
          <div class="linea-res"><span>Dirección de la app</span><span>${esc(new URL('.', location.href).href)}</span></div>
          <div class="linea-res"><span>Dirección del proyecto</span><span>${esc(c.url)}</span></div>
          <div class="linea-res"><span>Clave pública</span><span style="word-break:break-all">${esc(c.key)}</span></div>
          <div class="linea-res"><span>Su correo</span><span>${esc(email)}</span></div>
          <div class="linea-res"><span>Su contraseña</span><span>la que creaste en Supabase</span></div>
          <p class="hint">${rol === 'inventario' ? 'Solo verá el inventario y la auditoría.' : rol === 'vendedor' ? 'Solo verá la mercancía que le entregues en consignación.' : 'Verá todos los datos del negocio.'} Cuando termine, quítale el acceso desde aquí.</p>
          <div class="acciones"><button class="btn" id="copiar">Copiar datos</button><button class="btn pri" data-cerrar>Listo</button></div>`, bx => {
          q('#copiar', bx).onclick = () => navigator.clipboard?.writeText(`App: ${new URL('.', location.href).href}\nDirección del proyecto: ${c.url}\nClave pública: ${c.key}\nCorreo: ${email}\nContraseña: (te la envío aparte)`).then(() => toast('Copiado'), () => toast('No se pudo copiar', true));
        });
        despues?.();
      });
    };
  });
}
