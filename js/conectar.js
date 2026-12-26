// "Conectar mi cuenta" (v2.22): para quien recibió acceso (vendedor, socia, inventario). Pega el mensaje de
// WhatsApp completo y la app saca sola la dirección del proyecto, la clave pública y el correo; solo falta la contraseña.
import * as S from './store.js';
import { $app, esc, q, toast, conBoton } from './comun.js';
import { icon } from './ui.js';

/** Lee los datos del mensaje que envía la app al dar acceso. */
export function leerMensajeAcceso(t = '') {
  const txt = String(t);
  const url = (txt.match(/https:\/\/[a-z0-9-]+\.supabase\.co/i) || [])[0] || '';
  const key = ((txt.match(/clave p[uú]blica:\s*([A-Za-z0-9._-]{20,})/i) || [])[1]) || ((txt.match(/\b(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/) || [])[1]) || '';
  const email = ((txt.match(/correo:\s*([^\s@]+@[^\s@]+\.[^\s@,;]+)/i) || [])[1]) || '';
  return { url, key, email: email.toLowerCase() };
}

export function vistaConectar() {
  if (S.syncActiva()) { location.hash = '#/ajustes'; return; }
  $app.innerHTML = `<div class="cabecera"><div><h1>Conectar mi cuenta</h1><p>Para quien recibió acceso a la app: vendedores, socia o inventario.</p></div></div>
    <form id="fcx" class="panel" novalidate>
      <label for="cxMsg"><b>1.</b> Copia el mensaje que te llegó por WhatsApp con tus datos y pégalo aquí</label>
      <textarea id="cxMsg" rows="5" placeholder="Mantén presionado aquí y toca Pegar"></textarea>
      <div id="cxDatos" class="cx-datos">
        <div><label for="cxUrl">Dirección del proyecto</label><input id="cxUrl" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://….supabase.co"></div>
        <div><label for="cxKey">Clave pública</label><input id="cxKey" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
        <div><label for="cxMail">Tu correo</label><input id="cxMail" type="email" autocomplete="username" autocapitalize="off"></div>
      </div>
      <label for="cxPass"><b>2.</b> Escribe tu contraseña (la de la imagen que te enviaron)</label>
      <input id="cxPass" type="password" autocomplete="current-password">
      <div class="acciones"><button class="btn pri" id="cxOk">${icon('nube')}Conectar</button></div>
      <p class="hint">Si no tienes el mensaje, pídeselo a la administradora. Tus datos quedan solo en este dispositivo.</p>
    </form>`;
  const f = q('#fcx');
  q('#cxMsg').addEventListener('input', () => {
    const d = leerMensajeAcceso(q('#cxMsg').value);
    if (d.url) q('#cxUrl').value = d.url;
    if (d.key) q('#cxKey').value = d.key;
    if (d.email) q('#cxMail').value = d.email;
    if (d.url && d.key && d.email) { toast('Listo: encontré tus datos. Ahora escribe tu contraseña'); setTimeout(() => q('#cxPass').focus(), 100); }
  });
  f.onsubmit = ev => {
    ev.preventDefault();
    const url = q('#cxUrl').value.trim(), key = q('#cxKey').value.trim(), email = q('#cxMail').value.trim(), pass = q('#cxPass').value;
    if (!url || !key || !email) return toast('Pega el mensaje con tus datos (o escribe dirección, clave y correo)', true);
    if (!pass) return toast('Escribe tu contraseña', true);
    conBoton(q('#cxOk'), async () => {
      try { await S.conectar(url, key, email, pass); }
      catch (e) { throw new Error(/invalid login|credentials/i.test(e.message) ? 'Correo o contraseña incorrectos. Revisa la contraseña de la imagen.' : e.message); }
      toast(`Conectado${S.syncCfg().nombre ? ', ' + S.syncCfg().nombre : ''}`);
      location.hash = '#/'; location.reload();
    });
  };
}
