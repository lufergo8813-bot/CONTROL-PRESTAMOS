// Función "avisos-prestamos" (v2.21): envía a los celulares de la administradora y la socia
// la notificación con los cobros del día (lista preparada por la app en prestamos_avisos).
// - Tarea diaria (pg_cron, 8:00 a. m. Bogotá): llega con el encabezado x-cron-secret.
// - Prueba desde la app: llega con la sesión de la usuaria y solo se envía a sus celulares.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const TIPOS = ['previo', 'hoy', 'mora'];

type Item = { t: string; txt: string };
type Fila = { endpoint: string; p256dh: string; auth: string; rol: string; user_id: string; items: Item[]; config: Record<string, { activo?: boolean; tipos?: string[] }> };

function mensaje(items: Item[], prueba: boolean) {
  const orden = (t: string) => ({ mora: 0, hoy: 1, previo: 2 } as Record<string, number>)[t] ?? 3;
  const l = [...items].sort((a, b) => orden(a.t) - orden(b.t));
  const mora = l.filter(i => i.t === 'mora').length;
  const lineas = l.slice(0, 4).map(i => i.txt);
  if (l.length > 4) lineas.push(`y ${l.length - 4} más…`);
  return {
    title: `${prueba ? 'Prueba · ' : ''}Cobros de hoy (${l.length})${mora ? ` · ${mora} en mora` : ''}`,
    body: lineas.join('\n'),
    url: '#/cobros',
    tag: 'cobros-del-dia',
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ message: 'Método no permitido.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, servicio, { auth: { persistSession: false } });
    // claves guardadas en Vault (cifradas)
    const { data: sec, error: eSec } = await admin.rpc('prestamos_secretos');
    if (eSec || !sec?.prestamos_vapid_private) return resp({ message: 'Faltan las claves de los avisos.' }, 500);
    webpush.setVapidDetails(sec.prestamos_vapid_subject || 'mailto:avisos@misprestamos.app', sec.prestamos_vapid_public, sec.prestamos_vapid_private);

    // ¿Quién llama?
    let soloUsuaria: string | null = null, prueba = false;
    const cron = req.headers.get('x-cron-secret');
    if (cron) {
      if (cron !== sec.prestamos_cron_secret) return resp({ message: 'No autorizado.' }, 401);
    } else {
      const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const { data } = await admin.auth.getUser(jwt);
      if (!data?.user) return resp({ message: 'Sesión no válida. Vuelve a conectar la app.' }, 401);
      soloUsuaria = data.user.id; prueba = true;
    }

    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    const { data: filas, error } = await admin.rpc('avisos_para_enviar', { p_fecha: hoy, p_user: soloUsuaria });
    if (error) return resp({ message: 'No se pudo leer la lista de avisos: ' + error.message }, 500);

    let enviados = 0, omitidos = 0, fallidos = 0;
    for (const f of (filas || []) as Fila[]) {
      const cfg = f.config?.[f.rol] || {};
      if (!prueba && cfg.activo === false) { omitidos++; continue; }
      const tipos = Array.isArray(cfg.tipos) && cfg.tipos.length ? cfg.tipos : TIPOS;
      const items = (f.items || []).filter(i => tipos.includes(i.t));
      if (!items.length && !prueba) { omitidos++; continue; }
      const payload = items.length ? mensaje(items, prueba)
        : { title: 'Avisos activados', body: 'Hoy no hay cobros. Cuando haya, te llegarán así cada día a las 8:00 a. m.', url: '#/cobros', tag: 'cobros-prueba' };
      try {
        await webpush.sendNotification({ endpoint: f.endpoint, keys: { p256dh: f.p256dh, auth: f.auth } }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'normal' });
        enviados++;
        await admin.rpc('avisos_resultado', { p_endpoint: f.endpoint, p_ok: true });
      } catch (e) {
        fallidos++;
        const code = (e as { statusCode?: number })?.statusCode;
        await admin.rpc('avisos_resultado', { p_endpoint: f.endpoint, p_ok: false, p_borrar: code === 404 || code === 410 });
      }
    }
    return resp({ ok: true, fecha: hoy, enviados, omitidos, fallidos, dispositivos: (filas || []).length });
  } catch (e) {
    return resp({ message: String((e as Error)?.message || e) }, 500);
  }
});
