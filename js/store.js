import * as Fotos from './fotos.js';
// Almacenamiento local (offline) + sincronización opcional con Supabase (REST, sin librerías).
// Cada registro: { id, updatedAt, deleted, _dirty, ...datos }. Conflictos: gana el cambio más reciente.

const KEY = 'prestamos_db_v1';
const CFG_KEY = 'prestamos_sync_v1'; // credenciales de sync: SOLO en este dispositivo, nunca se sincronizan
export const COLECCIONES = ['personas', 'cuentas', 'prestamos', 'abonos', 'envios', 'ajustes', 'prestamistas', 'pagares', 'productos', 'auditorias', 'reportes', 'vista_vendedor', 'pagos_propietarios', 'kits'];

const vacio = () => Object.fromEntries(COLECCIONES.map(c => [c, {}]));
let db = cargar();
const oyentes = new Set();

function cargar() {
  try { return { ...vacio(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return vacio(); }
}
function persistir() {
  localStorage.setItem(KEY, JSON.stringify(db));
  oyentes.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}
export const onChange = fn => (oyentes.add(fn), () => oyentes.delete(fn));
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const ahora = () => new Date().toISOString();

export function listar(col, { incluirBorrados = false } = {}) {
  return Object.values(db[col] || {}).filter(r => incluirBorrados || !r.deleted);
}
export const obtener = (col, id) => (db[col] || {})[id] || null;

export function guardar(col, obj) {
  const id = obj.id || uid();
  const previo = db[col][id] || {};
  const rec = { ...previo, ...obj, id, creado: previo.creado || obj.creado || ahora(), updatedAt: ahora(), _dirty: true };
  db[col][id] = rec;
  persistir();
  programarSync();
  return rec;
}
/** Guarda o marca como borrados varios registros de una vez (una sola escritura en el dispositivo). */
export function guardarLote(col, objs = [], borrarIds = []) {
  if (!objs.length && !borrarIds.length) return;
  const t = ahora();
  for (const obj of objs) { const id = obj.id || uid(); const previo = db[col][id] || {}; db[col][id] = { ...previo, ...obj, id, creado: previo.creado || t, updatedAt: t, _dirty: true }; }
  for (const id of borrarIds) if (db[col][id]) db[col][id] = { ...db[col][id], deleted: true, updatedAt: t, _dirty: true };
  persistir(); programarSync();
}
export function borrar(col, id) {
  if (!db[col][id]) return;
  db[col][id] = { ...db[col][id], deleted: true, updatedAt: ahora(), _dirty: true };
  persistir();
  programarSync();
}

// ---------- Ajustes (registro único sincronizable) ----------
const AJ_ID = 'ajustes-generales';
export const AJUSTES_DEF = {
  prestamistaNombre: '', prestamistaDoc: '', prestamistaTel: '', prestamistaEmail: '', ciudad: '',
  moneda: 'COP', locale: 'es-CO', decimales: 0,
  mailerUrl: '', mailerToken: '', remitenteNombre: 'Control de Préstamos', replyTo: '', copiaOculta: '', correoInformes: '',
  recordatoriosActivos: true, diasRecordatorio: 3, diasAlertaVencimiento: 30, mensajeRecordatorio: '', usura: {}, usuraLeida: '',
  comisionDefecto: 30,
  catalogoVendedores: true,
  piePdf: 'Documento informativo generado por el sistema de control de préstamos. Verifique los valores antes de realizar pagos.',
};
export const ajustes = () => {
  if (rol() === 'vendedor') { const v = listar('vista_vendedor').find(x => x.tipo === 'ajustes') || {}; const { tipo, id, ...resto } = v; return { ...AJUSTES_DEF, ...resto }; }
  return { ...AJUSTES_DEF, ...(obtener('ajustes', AJ_ID) || {}) };
};
export const guardarAjustes = a => guardar('ajustes', { ...a, id: AJ_ID });

// ---------- Respaldo ----------
export function exportarJSON() {
  return JSON.stringify({ app: 'control-prestamos', version: 1, exportado: ahora(), datos: db }, null, 2);
}
export function importarJSON(texto) {
  const j = JSON.parse(texto);
  if (j.app !== 'control-prestamos' || !j.datos) throw new Error('El archivo no es un respaldo de esta app.');
  let n = 0;
  for (const col of COLECCIONES) {
    for (const rec of Object.values(j.datos[col] || {})) {
      const loc = db[col][rec.id];
      if (!loc || String(rec.updatedAt) > String(loc.updatedAt)) { db[col][rec.id] = { ...rec, _dirty: true }; n++; }
    }
  }
  persistir(); programarSync();
  return n;
}

// ---------- Sincronización con Supabase ----------
export const syncCfg = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch { return {}; } };
const setSyncCfg = c => localStorage.setItem(CFG_KEY, JSON.stringify(c));
export const syncActiva = () => { const c = syncCfg(); return !!(c.activa && c.url && c.key && c.session?.refresh_token); };
export let syncEstado = { msg: 'Sincronización desactivada', ok: null, ultima: syncCfg().ultima || null };
const setEstado = (msg, ok) => { syncEstado = { msg, ok, ultima: syncCfg().ultima || null }; oyentes.forEach(fn => fn()); };

async function auth(url, key, grant, body) {
  const r = await fetch(`${url}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || j.message || `Error de autenticación (${r.status})`);
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (j.expires_in || 3600) * 1000, email: j.user?.email };
}

/** Acepta la dirección del proyecto aunque venga con /rest/v1, /auth/v1 o copiada del panel de Supabase. */
export function normalizarUrl(url) {
  const t = String(url || '').trim();
  const panel = t.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (panel) return `https://${panel[1].toLowerCase()}.supabase.co`;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); return u.origin; } catch { return t.replace(/\/+$/, ''); }
}

/** Inicia sesión y activa la sincronización en este dispositivo. */
export async function conectar(url, key, email, password) {
  url = normalizarUrl(url);
  const session = await auth(url, key.trim(), 'password', { email: email.trim(), password });
  setSyncCfg({ url, key: key.trim(), session, activa: true, cursor: null, ultima: null });
  let acceso;
  try { acceso = await rpc('mi_acceso'); }
  catch (e) { setSyncCfg({}); throw new Error('La base de datos no está actualizada: ejecute de nuevo supabase/schema.sql en Supabase. (' + e.message + ')'); }
  if (!acceso || acceso.rol === 'sin_acceso') { setSyncCfg({}); throw new Error('Tu usuario todavía no tiene acceso. Pide a la administradora que te lo dé en Ajustes > Usuarios y dispositivos.'); }
  setSyncCfg({ ...syncCfg(), rol: acceso.rol, nombre: acceso.nombre || '', espacio: acceso.espacio, persona: acceso.persona || null });
  // Marcar lo local como pendiente para subirlo la primera vez (solo lo que su rol puede escribir)
  for (const col of COLECCIONES) if (puedeEscribir(col)) for (const r of Object.values(db[col])) r._dirty = true;
  persistir();
  return sincronizar();
}
/** Rol en la sincronización: 'admin' (o sin sincronizar), 'socio', 'inventario', 'vendedor'. */
export const rol = () => { const c = syncCfg(); if (c.rol === 'sin_acceso') return 'sin_acceso'; return syncActiva() ? c.rol || 'admin' : 'admin'; };
/** Borra todos los datos guardados en este dispositivo (se usa al quitar o cerrar el acceso de un colaborador). */
export async function borrarDatosLocales() {
  db = vacio(); localStorage.removeItem(KEY); localStorage.removeItem(CFG_KEY); localStorage.removeItem('prestamos_agenda_v1');
  await new Promise(ok => { const r = indexedDB.deleteDatabase('prestamos_fotos'); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  persistir();
}
const ESCRITURA = { inventario: ['productos', 'auditorias'], vendedor: ['reportes'] };
// vista_vendedor: la escribe el servidor, salvo el catálogo general que publican la administradora y la socia
/** Qué colecciones sube este dispositivo según su rol (la base de datos lo vuelve a verificar). */
export const puedeEscribir = col => (col === 'vista_vendedor' ? ['admin', 'socio'].includes(rol()) : !ESCRITURA[rol()] || ESCRITURA[rol()].includes(col));
/** Llama una función de la base de datos (solo con sincronización activa). */
export async function rpc(fn, args = {}) {
  return rest(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
}
export function desconectar() {
  setSyncCfg({});
  setEstado('Sincronización desactivada', null);
}

// Renovación de la sesión (cada hora). Una sola a la vez: si varias peticiones la necesitan al mismo
// tiempo, esperan la misma. Supabase invalida un token de renovación usado, así que dos renovaciones
// simultáneas daban "Invalid Refresh Token: Already Used" y la sesión del dispositivo quedaba dañada.
let renovando = null;
const MSG_VENCIDA = 'Tu sesión se cerró. Toca "Entrar de nuevo" y escribe tu contraseña; no se pierde nada.';
function renovar() {
  if (renovando) return renovando;
  const hacer = async () => {
    const c = syncCfg(); // leer de nuevo: otra pestaña pudo haberla renovado
    if (c.sesionVencida) throw new Error(MSG_VENCIDA);
    if (c.session.expira - Date.now() >= 60000) return c.session;
    const usado = c.session.refresh_token;
    try {
      const session = await auth(c.url, c.key, 'refresh_token', { refresh_token: usado });
      setSyncCfg({ ...syncCfg(), session: { ...session, email: session.email || c.session.email } });
      return syncCfg().session;
    } catch (e) {
      const c2 = syncCfg();
      if (c2.session?.refresh_token !== usado && c2.session.expira - Date.now() > 60000) return c2.session; // la renovó otra pestaña
      if (/refresh.?token|already used|not found|invalid grant|session/i.test(e.message)) {
        setSyncCfg({ ...c2, sesionVencida: true });
        throw new Error(MSG_VENCIDA);
      }
      throw e; // sin internet u otro problema: se reintenta después
    }
  };
  renovando = (navigator.locks?.request ? navigator.locks.request('prestamos-renovar-sesion', hacer) : hacer()).finally(() => { renovando = null; });
  return renovando;
}
async function token() {
  const c = syncCfg();
  if (c.sesionVencida) throw new Error(MSG_VENCIDA);
  if (c.session.expira - Date.now() < 60000) return (await renovar()).access_token;
  return c.session.access_token;
}
export const sesionVencida = () => !!syncCfg().sesionVencida;
export const correoSesion = () => syncCfg().session?.email || '';
/** Volver a entrar con la contraseña cuando la sesión se cerró. No borra ni cambia los datos del dispositivo. */
export async function reconectar(password, email) {
  const c = syncCfg();
  const session = await auth(c.url, c.key, 'password', { email: (email || c.session?.email || '').trim(), password });
  setSyncCfg({ ...syncCfg(), session, sesionVencida: false });
  return sincronizar();
}
async function rest(path, opts = {}) {
  const c = syncCfg();
  const r = await fetch(`${c.url}/rest/v1/${path}`, {
    ...opts, headers: { apikey: c.key, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (!r.ok) throw new Error(await mensajeError(r));
  return r.status === 204 ? null : r.json().catch(() => null);
}
/** Mensaje de error entendible: el texto que manda la base de datos, sin el código técnico. */
async function mensajeError(r) {
  const t = await r.text().catch(() => '');
  try { const j = JSON.parse(t); if (j?.message) return j.message; } catch { /* no es JSON */ }
  return `Supabase ${r.status}: ${t.slice(0, 200)}`;
}
/** Llama una función del servidor de Supabase (Edge Function) con la sesión de este dispositivo. */
export async function funcionServidor(nombre, body = {}) {
  const c = syncCfg();
  const r = await fetch(`${c.url}/functions/v1/${nombre}`, {
    method: 'POST', headers: { apikey: c.key, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (r.status === 404) throw new Error('Falta instalar en Supabase la función "' + nombre + '".');
  if (!r.ok) throw new Error(await mensajeError(r));
  return r.json().catch(() => null);
}

let enCurso = null, temporizador = null;
function programarSync() {
  if (!syncActiva()) return;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => sincronizar().catch(() => {}), 1500);
}

export function sincronizar() {
  if (!syncActiva()) return Promise.resolve(false);
  if (!navigator.onLine) { setEstado('Sin conexión: los cambios se guardan y se subirán después', false); return Promise.resolve(false); }
  if (enCurso) return enCurso;
  enCurso = (async () => {
    try {
      setEstado('Sincronizando…', null);
      // 0) Confirmar que el usuario sigue teniendo acceso (la administradora pudo quitarlo)
      const acc = await rpc('mi_acceso').catch(() => null);
      if (acc && acc.rol === 'sin_acceso') {
        const c0 = syncCfg(); c0.activa = false; c0.rol = 'sin_acceso'; setSyncCfg(c0);
        setEstado('La administradora quitó el acceso de este usuario. La sincronización se detuvo.', false);
        return false;
      }
      if (acc && (acc.rol !== syncCfg().rol || (acc.persona || null) !== (syncCfg().persona || null))) { const c1 = syncCfg(); c1.rol = acc.rol; c1.nombre = acc.nombre || ''; c1.persona = acc.persona || null; setSyncCfg(c1); }
      const c = syncCfg();
      // 1) Descargar cambios remotos desde el último cursor (synced_at lo pone el servidor)
      // Se descarga por páginas pequeñas (las fotos pesan) y se guarda el avance después de cada página,
      // así una conexión lenta no obliga a empezar de cero ni el servidor corta la consulta por tiempo.
      let cursor = c.cursor, pagina, recibidos = 0;
      const TAM = 25;
      do {
        const filtro = cursor ? `&synced_at=gt.${encodeURIComponent(cursor)}` : '';
        pagina = await rest(`registros?select=id,coleccion,data,updated_at,deleted,synced_at${filtro}&order=synced_at.asc&limit=${TAM}`);
        for (const r of pagina) {
          if (r.coleccion === 'fotos') { if (!r.deleted) await Fotos.recibir(r.id, r.data, r.updated_at); cursor = r.synced_at; continue; }
          if (!COLECCIONES.includes(r.coleccion)) { cursor = r.synced_at; continue; }
          const loc = db[r.coleccion][r.id];
          if (!loc || new Date(r.updated_at) >= new Date(loc.updatedAt)) {
            db[r.coleccion][r.id] = { ...r.data, id: r.id, updatedAt: r.updated_at, deleted: r.deleted, _dirty: false };
          }
          cursor = r.synced_at;
        }
        recibidos += pagina.length;
        if (pagina.length) { const cp = syncCfg(); cp.cursor = cursor; setSyncCfg(cp); persistir(); }
        if (pagina.length === TAM) setEstado(`Descargando… ${recibidos} registros`, null);
      } while (pagina.length === TAM);
      // 2) Subir cambios locales pendientes
      const pendientes = [];
      for (const col of COLECCIONES) if (puedeEscribir(col)) for (const r of Object.values(db[col])) if (r._dirty) {
        const { _dirty, ...data } = r;
        pendientes.push({ id: r.id, coleccion: col, data, updated_at: r.updatedAt, deleted: !!r.deleted });
      }
      for (let i = 0; i < pendientes.length; i += 200) {
        await rest('registros?on_conflict=id', {
          method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(pendientes.slice(i, i + 200)),
        });
      }
      pendientes.forEach(p => { if (db[p.coleccion][p.id]?.updatedAt === p.updated_at) db[p.coleccion][p.id]._dirty = false; });
      // 3) Fotos de productos (de a pocas, son pesadas)
      const fotos = (await Fotos.pendientes().catch(() => []));
      for (let i = 0; i < fotos.length; i += 10) {
        const lote = fotos.slice(i, i + 10);
        await rest('registros?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(lote.map(f => ({ id: f.id, coleccion: 'fotos', data: { img: f.img, mini: f.mini }, updated_at: f.updatedAt, deleted: false }))) });
        for (const f of lote) await Fotos.marcarEnviada(f.id, f.updatedAt);
      }
      const c2 = syncCfg(); c2.cursor = cursor; c2.ultima = ahora(); setSyncCfg(c2);
      persistir();
      setEstado(`Sincronizado (${pendientes.length} enviados)`, true);
      return true;
    } catch (e) {
      setEstado('Error de sincronización: ' + e.message, false);
      throw e;
    } finally { enCurso = null; }
  })();
  return enCurso;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => programarSync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') programarSync(); });
  if (syncActiva()) setTimeout(() => sincronizar().catch(() => {}), 500);
}
