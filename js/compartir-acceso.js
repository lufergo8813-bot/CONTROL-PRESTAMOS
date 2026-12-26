// Compartir el acceso de un usuario nuevo por WhatsApp (v2.16):
// 1) un mensaje de texto con la dirección de la app, el proyecto, la clave pública y su correo;
// 2) aparte, una imagen con la contraseña, para enviarla en WhatsApp como "ver una vez".
// La contraseña no se guarda en ninguna parte: solo vive mientras la ventana está abierta.
import * as S from './store.js';
import { esc, q, modal, toast } from './comun.js';
import { icon } from './ui.js';

/** Número para WhatsApp: si es un celular colombiano de 10 dígitos, se antepone 57. */
export function numeroWA(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  return d.length === 10 && d.startsWith('3') ? '57' + d : d;
}

export function textoAcceso({ nombre, email }) {
  const c = S.syncCfg();
  return [
    `Hola${nombre ? ' ' + nombre : ''}, estos son tus datos para entrar a la app Mis Préstamos.`,
    '1) Abre el enlace de la App y agrégala a tu pantalla de inicio (te envío la guía con imágenes).',
    '2) Abre la app desde el ícono, toca "Conectar mi cuenta" y pega este mensaje completo.',
    '3) Escribe la contraseña que te envío aparte.',
    '',
    `App: ${new URL('.', location.href).href}`,
    `Dirección del proyecto: ${c.url}`,
    `Clave pública: ${c.key}`,
    `Correo: ${String(email).toLowerCase()}`,
    'Contraseña: te la envío aparte.',
  ].join('\n');
}

/** Abre WhatsApp con el texto (al número si lo hay; si no, WhatsApp pide el contacto). */
export function enviarTextoWA(texto, tel) {
  const url = `https://wa.me/${numeroWA(tel)}?text=${encodeURIComponent(texto)}`;
  if (!window.open(url, '_blank')) location.href = url;
}

/** Imagen PNG con la contraseña. */
export async function imagenClave({ nombre, email, pass }) {
  const W = 1080, H = 720, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#f5f3ff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffffff';
  const r = 36, x = 60, y = 60, w = W - 120, h = H - 120;
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill();
  const fuente = '"Nunito", "Segoe UI", system-ui, -apple-system, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#6d5bd0'; g.font = `700 40px ${fuente}`; g.fillText('Mis Préstamos', W / 2, 160);
  g.fillStyle = '#5b5677'; g.font = `500 34px ${fuente}`; g.fillText(`Contraseña de ${nombre || String(email).toLowerCase()}`, W / 2, 240);
  // contraseña: lo más grande que quepa
  let t = 92; g.font = `800 ${t}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  while (g.measureText(pass).width > w - 100 && t > 36) { t -= 4; g.font = `800 ${t}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; }
  g.fillStyle = '#2e2a47'; g.fillText(pass, W / 2, 390);
  g.fillStyle = '#5b5677'; g.font = `500 32px ${fuente}`; g.fillText(`Correo: ${String(email).toLowerCase()}`, W / 2, 480);
  g.fillStyle = '#8a85a3'; g.font = `500 26px ${fuente}`;
  g.fillText('Escríbela en Ajustes → Sincronización. No la compartas con nadie.', W / 2, 580);
  return new Promise(ok => cv.toBlob(b => ok(b), 'image/png'));
}

/** Abre el menú de compartir del iPad con la imagen (o la descarga si el navegador no puede compartir archivos). */
export async function compartirImagen(blob, nombreArchivo) {
  const file = new File([blob], nombreArchivo, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'compartida'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelada'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombreArchivo; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('Imagen descargada: envíala por WhatsApp como "ver una vez"');
  return 'descargada';
}

/**
 * Ventana para enviar los datos y la contraseña por WhatsApp.
 * soloClave: true cuando se cambió la contraseña (los demás datos ya los tiene).
 */
export function ventanaCompartir({ nombre, email, pass, tel, soloClave = false, titulo = 'Acceso concedido', aviso = '' }) {
  const nom = nombre || String(email).toLowerCase();
  let veces = 0;
  modal(`<h2>${esc(titulo)}</h2>${aviso}
    <p>Envíale a ${esc(nom)} ${soloClave ? 'su nueva contraseña' : 'sus datos en dos mensajes'} por WhatsApp:</p>
    ${soloClave ? '' : `<div class="paso-wa"><b>Guía para instalar</b><small>Dos imágenes (iPhone y Android) que explican cómo agregar la app a la pantalla de inicio y conectar la cuenta.</small>
      <button class="btn" id="waGuia">${icon('pdf')}Enviar guía en imágenes</button></div>`}
    ${soloClave ? '' : `<div class="paso-wa"><b>1. Datos de la app</b><small>Mensaje de texto con la dirección de la app, el proyecto, la clave pública y su correo. La contraseña va aparte.</small>
      <button class="btn" id="waTexto">${icon('correo')}Enviar datos por WhatsApp</button></div>`}
    <div class="paso-wa"><b>${soloClave ? '' : '2. '}Contraseña en imagen</b><small>Se abre el menú de compartir: elige WhatsApp y a ${esc(nom)}. <b>Antes de enviar, toca el ① junto al botón de enviar</b> para que sea de una sola vista.</small>
      <button class="btn pri" id="waClave">${icon('pdf')}Enviar contraseña en imagen</button><small id="waVeces" class="muted"></small></div>
    <details class="ver-clave"><summary>Ver la contraseña aquí</summary><p class="clave-grande">${esc(pass)}</p></details>
    <p class="hint">La contraseña no queda guardada. Puedes enviarla las veces que necesites mientras esta ventana esté abierta; después, usa "Nueva contraseña" en Usuarios.</p>
    <div class="acciones"><button class="btn ghost" data-cerrar>Listo</button></div>`, box => {
    q('#waGuia', box)?.addEventListener('click', () => compartirGuias().catch(e => toast(e.message, true)));
    if (q('#waTexto', box)) q('#waTexto', box).onclick = () => enviarTextoWA(textoAcceso({ nombre, email }), tel);
    q('#waClave', box).onclick = async () => {
      const blob = await imagenClave({ nombre, email, pass });
      const r = await compartirImagen(blob, `Contrasena_${nom.replace(/[^\w]+/g, '_')}.png`);
      if (r !== 'cancelada') { veces++; q('#waVeces', box).textContent = `Enviada ${veces} ${veces === 1 ? 'vez' : 'veces'}. Puedes enviarla otra vez si la necesita.`; }
    };
  });
}

/** Envía las dos imágenes de la guía de instalación (iPhone y Android). */
export async function compartirGuias() {
  const nombres = ['guia-iphone.png', 'guia-android.png'];
  const files = await Promise.all(nombres.map(async n => { const r = await fetch('icons/' + n); if (!r.ok) throw new Error('No se encontró la guía ' + n); return new File([await r.blob()], 'Guia_Mis_Prestamos_' + n.replace('guia-', ''), { type: 'image/png' }); }));
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files, text: 'Guía para instalar Mis Préstamos en tu celular' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }
  toast('Guías descargadas: envíalas por WhatsApp');
}
