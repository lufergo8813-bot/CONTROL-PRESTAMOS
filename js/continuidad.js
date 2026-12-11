// Continuidad: si el iPad (o el celular) cierra la app al cambiar de aplicación, al volver se retoma
// la misma pantalla, la posición en ella y lo que se estaba llenando en un formulario (hasta 12 horas).
// Se guarda solo en este dispositivo (localStorage); no se sincroniza.

const CLAVE = 'prestamos_continuidad_v1';
const VIGENCIA = 12 * 60 * 60 * 1000;

let activos = [];         // formularios abiertos: { clave, estado(), el, modal, tipo, ref, campos } (una pantalla y, encima, una ventana)
let pendiente = null;     // lo guardado al arrancar, mientras se retoma
const abridores = {};     // tipo -> (ref, estado) => abre el formulario en ventana
const vistas = {};        // nombre -> { leer(), poner(v) }: filtros y pestañas de una pantalla
let rolActual = () => '';

const elDe = a => (typeof a.el === 'function' ? a.el() : a.el);
const vivo = a => !!elDe(a)?.isConnected;
const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch { return null; } };
const escribir = v => { try { localStorage.setItem(CLAVE, JSON.stringify(v)); } catch { /* sin espacio: no pasa nada */ } };

/** Valores de los campos de un formulario (por name o id), para devolverlos tal cual. */
function camposDe(raiz) {
  const r = {};
  for (const el of raiz.querySelectorAll('input, select, textarea')) {
    const k = el.name || el.id;
    if (!k || el.type === 'file' || el.type === 'password' || el.type === 'search') continue;
    if (el.type === 'radio') { if (el.checked) r[k] = el.value; continue; }
    r[k] = el.type === 'checkbox' ? !!el.checked : el.value;
  }
  return r;
}
function ponerCampos(raiz, campos = {}) {
  for (const [k, v] of Object.entries(campos)) {
    const els = [...raiz.querySelectorAll(`[name="${CSS.escape(k)}"]`)];
    if (!els.length) { const x = raiz.querySelector('#' + CSS.escape(k)); if (x) els.push(x); }
    for (const el of els) {
      if (el.type === 'radio') { if (el.value !== v) continue; el.checked = true; }
      else if (el.type === 'checkbox') el.checked = !!v;
      else if (el.value !== v) el.value = v; else continue;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
}

/** Foto del momento: pantalla, posición, filtros y el formulario abierto. */
export function guardarAhora() {
  const modalAbierto = !document.querySelector('#modal')?.hidden;
  const borradores = [];
  activos = activos.filter(vivo);
  for (const a of activos) {
    if (a.modal && !modalAbierto) continue;
    try {
      const b = { clave: a.clave, modal: a.modal, tipo: a.tipo, ref: a.ref, estado: a.estado ? a.estado() : null, campos: a.campos ? camposDe(elDe(a)) : null };
      JSON.stringify(b); borradores.push(b);
    } catch { /* no se puede guardar este */ }
  }
  // lo que todavía no se ha retomado (la pantalla aún está cargando) no se pierde
  for (const b of pendiente?.borradores || []) if (!borradores.some(x => x.clave === b.clave)) borradores.push(b);
  const v = {};
  for (const [n, x] of Object.entries(vistas)) { try { v[n] = x.leer(); } catch { /* nada */ } }
  escribir({ hash: location.hash, scrollY: window.scrollY, modalScroll: modalAbierto ? document.querySelector('#modal .modal-box')?.scrollTop || 0 : 0, t: Date.now(), rol: rolActual(), vistas: v, borradores });
}

/**
 * Al arrancar la app: si se cerró hace menos de 12 horas, vuelve a la misma pantalla.
 * Devuelve true si va a retomar algo. Llamar antes de pintar la primera pantalla.
 */
export function iniciar({ rol } = {}) {
  if (rol) rolActual = rol;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarAhora(); });
  window.addEventListener('pagehide', guardarAhora);
  window.addEventListener('hashchange', () => setTimeout(guardarAhora, 0));
  let guardT; window.addEventListener('scroll', () => { clearTimeout(guardT); guardT = setTimeout(guardarAhora, 800); }, { passive: true });
  const s = leer();
  if (!s || Date.now() - s.t > VIGENCIA || (s.rol && s.rol !== rolActual())) return false;
  const sinRuta = !location.hash || location.hash === '#' || location.hash === '#/';
  if (!sinRuta && location.hash !== s.hash) return false; // abrió un enlace a otra pantalla: se respeta
  if (!s.hash || s.hash === '#' || s.hash === '#/') { if (!s.scrollY && !s.borradores?.length) return false; }
  else if (sinRuta) history.replaceState(null, '', s.hash);
  pendiente = s;
  for (const [n, val] of Object.entries(s.vistas || {})) { try { vistas[n]?.poner(val); } catch { /* nada */ } }
  return true;
}

/** Después de pintar la primera pantalla: posición y formulario en ventana. */
export function despuesDePintar() {
  const s = pendiente; if (!s) return;
  const b = (s.borradores || []).find(x => x.modal);
  let intentos = 0;
  const abrir = () => {
    if (!b || !pendiente?.borradores?.includes(b)) return;
    if (!abridores[b.tipo]) { if (++intentos < 20) setTimeout(abrir, 150); return; } // la pantalla aún está cargando
    try { abridores[b.tipo](b.ref, b.estado); } catch (e) { console.warn('Continuidad:', e); }
  };
  abrir();
  let n = 0;
  const ir = () => {
    window.scrollTo(0, s.scrollY || 0);
    const box = document.querySelector('#modal:not([hidden]) .modal-box'); if (box && s.modalScroll) box.scrollTop = s.modalScroll;
    if (++n < 6 && Math.abs(window.scrollY - (s.scrollY || 0)) > 4) setTimeout(ir, 150);
  };
  requestAnimationFrame(() => setTimeout(ir, 60));
  setTimeout(() => { if (pendiente === s) pendiente = null; }, 4000);
}

/**
 * Un formulario avisa que está abierto. Si hay un borrador guardado para la misma clave, lo devuelve
 * (estado) y, si se pidió, vuelve a poner los valores de los campos.
 * opciones: { el (form o caja, o una función que lo devuelve), modal, tipo, ref, campos: true para guardar/poner los valores de los campos }
 */
export function borrador(clave, estado, { el, modal = false, tipo = null, ref = null, campos = false } = {}) {
  activos = activos.filter(a => vivo(a) && a.clave !== clave && !(modal && a.modal));
  activos.push({ clave, estado, el, modal, tipo, ref, campos });
  const lista = pendiente?.borradores || [];
  const b = lista.find(x => x.clave === clave);
  if (!b) return null;
  pendiente.borradores = lista.filter(x => x !== b);
  if (campos && b.campos) setTimeout(() => { const r = typeof el === 'function' ? el() : el; if (r) ponerCampos(r, b.campos); }, 0);
  setTimeout(() => avisoRetomado(clave), 50);
  return b.estado || {};
}
/** El formulario se guardó: no hay nada que retomar. */
export function soltar(clave) {
  activos = activos.filter(a => a.clave !== clave);
  const s = leer(); if (s?.borradores?.length) escribir({ ...s, borradores: s.borradores.filter(b => b.clave !== clave) });
}
export const registrarAbridor = (tipo, fn) => (abridores[tipo] = fn);
export const registrarVista = (nombre, leerFn, ponerFn) => (vistas[nombre] = { leer: leerFn, poner: ponerFn });

function avisoRetomado(clave) {
  document.querySelector('.retomado')?.remove();
  const d = document.createElement('div');
  d.className = 'retomado'; d.setAttribute('role', 'status');
  d.innerHTML = '<span>Seguimos con lo que estabas llenando.</span><button type="button">Descartar</button>';
  d.querySelector('button').onclick = () => {
    d.remove(); soltar(clave);
    location.reload();
  };
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 9000);
}
