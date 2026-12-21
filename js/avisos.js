// Avisos de cobros al celular (v2.21): la app prepara la lista de cobros de los próximos días y la deja en
// Supabase; a las 8:00 a. m. la función "avisos-prestamos" la envía como notificación a la administradora y
// a la socia, según lo que la administradora configuró. Cada una activa los avisos en su propio celular.
import * as C from './calc.js';
import * as S from './store.js';
import { aj, persona, abonosDe, dec, money } from './comun.js';
import { fechasConsignacion } from './recordatorios.js';

export const VAPID_PUBLICA = 'BFabRVnLwsx5klwsWdxA5-Eq6p6NOj4jXvKwWfSCz3CA0lHImcU2ORpugwuFl-pEg-Tka73dOzSCtZr_hkXFues';
export const TIPOS_AVISO = { previo: 'Faltan días para el pago (según los recordatorios de cada préstamo)', hoy: 'Cuotas que vencen hoy', mora: 'Cuotas en mora' };
const DIAS = 45;
const nombreCorto = n => String(n || 'Sin nombre').trim();
const dd = n => `${n} ${n === 1 ? 'día' : 'días'}`;
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

/**
 * Cobros por día: { 'AAAA-MM-DD': [{ t: 'previo'|'hoy'|'mora', txt, monto, id }] } desde hoy hasta DIAS días.
 * Supone lo pagado hasta hoy; cuando se registra un pago la app vuelve a prepararla.
 */
export function construirAvisos(hoy = C.hoyISO(), dias = DIAS) {
  const a = aj(), out = {};
  const poner = (d, it) => { (out[d] ||= []).push(it); };
  const fin = C.addDays(hoy, dias);
  for (const p of S.listar('prestamos')) {
    const ab = abonosDe(p.id);
    const e = C.estadoCuenta(p, ab, hoy, dec());
    if (e.estado === 'pagado') continue;
    const quien = nombreCorto(persona(p.personaId).nombre);
    if (p.clase === 'consignacion') {
      if (!p.fechaLimite) continue;
      const saldo = e.totalParaSaldar, base = `${quien} · consignación ${p.codigo || ''} · ${money(saldo)}`;
      for (const d of fechasConsignacion(p, hoy)) if (d < p.fechaLimite && d <= fin) poner(d, { t: 'previo', id: p.id, monto: saldo, txt: `${base} · faltan ${dd(diasEntre(d, p.fechaLimite))}` });
      for (let d = hoy; d <= fin; d = C.addDays(d, 1)) {
        if (d === p.fechaLimite) poner(d, { t: 'hoy', id: p.id, monto: saldo, txt: `${base} · vence hoy` });
        else if (d > p.fechaLimite) poner(d, { t: 'mora', id: p.id, monto: saldo, txt: `${base} · vencida hace ${dd(diasEntre(p.fechaLimite, d))}` });
      }
      continue;
    }
    const filas = e.cronograma.filas.length ? e.cronograma.filas : (p.fechaLimite ? [{ n: 0, fecha: p.fechaLimite, cuota: e.totalParaSaldar }] : []);
    const total = e.cronograma.filas.length;
    const antes = p.recordatorio?.activo === false ? null : Math.max(0, parseInt(p.recordatorio?.dias ?? a.diasRecordatorio ?? 3, 10));
    const cubre = e.pagado - e.moraPagada + e.devuelto;
    let acum = 0;
    const pendientes = [];
    for (const f of filas) {
      const ini = acum; acum += f.cuota;
      const pend = C.redondear(Math.max(0, Math.min(f.cuota, acum - Math.max(ini, cubre))), dec());
      if (pend > 0) pendientes.push({ ...f, pend });
    }
    const cuotaTxt = f => (f.n && total > 1 ? `cuota ${f.n} de ${total}` : total === 1 ? 'pago único' : 'saldo');
    for (let d = hoy; d <= fin; d = C.addDays(d, 1)) {
      const vencidas = pendientes.filter(f => f.fecha < d);
      if (vencidas.length) {
        const monto = vencidas.reduce((s, f) => s + f.pend, 0);
        poner(d, { t: 'mora', id: p.id, monto, txt: `${quien} · ${vencidas.length > 1 ? vencidas.length + ' cuotas' : cuotaTxt(vencidas[0])} · ${money(monto)} · en mora ${dd(diasEntre(vencidas[0].fecha, d))}` });
      }
      for (const f of pendientes) {
        if (f.fecha === d) poner(d, { t: 'hoy', id: p.id, monto: f.pend, txt: `${quien} · ${cuotaTxt(f)} · ${money(f.pend)} · vence hoy` });
        else if (antes && f.fecha > d && diasEntre(d, f.fecha) === antes) poner(d, { t: 'previo', id: p.id, monto: f.pend, txt: `${quien} · ${cuotaTxt(f)} · ${money(f.pend)} · faltan ${dd(antes)}` });
      }
    }
  }
  return out;
}

// ---------- Preparar la lista en Supabase ----------
const KEY = 'prestamos_avisos_v1';
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return String(h); };
export async function sincronizarAvisos({ forzar = false } = {}) {
  if (!S.syncActiva() || !['admin', 'socio'].includes(S.rol()) || !navigator.onLine) return null;
  const dias = construirAvisos();
  const h = hash(JSON.stringify(dias));
  let prev = {}; try { prev = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* nada */ }
  if (!forzar && prev.hash === h && prev.fecha === C.hoyISO()) return prev;
  await S.rpc('avisos_guardar', { p_dias: dias });
  const est = { hash: h, fecha: C.hoyISO(), enviada: new Date().toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify(est)); } catch { /* nada */ }
  return est;
}
let t;
export function programarAvisos() { clearTimeout(t); t = setTimeout(() => sincronizarAvisos().catch(e => console.warn('Avisos:', e.message)), 9000); }

// ---------- Este celular ----------
const b64aBytes = s => { const p = '='.repeat((4 - (s.length % 4)) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
export const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const instalada = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const soportaPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function suscripcionActual() {
  if (!soportaPush()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
function nombreDispositivo() {
  const u = navigator.userAgent;
  return /iPad/.test(u) || (esIOS() && !/iPhone/.test(u)) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Navegador';
}
/** Pide permiso y deja este celular inscrito. Debe llamarse desde un toque de la usuaria. */
export async function activarEnEsteCelular() {
  if (!soportaPush()) throw new Error(esIOS() && !instalada() ? 'En iPhone o iPad, primero agrega la app a la pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde el ícono.' : 'Este navegador no permite notificaciones.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('No diste permiso para notificaciones. Puedes activarlo en Configuración → Notificaciones → Mis Préstamos.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(VAPID_PUBLICA) });
  const j = sub.toJSON();
  await S.rpc('push_inscribir', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_dispositivo: nombreDispositivo() });
  await sincronizarAvisos({ forzar: true }).catch(() => null);
  return true;
}
export async function desactivarEnEsteCelular() {
  const sub = await suscripcionActual();
  if (sub) { await S.rpc('push_baja', { p_endpoint: sub.endpoint }).catch(() => null); await sub.unsubscribe(); }
}
export async function enviarPrueba() {
  await sincronizarAvisos({ forzar: true }).catch(() => null);
  return S.funcionServidor('avisos-prestamos', {});
}
export const leerConfig = () => S.rpc('avisos_config');
export const guardarConfig = cfg => S.rpc('avisos_config_guardar', { p_config: cfg });
