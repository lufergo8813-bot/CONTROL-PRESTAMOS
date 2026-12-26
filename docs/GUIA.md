# Guía de instalación paso a paso

Tiempo estimado: 45–60 minutos la primera vez. Costo: $0 (GitHub, Supabase y Gmail en planes gratuitos).

| Paso | Qué logra | ¿Obligatorio? |
|---|---|---|
| 1 | Repositorio en GitHub | Sí |
| 2 | App publicada e instalada en celular y PC | Sí |
| 3 | Sincronización celular ↔ computador (Supabase) | Opcional |
| 4 | Envío de PDF desde un correo dedicado (Gmail + Apps Script) | Opcional |

---

## Paso 1. Crear el repositorio en GitHub

1. Cree una cuenta en <https://github.com> (si no la tiene).
2. Entre a <https://github.com/new>:
   - **Repository name:** `control-prestamos`
   - **Visibility:** *Public* (GitHub Pages gratuito exige repositorio público; el **código** queda visible, pero **sus datos nunca se suben** al repositorio: viven en su dispositivo y, si lo activa, en su Supabase privado).
   - No marque “Add a README”.
   - Clic en **Create repository**.
3. Suba los archivos. Opción A (recomendada, con Git instalado — <https://git-scm.com/download/win>). En la carpeta descomprimida, abra una terminal (clic derecho → *Abrir en Terminal*) y ejecute:
   ```bash
   git remote add origin https://github.com/SU_USUARIO/control-prestamos.git
   git push -u origin main
   ```
   El paquete ya trae el repositorio Git inicializado con el primer commit.
   Opción B (sin Git): en la página del repositorio vacío, clic en **uploading an existing file**, arrastre **el contenido** de la carpeta (no la carpeta) y clic en **Commit changes**.

> ¿Prefiere repositorio privado? Use Cloudflare Pages o Netlify (gratis con repositorios privados) en lugar del Paso 2: conecte el repositorio, sin comando de build, carpeta de salida `/`.

## Paso 2. Publicar e instalar la app

1. En el repositorio: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
2. Espere 1–2 minutos. La dirección será `https://SU_USUARIO.github.io/control-prestamos/`.
3. Ábrala en el computador y verifique: cree una cuenta (Personas → Mis cuentas), una persona y un préstamo de prueba, y pulse **PDF condiciones**.
4. Instalar:
   - **Android (Chrome):** menú ⋮ → **Instalar app** (o *Agregar a pantalla principal*).
   - **iPhone (Safari):** botón Compartir → **Agregar a inicio**.
   - **Windows (Chrome o Edge):** icono de instalar en la barra de direcciones → **Instalar**.
5. Vaya a **Ajustes** y complete sus datos de prestamista (aparecen en los PDF).

Sin el Paso 3, cada dispositivo tiene sus propios datos. Use **Ajustes → Descargar respaldo** con frecuencia.

## Paso 3. Sincronización entre celular y computador (Supabase)

1. Cree una cuenta en <https://supabase.com> → **New project**. Nombre: `prestamos`; región: la más cercana (p. ej. *South America (São Paulo)*); guarde la contraseña de la base de datos en un lugar seguro.
2. **SQL Editor → New query** → pegue todo el contenido de `supabase/schema.sql` → **Run**. Debe decir *Success*.
3. **Authentication → Users → Add user → Create new user**: su correo y una contraseña fuerte, con **Auto Confirm User** marcado.
4. **Authentication → Sign In / Providers** (o *Settings*): desactive **Allow new users to sign up**. Así nadie más puede crear usuarios en su proyecto.
5. **Project Settings → API Keys** (o *Data API*): copie la **Project URL** (`https://xxxx.supabase.co`) y la clave **anon public** o **publishable**. **Nunca** use la clave `service_role`/`secret` en la app.
6. En la app, en cada dispositivo: **Ajustes → Sincronización** → URL, clave, su correo y contraseña → **Conectar y sincronizar**.
   - Empiece por el dispositivo que ya tiene datos; luego conecte el otro.

Funcionamiento: la app guarda primero en el dispositivo (funciona sin internet) y sincroniza automáticamente al guardar, al recuperar la conexión y al abrirla. Si el mismo registro se edita en dos dispositivos sin conexión, prevalece la edición más reciente.

> El plan gratuito de Supabase **pausa el proyecto tras ~7 días sin uso**. Se reactiva desde el panel (*Restore project*). Mientras tanto la app sigue funcionando con los datos locales.

## Paso 4. Envío por correo desde una cuenta dedicada

Los correos saldrán desde una cuenta de Gmail nueva (no la personal) y quedarán en su carpeta *Enviados* como constancia.

1. Cree una cuenta de Gmail con nombre profesional, p. ej. `prestamos.sunombre@gmail.com`. Use una ventana de incógnito o un perfil de navegador distinto para no mezclarla con su cuenta personal.
2. Con **esa** cuenta, entre a <https://script.google.com> → **Nuevo proyecto** → nómbrelo `Prestamos Mailer`.
3. Borre el contenido de `Código.gs` y pegue todo `apps-script/Code.gs`. Guarde (Ctrl+S).
4. En la barra superior seleccione la función **`generarToken`** → **Ejecutar** → **Revisar permisos** → elija la cuenta dedicada → *Configuración avanzada* → *Ir a Prestamos Mailer (no seguro)* → **Permitir**. (El aviso aparece porque el script es suyo y no está verificado por Google.)
   - Abra **Registro de ejecución** y copie el valor que aparece después de `TOKEN:`.
5. Seleccione **`probarEnvio`** → **Ejecutar** → autorice el envío de correo. Debe llegarle un correo de prueba a la cuenta dedicada.
6. **Implementar → Nueva implementación** → engranaje → **Aplicación web**:
   - Descripción: `v1`
   - **Ejecutar como:** *Yo (cuenta dedicada)*
   - **Quién tiene acceso:** *Cualquier usuario* (necesario para que la app pueda llamarlo; el TOKEN es lo que lo protege).
   - **Implementar** → copie la **URL de la aplicación web** (termina en `/exec`).
7. En la app → **Ajustes → Servicio de correo**: pegue URL y TOKEN; nombre visible del remitente (p. ej. *Juan Pérez – Préstamos*); **Responder a**: déjelo vacío para que las respuestas lleguen a la cuenta dedicada; **Copia oculta**: opcional, si quiere recibir copia. **Guardar ajustes → Probar conexión.**
8. Pruebe: abra un préstamo → **Enviar por correo** → envíese el estado de cuenta a usted mismo.

Opcional: cree una hoja de Google Sheets en la cuenta dedicada, copie su ID (la parte larga de la URL) y agréguelo en Apps Script → ⚙ *Configuración del proyecto* → *Propiedades del script* → `LOG_SHEET_ID`. Cada envío quedará registrado allí.

Si modifica `Code.gs`: **Implementar → Gestionar implementaciones → ✎ → Versión: Nueva versión → Implementar** (la URL no cambia).

Límite: Gmail gratuito permite ~100 destinatarios por día desde Apps Script. Para una dirección con dominio propio (p. ej. `cobros@sudominio.com`) vea `docs/DECISIONES.md`.

## Paso 6. Actualizar a la versión 2 (pagaré, mora, recordatorios, consignación, informes)

**6.1 Subir los archivos nuevos a GitHub.** En el repositorio: **Add file → Upload files** → arrastre **todo el contenido** de la carpeta (archivos y carpetas) → **Commit changes**. GitHub reemplaza los que tienen el mismo nombre. Verifique que aparezcan `firmar.html` y, dentro de `js`, los archivos nuevos (`comun.js`, `legal.js`, `pagare-ui.js`, etc.).

**6.2 Actualizar el cartero (Apps Script)** en la ventana de la cuenta dedicada (versión 3: incluye el envío del Excel del inventario):
1. Abra el proyecto **Prestamos Mailer**, seleccione todo el código (Ctrl + A), bórrelo y pegue el nuevo `apps-script/Code.gs`. Guarde.
2. Seleccione la función **`instalarRecordatorios`** → **Ejecutar**. Google pedirá permisos nuevos (Drive, conexión a servicios externos y ejecución programada): **Revisar permisos → Configuración avanzada → Ir a Prestamos Mailer → Permitir**. Debe decir "Listo: recordatorios programados…".
3. (Opcional) Ejecute **`probarUsura`**: en el registro debe aparecer la tasa del mes leída de la Superfinanciera.
4. **Implementar → Gestionar implementaciones →** lápiz ✎ → **Versión: Nueva versión → Implementar**. La dirección `/exec` no cambia.

**6.3 En la app:** Ajustes → **Quién presta** (agregue al menos uno con documento y ciudad), **Tu correo para informes**, revise **Tasa máxima legal** y **Recordatorios** → **Enviar agenda ahora**. Si "Probar conexión" dice "versión antigua", repita 6.2-4.

Si usa sincronización (Supabase), ejecute de nuevo `supabase/schema.sql` en el SQL Editor: agrega las colecciones de productos y fotos.

Qué guarda el servicio en Google Drive de la cuenta dedicada (carpeta *Control de Prestamos (no borrar)*): la agenda de recordatorios, los pagarés enviados para firma y los PDF firmados.

## Paso 7. Usuarios, roles y dispositivos (versión 2.3)

La primera persona creada en Supabase es la **administradora**. Solo ella ve a todos los usuarios y sus dispositivos.

| Rol | Qué puede hacer |
|---|---|
| Administradora | Todo, y además dar y quitar accesos y desconectar dispositivos |
| Socia | Ve y registra todo (préstamos, consignaciones, inventario), pero no administra usuarios |
| Inventario | Solo ve el inventario y la auditoría; puede crear productos, lotes y conteos. No ve préstamos ni datos de personas |
| Vendedor | Solo ve la mercancía que tiene en consignación (sin su costo ni sus notas), lo que debe, su puntaje y sus movimientos. Reporta ventas y devoluciones, que usted confirma |

1. Si ya había ejecutado `schema.sql` antes de la versión 2.3, ejecútelo **otra vez** completo (SQL Editor → pegar → Run). No borra datos.
2. Conecte primero su propio dispositivo (Ajustes → Sincronización).
3. Para dar acceso a alguien: en Supabase → **Authentication → Users → Add user → Create new user** (correo de esa persona, una contraseña, **Auto Confirm User**). Luego en la app → **Ajustes → Usuarios y dispositivos → Dar acceso** → correo, nombre y rol.
4. Entregue a esa persona: el enlace de la app, la Project URL, la clave pública, su correo y su contraseña (el botón **Copiar** los arma). Ella los pone en Ajustes → Sincronización.
5. Para terminar el acceso: **Quitar acceso**. Esa persona deja de ver datos de inmediato y sus dispositivos se desconectan. En su dispositivo, la persona de inventario puede usar **Terminar y borrar datos de este dispositivo**.
6. **Desconectar** cierra un dispositivo concreto (por ejemplo, uno perdido) sin quitarle el acceso a la persona.

### Catálogo del vendedor y vista previa (versión 2.8)
- El vendedor abre su app en **Catálogo**: sus artículos con foto grande, precio, tallas y si es usado. Toca uno para verlo en pantalla completa, pasar al siguiente deslizando y **Compartir** la foto con el precio (por WhatsApp u otra app).
- **Mostrar a un cliente** deja solo el catálogo, sin menús ni cantidades ni deudas. En **Mi cuenta** está lo que debe, sus reportes y movimientos.
- La administradora puede ver la app como cualquier vendedor en **Más → Ver como vendedor** (o desde Usuarios y dispositivos). Es solo una vista previa: no guarda reportes.

### Precios de venta con % de ganancia (versión 2.12)
- Inventario → **Precios con %**. Escribe una ganancia general y, si quieres, una por categoría (la categoría manda sobre la general). El % se suma al costo y el precio se redondea a la centena siguiente: costo $70.000 con 30% → $91.000.
- Por defecto solo llena los productos sin precio; marca "Reemplazar también los precios que ya existen" para recalcular todos.
- Antes de aplicar ves la lista con el costo, el precio de hoy y el nuevo, y puedes cambiar el % de un artículo en su fila (uno por uno).
- No se calculan los productos sin costo ni los de propietarios por comisión (esos se ponen a mano). Los % quedan guardados para la próxima vez.
- **Después de aplicar, el precio se mantiene solo** (versión 2.12.1): los productos nuevos sin precio y los que cambien de costo se recalculan con el % de su categoría (o el general). Lo hace la app de la administradora o la socia unos segundos después de cada cambio, también con lo que registre la persona de inventario.
- Un precio escrito a mano en el producto (o en "Completar costos y precios", o en la plantilla de Excel) queda **fijo** y no se recalcula. Para volverlo automático, borra el precio en el producto.
- En el formulario del producto, debajo del precio, dice si es automático (y con qué %) o fijo.
- **La persona de inventario no puede cambiar el precio de venta** (versión 2.12.2): lo ve, pero no puede escribirlo; en "Completar costos" y en la plantilla de Excel su precio no se toma. El costo sí lo puede escribir. En Supabase hay una regla que conserva el precio aunque llegue cambiado desde ese usuario.
- Al cambiar precios, cambia lo que ven los vendedores como "te cuesta" en el catálogo; las consignaciones ya entregadas no cambian.

### Kits de los vendedores (versión 2.11)
- En "Lo que tengo", el vendedor toca **Armar kit**: elige artículos de lo que tiene y del catálogo general, con cantidad y talla, y pone su precio al cliente. La app le dice cuánto le cuesta y cuánto gana.
- La foto del kit son las fotos de sus artículos, en pequeño, en el mismo cuadro.
- Si le falta algo, el kit dice "Te faltan artículos" y con **Pedir lo que falta** te llegan los pedidos (en Inicio) con la nota del kit.
- **Reportar venta del kit** crea los reportes de venta de cada artículo, a tu precio, por confirmar como siempre.
- En el modo cliente solo salen los kits que puede armar completos, con su precio.
- Tú y tu socia ven los kits de cada vendedor en Inventario → Kits ("Kits de tus vendedores") y en "Ver como vendedor".

### Kits y precios propios de los vendedores (versión 2.10)
- **Kits:** Inventario → **Kits** → Nuevo kit. Eliges los artículos (con cantidad y talla), el precio del kit y, si quieres, una foto (si no, usa la del primer artículo). La app muestra cuánto suman por separado, el costo, la ganancia y cuántos kits alcanzan con lo que hay en bodega.
- Al agregar del inventario en una consignación o venta directa, los kits aparecen arriba. Se descuenta cada artículo del inventario (lotes que vencen primero) y el precio del kit se reparte entre sus artículos según su precio individual; la suma da exactamente el precio del kit.
- Los kits salen en el catálogo (etiqueta "Kit", con su contenido) y en el catálogo general de los vendedores, que también los pueden pedir.
- **Precio para el vendedor:** es el precio de venta del producto (o del kit). El vendedor lo ve como "te cuesta".
- **Precio propio del vendedor:** en su catálogo, "Mis precios" pone un margen general (redondeado al mil siguiente) y en cada artículo puede escribir su propio precio. Al tocar "Mostrar a un cliente" se ve su precio, no lo que le cuesta. Tú y tu socia ven esos precios al abrir un artículo en Catálogo ("Precio de tus vendedores al cliente") y en "Ver como vendedor".
- Las fotos del catálogo ya no parpadean: se reutilizan las fotos ya cargadas y la pantalla no se redibuja mientras se muestra a un cliente.

### Costo estimado (versión 2.9.1)
- Los productos cuyo costo se calculó con precios de internet muestran la etiqueta **Costo estimado** y, al abrirlos, de dónde salió el precio. Al escribir el costo real (en pesos o en dólares) deja de ser estimado.

### Armar kits marcando en el catálogo (versión 2.14)
- En el Catálogo (tú y tu socia en Más → Catálogo o en Kits → "Armar desde el catálogo"; el vendedor en su Catálogo) toca **Armar kit**: las tarjetas se pueden marcar con un toque (✓) y con − y + cambias la cantidad. La búsqueda (por artículo, categoría o talla) y los botones de categoría siguen funcionando mientras marcas.
- Abajo, una barra muestra cuántos artículos llevas y cuánto suman por separado. **Continuar** abre el formulario del kit con esos artículos (nombre, tallas, precio); **Cancelar** sale sin guardar.
- En el formulario, **Agregar desde el catálogo** vuelve a la selección con lo que ya tenías marcado, y el buscador también encuentra por categoría.
- El vendedor marca de "Tu mercancía" y, si tiene permiso, de "Para pedir". Un kit no puede ir dentro de otro kit.
- **Fotos de los kits:** si no le subes foto propia a un kit, se muestran las fotos de sus artículos en pequeño, en el mismo cuadro (en el catálogo, la lista de Kits y el catálogo de los vendedores). En el formulario, "Usar las fotos de los artículos" quita la foto propia.

### Permiso de catálogo por vendedor y vista en dos secciones (versión 2.13)
- El catálogo general ya no es para todos los vendedores: en **Más → Usuarios**, cada vendedor tiene la casilla "Puede ver el catálogo general y pedir artículos". Empiezan sin permiso. En Supabase hay una regla que no le entrega esos datos a un vendedor sin permiso.
- El vendedor ve una sola pestaña **Catálogo** con dos secciones: arriba **Tu mercancía** (fondo verde, etiqueta "Tienes N", y sus kits) y abajo **Para pedir** (borde punteado, botón "Pedir" en la tarjeta, y "Ya tienes N" si ya tiene algunas).
- En "Mostrar a un cliente" salen **Disponible** y **Disponible por encargo**, sin cantidades ni botones de pedido.
- Los kits del vendedor que ya puede armar completos van en "Tu mercancía"; los que aún no, en "Para pedir" con el botón "Pedir lo que falta", y al cliente se le muestran como encargo con el precio del vendedor (si lo que falta se puede pedir). Un vendedor sin permiso solo arma kits con su propia mercancía.
- **Ver como vendedor** lista a todos tus vendedores (personas con usuario de vendedor), tengan o no mercancía, con su número de consignaciones y si tienen el catálogo general.
- Se corrigió un error por el que una foto que aún no había llegado al dispositivo no aparecía hasta recargar la app.

### Catálogo general y pedidos (versión 2.9)
- **Tú y tu socia:** Más → **Catálogo** (o Inventario → Ver catálogo). Muestra todo lo que hay en bodega con fotos grandes, cantidad disponible y cuánto hay en consignación, con filtro por categoría y **Mostrar a un cliente** (oculta cantidades).
- **Vendedores:** su app tiene tres pestañas: **Lo que tengo** (su consignación), **Catálogo general** (todo lo disponible, sin cantidades, costos ni propietarios) y **Mi cuenta**.
- **Ocultar un artículo** a los vendedores: ábrelo en el inventario y marca "Ocultar del catálogo de vendedores". Para apagar el catálogo general completo: Ajustes → Inventario.
- **Pedir:** el vendedor toca un artículo del catálogo general → **Pedir** (cantidad, talla, nota). Te aparece en Inicio en "Pedidos de vendedores": **Entregar en consignación** (abre la consignación ya llena con la persona y los productos), **Atendido** o **No disponible** (con motivo). El vendedor ve el estado en Mi cuenta → Mis pedidos.
- El catálogo general se publica solo desde la app de la administradora o la socia cada vez que cambia el inventario (requiere tener la sincronización activa).

### Vendedores (versión 2.4)
1. El vendedor debe estar registrado en **Personas** (es la persona a quien le entrega la consignación).
2. Cree su usuario en Supabase (Add user, Auto Confirm) y en la app → **Dar acceso** → rol **Vendedor** → elija la persona.
3. El vendedor entra con sus datos y ve **Mi mercancía**. Cuando vende, toca **Reportar venta**; cuando devuelve, **Reportar devolución**.
4. Usted ve los reportes en **Inicio** y en la consignación. **Confirmar** abre el registro de la venta ya lleno (puede corregir el valor y elegir la cuenta). **No aceptar** pide un motivo que el vendedor verá.
5. Mientras un reporte esté por confirmar, no baja la deuda ni la mora.

## Ventas directas (versión 2.5)
- **Registrar → Venta directa.** Elige el cliente, agrega productos del inventario (se descuentan primero los lotes que vencen antes) o un **producto que no está en el inventario**, con su foto (la app registra su entrada y su salida al mismo tiempo).
- Puedes bajar el precio de cada producto o poner un **descuento general** en pesos o porcentaje.
- **De contado**: queda pagada y registrada en la cuenta que elijas. **A cuotas**: cuota inicial opcional, número de cuotas, cada cuánto, primera fecha e interés opcional. La mora y los recordatorios funcionan igual que en los préstamos y los pagos cuentan para el puntaje.
- En la venta: **Registrar pago** para las cuotas y **Devolución** para productos devueltos (vuelven al inventario y bajan la deuda, con el descuento aplicado proporcionalmente).
- En **Cartera** hay un filtro **Ventas**.
- En **Informes → Ventas** ves, por periodo, lo vendido (directas y en consignación), costo, ganancia y margen, ventas por mes, productos más vendidos, por cliente, lo que está por cobrar y la mercancía en consignación. Se puede descargar en PDF o enviar por correo.

## Usados, propietarios, dólares y tallas (versión 2.7)
- Cada producto tiene **Clasificación**: Nuevo o Usado, y **Propietario** (libre si es tuyo).
- Si tiene propietario: **Por comisión** (sigue siendo del propietario; tú ganas tu %) o **Compra directa** (se lo compraste para revender).
- **Recibir de un propietario** (en Inventario): eliges el propietario una vez y registras varios artículos en filas, con talla, cantidad, precio y foto. Mismo nombre con distintas tallas = un producto con sus tallas.
- **Costo en dólares**: costo en USD y la TRM del día de ingreso (botón **Traer TRM** trae la oficial). Se guarda el costo en pesos con esa TRM.
- **Tallas**: marca "Se vende por tallas"; cada entrada lleva su talla y al vender eliges la talla.
- **Propietarios** (en Inventario): cuánto vendiste de cada uno, tu comisión, lo que le debes (de lo ya cobrado) y lo que le deberás; **Registrar pago** guarda lo que le pagas.
- La plantilla de Excel trae columnas nuevas: Talla, Condición, Propietario, Modalidad, Comisión %, Moneda del costo y TRM.

## Paso 8. Carga masiva y auditoría del inventario

- **Valor de la bodega**: en Inventario ves el valor a costo y a precio de venta. Si hay productos sin costo o sin precio, aparece **Completar costos y precios**, una tabla para escribirlos todos de una vez. También puedes completarlos con la plantilla (fila con el nombre, costo, precio y Cantidad 0).

- **Inventario → Cargar en bloque (plantilla)** → *Descargar plantilla*. Una fila por producto y lote. La foto se puede pegar sobre la celda de la columna Foto, o escribir el nombre del archivo y luego tocar **Elegir fotos**.
- Al cargar el archivo, la app muestra cada fila como *Producto nuevo*, *Lote nuevo*, *Omitido: ya existe* o *Con error*, y solo guarda cuando usted confirma. Cargar el mismo archivo dos veces no duplica nada.
- **Auditoría**: elija qué parte del inventario auditar (todo, varias categorías o una sola; la muestra se calcula sobre esa parte), el nivel AQL, la app toma la muestra al azar, se cuenta lo físico (sin ver la cifra del sistema) y se califica. Si hay diferencias, la administradora o la socia deciden si se ajusta el inventario. Todo queda en el historial. La administradora y la socia pueden dejar **comentarios** en cada auditoría; la persona de inventario los ve pero no los modifica.

## Pagaré y retomar en el iPad (versión 2.15)
- **Plan de pagos del pagaré:** al abrir un pagaré nuevo eliges si el plan va con **solo el total de cada cuota** (viene marcado así) o **con capital, interés y administración**. Se puede cambiar mientras no se haya enviado ni firmado. Los pagarés firmados antes de esta versión se quedan como estaban.
- **Plan de pagos detallado:** en la ventana del pagaré, botón *Plan de pagos detallado*: ver o descargar el PDF con el detalle de cada cuota, o enviarlo por correo al deudor. No cambia el pagaré.
- **Retomar donde ibas:** si el iPad cierra la app al cambiar de aplicación, al volver (hasta 12 horas) abre la misma pantalla, en la misma posición, con el formulario que estabas llenando (préstamo, consignación, venta, producto, kit, persona o abono) y con la categoría o búsqueda del catálogo. Aparece el aviso *Seguimos con lo que estabas llenando* con el botón *Descartar*. Las fotos recién tomadas y la selección de artículos para un kit en el catálogo no se retoman.

## Dar acceso sin entrar a Supabase (versión 2.16)
- En **Ajustes → Usuarios → Dar acceso a una persona** escribes correo, nombre y **contraseña**; la app crea el usuario en Supabase y le da el acceso en un solo paso.
- Si es **vendedor**, viene elegido *Crear persona nueva con este nombre y correo* (con celular opcional): queda guardada en Personas. También puedes elegir una persona que ya exista.
- Al terminar: **1. Enviar datos por WhatsApp** (texto con la app, el proyecto, la clave pública y su correo; "Contraseña: te la envío aparte") y **2. Enviar contraseña en imagen**: elige WhatsApp en el menú de compartir y, **antes de enviar, toca el ①** para que sea de una sola vista. Puedes enviarla varias veces mientras la ventana esté abierta.
- La contraseña no queda guardada. Para enviarla otra vez después, usa **Nueva contraseña** en la lista de Usuarios (la anterior deja de servir).

## Categorías más fáciles (versión 2.17)
- En **Inventario** los filtros van en dos filas: arriba *Todos, Usados, De propietarios, Nuevos*; abajo las categorías, que se deslizan con el dedo o con las flechas ‹ ›, no se devuelven al principio y dejan centrada la que elegiste.
- El botón **Categorías** (con el número de categorías) abre una ventana con todas, en cuadrícula, con buscador y la cantidad de productos de cada una. Igual en el **Catálogo**.

## Ensayar como vendedor (versión 2.18)
- **Más → Ver como vendedor → Crear vendedor de prueba.** Se abre su app en modo **Ensayo** (barra naranja): puedes pedir, poner tus precios, armar kits y, si le entregas mercancía en consignación desde Registrar, reportar ventas y confirmarlas como administradora. Todo se guarda de verdad.
- Al terminar: **Borrar ensayo** en la misma lista. Borra la persona de prueba, sus consignaciones, reportes, pedidos y movimientos; la mercancía vuelve sola al inventario.
- Con un vendedor real (como Sebas) sigue siendo solo **vista previa**: se mira, no se guarda nada.
- La lista de vendedores sale de inmediato (última lista conocida) y se actualiza sin parpadear; si no hay conexión, se muestra la última conocida.

## Dar de baja mercancía (versión 2.19)
- Abre el producto en **Inventario** y toca **Dar de baja**. Eliges el motivo (*Uso personal*, *Regalo* —con a quién, opcional—, *Dañado o vencido*, *Pérdida o robo*), la cantidad, la fecha y una nota. Sale de bodega por lotes (lo que vence primero) y muestra su valor a costo.
- Solo tú y tu socia pueden dar de baja. La mercancía de propietarios no se da de baja: se registra como venta directa para liquidarles.
- **Inventario → Bajas**: historial con totales por motivo y **Deshacer** (las unidades vuelven a la bodega y la baja queda tachada).
- **Informes → Ventas**: tabla *Bajas de inventario* del periodo, por motivo, con unidades y valor a costo. No cuenta como venta.

## Precios en grupo (versión 2.20)
- **Inventario → Cambiar precio a varios**: tocas los productos para marcarlos (con búsqueda y categorías; botón *Marcar los N que se ven*), luego **Poner precio** y escribes un mismo precio para todos. Avisa si alguno queda por debajo de su costo. Esos precios quedan fijos (no se ajustan con el % automático). Los de propietarios no se pueden marcar.
- **Vendedores → Mis precios**: además del % general, un **% por categoría**. Orden: precio propio del artículo, luego % de su categoría, luego % general.

## Avisos de cobros en el celular (versión 2.21)
- Cada día a las 8:00 a. m. llega una notificación con los cobros del día: quién, qué cuota, cuánto y si *vence hoy*, *faltan X días* (según los recordatorios de cada préstamo) o está *en mora X días*. Al tocarla se abre **Cobros de hoy** (también en Más).
- **Ajustes → Avisos de cobros en el celular**: cada una toca **Activar avisos en este celular** en su propio celular (en iPhone/iPad la app debe estar en la pantalla de inicio) y puede **Enviar un aviso de prueba**. La administradora marca qué recibe ella y qué recibe la socia.
- La lista de cobros la prepara la app cada vez que tú o tu socia la abren o registran algo. Si un pago no se registra, al día siguiente seguirá saliendo pendiente.

## Versión 2.22
- **Simular préstamo** (Registrar → Simular préstamo): sin cliente; hasta 3 opciones lado a lado; ganancia total y desglosada (intereses, administración, rentabilidad, promedio por mes), costo total real (interés + administración) con aviso si pasa la usura, **Referencia Nu** (consumo de bajo monto, solo para comparar), compartir por WhatsApp (sin tu ganancia) y **Convertir en préstamo**.
- **Conectar mi cuenta** (para vendedores, socia, inventario): pegan el mensaje de WhatsApp y la app saca sola proyecto, clave y correo; solo escriben la contraseña. Un vendedor conectado solo ve **Mi cuenta** en Ajustes.
- **Guía de instalación** en imágenes (iPhone y Android): desde Usuarios o desde la ventana de Dar acceso.
- **Compartir por WhatsApp** en cada artículo: foto (o collage del kit), nombre y precio de venta de quien comparte; el vendedor debe tener su precio puesto.

## Actualizar la app en el futuro

Después de cambiar archivos, edite `VERSION` en `sw.js` (p. ej. `prestamos-v2.0.1`), suba los cambios. Los dispositivos tomarán la versión nueva al reabrir la app (a veces requiere cerrarla y abrirla dos veces).

## Seguridad: qué queda dónde

| Dato | Dónde se guarda |
|---|---|
| Préstamos, personas, abonos, ajustes | Dispositivo (localStorage) y, si activa el Paso 3, su base Supabase protegida por usuario (RLS) |
| Credenciales de Supabase (sesión) | Solo en cada dispositivo; nunca se sincronizan |
| URL y TOKEN del correo | En Ajustes (se sincronizan a su Supabase privado) |
| Código de la app | GitHub (público, sin datos) |

Si pierde o le roban el celular: en Supabase → *Authentication → Users* cambie la contraseña de su usuario y, si teme que se usó el TOKEN, ejecute de nuevo `generarToken` y actualícelo en la app.
