// Función "crear-usuario" (v2.16): la administradora crea el usuario de Supabase (correo + contraseña)
// y le da acceso a su espacio en un solo paso, sin entrar al panel de Supabase.
// Con accion "cambiar_clave" pone una contraseña nueva a alguien de su espacio (tabla miembros).
// Seguridad: exige la sesión de quien llama; solo pasa si esa persona es administradora (public.solo_admin)
// y el acceso se concede con public.dar_acceso usando la misma sesión, con todas sus verificaciones.
// Si dar_acceso falla, el usuario recién creado se borra para no dejar cuentas sueltas.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ message: 'Método no permitido.' }, 405);
  try {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return resp({ message: 'Falta la sesión. Vuelve a conectar la app.' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const comoQuienLlama = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
    const admin = createClient(url, servicio, { auth: { persistSession: false } });

    // 1. Solo la administradora
    const { error: eAdm } = await comoQuienLlama.rpc('solo_admin');
    if (eAdm) return resp({ message: 'Solo la administradora puede crear usuarios.' }, 403);

    // 2. Datos
    const b = await req.json().catch(() => ({}));

    // Cambiar la contraseña de alguien del espacio de la administradora (para volver a enviársela)
    if (b.accion === 'cambiar_clave') {
      const password = String(b.password || '');
      const destino = String(b.user_id || '');
      if (password.length < 8) return resp({ message: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
      // la lista de usuarios del espacio, con la sesión de la administradora (misma función que usa la app)
      const { data: lista, error: eLista } = await comoQuienLlama.rpc('usuarios_del_espacio');
      if (eLista) return resp({ message: 'No se pudo revisar la lista de usuarios: ' + eLista.message }, 400);
      const m = (lista || []).find((u: { user_id: string; rol: string }) => u.user_id === destino && u.rol !== 'admin');
      if (!m) return resp({ message: 'Esa persona no tiene acceso a tu espacio.' }, 403);
      const { error: eCl } = await admin.auth.admin.updateUserById(destino, { password });
      if (eCl) return resp({ message: 'No se pudo cambiar la contraseña: ' + eCl.message }, 400);
      return resp({ ok: true });
    }

    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const nombre = String(b.nombre || '').trim();
    const rol = String(b.rol || '');
    const persona = b.persona ? String(b.persona) : null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return resp({ message: 'Escribe un correo válido.' }, 400);
    if (!['socio', 'inventario', 'vendedor'].includes(rol)) return resp({ message: 'Rol no válido.' }, 400);

    // 3. Crear el usuario (si ya existe, se usa el que hay y su contraseña no cambia)
    //    Sin contraseña (volver a dar acceso a alguien que ya tenía usuario) no se crea nada.
    let creadoId: string | null = null;
    if (password) {
      if (password.length < 8) return resp({ message: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
      const { data: cu, error: eCrear } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nombre } });
      if (eCrear) {
        const existe = (eCrear as { code?: string }).code === 'email_exists' || /already|registered|exists/i.test(eCrear.message);
        if (!existe) return resp({ message: 'No se pudo crear el usuario: ' + eCrear.message }, 400);
      } else creadoId = cu.user?.id ?? null;
    }

    // 4. Dar el acceso con la sesión de la administradora (mismas reglas de siempre)
    const { data, error: eAcc } = await comoQuienLlama.rpc('dar_acceso', { p_email: email, p_rol: rol, p_nombre: nombre, p_persona: persona });
    if (eAcc) {
      if (creadoId) await admin.auth.admin.deleteUser(creadoId);
      const msg = /No existe un usuario/i.test(eAcc.message) ? 'Ese correo todavía no tiene usuario: escribe una contraseña para crearlo.' : eAcc.message;
      return resp({ message: msg }, 400);
    }
    return resp({ ok: true, creado: !!creadoId, existia: !creadoId, user_id: (data as { user_id?: string })?.user_id ?? null });
  } catch (e) {
    return resp({ message: String((e as Error)?.message || e) }, 500);
  }
});
