# Decisiones tomadas y puntos por confirmar

## Confirmado con la usuaria (versión 2)
- **Pagaré:** tres vías: firma en pantalla, enlace de firma por correo y PDF para firma manuscrita con huella.
- **Consignación:** la persona paga lo que vende y devuelve lo que no vende; se controla por producto.
- **Recordatorios:** automáticos desde el servicio de Google, 3 días antes de cada cuota (configurable); en consignación, según lo personalizado (días antes, cada N días o fechas elegidas).
- **Mora:** desde el día siguiente al vencimiento, a la tasa de usura vigente de cada mes; la fecha del abono es editable para registrar la fecha real del pago.

## Aspecto legal (Colombia) — leer
- **Pagaré electrónico:** varios juzgados han negado mandamiento de pago con pagarés firmados con firma electrónica simple porque no se puede verificar que la firma provenga del deudor; los aceptados suelen tener firma digital certificada (p. ej. DECEVAL). Por eso la app recomienda conservar también el **pagaré impreso firmado a mano con huella**. La firma electrónica de la app (en pantalla o por enlace, con huella SHA-256, fecha, dispositivo y correo) sirve como prueba de aceptación, pero su fuerza ejecutiva no está garantizada.
- **Plantilla:** el texto del pagaré (`js/legal.js`) sigue los requisitos generales de los títulos valores y del pagaré (Código de Comercio, arts. 621 y 709) e incluye mora al máximo legal (art. 884), cláusula aceleratoria y dispensa de protesto. **Hágala revisar por un abogado** antes de usarla en cobros.
- **Usura:** la app avisa si la tasa pactada supera la usura del mes, pero no lo impide. Cobrar por encima de la usura puede ser delito (art. 305 Código Penal).
- **Lectura automática de la usura:** el cartero busca el comunicado mensual "Superfinanciera certifica el Interés Bancario Corriente" revisando las publicaciones siguientes a la última encontrada (usura = 1,5 × interés bancario corriente de consumo y ordinario). Si la Superfinanciera cambia el formato, la lectura falla y se escribe la tasa a mano en Ajustes.

## Inventario (versión 2.2)
- Confirmado: existencias por lote con vencimiento; Excel con o sin fotos; costo y precio; alertas de vencimiento; referencia, categoría y código de barras con escáner.
- Las fotos se reducen (máx. 800 px) y se guardan en el almacenamiento del navegador (IndexedDB), no en el almacenamiento normal, que es muy pequeño. Si activa la sincronización, también se copian a Supabase.
- La **copia de seguridad JSON no incluye las fotos**; para conservarlas entre dispositivos use la sincronización.
- Escáner: usa el lector nativo del navegador (Android y Chrome en computador); en iPhone/iPad carga la librería ZXing desde internet. Siempre se puede escribir el código a mano.
- No se pueden borrar lotes ni productos que tengan unidades entregadas en consignación.

## Usuarios, carga masiva y auditoría (versión 2.3)
- Roles: administradora (primer usuario), socia e inventario. Los permisos se aplican **en la base de datos** (RLS), no solo en pantalla: el rol inventario no puede leer préstamos ni personas aunque modifique la app.
- Supabase no permite que la app cree usuarios con la clave pública; por seguridad el usuario se crea en el panel de Supabase y la app le asigna el rol.
- Carga masiva: el producto se reconoce por código de barras → referencia → nombre (sin tildes ni mayúsculas). Un lote se considera repetido si coinciden el código de lote y la fecha de vencimiento. Nunca se cambian precio ni costo de un producto existente.
- Las imágenes pegadas en Excel se leen tanto flotantes como "colocadas en la celda" (Excel 365). Google Sheets no exporta imágenes: allí usar el nombre del archivo.
- Auditoría: AQL elegido en cada auditoría, ISO 2859-1 nivel general II, muestreo simple normal; la unidad de muestreo es el lote con unidades en bodega; un ítem es defectuoso si físico ≠ sistema. Las diferencias se comparan contra el sistema al momento de terminar el conteo. Ajustar es opcional y queda registrado (antes/después).

## Vendedores (versión 2.4)
- Confirmado: la venta reportada queda **por confirmar** hasta que la administradora o la socia reciben el dinero; las devoluciones también se reportan y se confirman al recibir los productos. El vendedor ve lo que debe, la fecha límite, su puntaje y sus movimientos.
- El vendedor no lee las consignaciones originales: el servidor le prepara una copia (`vista_vendedor`) **sin costo, notas internas, recordatorios ni datos de la persona**. Tampoco lee Personas, préstamos ni ajustes (solo la tasa de usura y el formato de moneda).
- Sí recibe los movimientos (abonos) de sus consignaciones; la app no le muestra la nota interna de cada movimiento, pero el dato viaja a su dispositivo. Evite escribir en esas notas algo que el vendedor no deba saber.
- Su puntaje se calcula solo con sus consignaciones; el que usted ve también incluye préstamos, si los tiene.
- El vendedor solo puede crear reportes en estado "pendiente" y sobre sus propias consignaciones (lo verifica la base de datos); no puede confirmarlos ni modificarlos después de revisados.

## Ventas directas (versión 2.5)
- Se guardan como registros de `prestamos` con clase `venta`: reutilizan el motor de cuotas, mora, recordatorios y puntaje. `monto` es el saldo financiado (total − cuota inicial); `total`, `subtotal` y `descuentoValor` guardan la venta.
- La cuota inicial (o el pago de contado) es un movimiento propio tipo `inicial`: aparece en los movimientos y en la cuenta, pero no afecta el plan de cuotas (ya está descontada del financiado).
- Inventario: las unidades salen al guardar la venta; solo las devoluciones las regresan. Un producto "que no está en el inventario" crea el producto (o un lote nuevo si ya existe con el mismo nombre) con la cantidad vendida, de modo que queda la entrada y la salida.
- El descuento general se reparte proporcionalmente para valorar devoluciones y la ganancia. Interés opcional por venta; ventas sin pagaré (no se pidió).
- El rol Inventario también lee las ventas directas (sin datos de las personas) para calcular existencias; requiere ejecutar de nuevo `schema.sql` (versión 5).
- Cuentas: las listas muestran nombre, entidad y número. Pagaré: se puede volver a generar con los datos actuales; si ya estaba firmado, el anterior queda "reemplazado" (no se borra) y el nuevo debe firmarse.

## Usados y propietarios (versión 2.7)
- Confirmado: propietario = persona registrada; comisión pagada al propietario cuando el cliente paga (proporcional en cuotas); TRM del día de ingreso; varias tallas por producto (talla por lote).
- Los pagos a propietarios se guardan en la colección `pagos_propietarios` (solo administradora y socia; requiere schema.sql versión 6).
- El rol Inventario puede registrar artículos con propietario existente pero no ve los nombres ni crea personas.

## Catálogo general y pedidos (versión 2.9)
- El catálogo general se publica como filas `vvcat:<producto>` en `vista_vendedor`, escritas solo por administradora/socia. Llevan foto, nombre, precio, categoría, tallas y si es usado; nunca cantidades, costos, propietarios ni comisiones (decisión: "Solo Disponible").
- Los vendedores pueden leer una foto solo si una fila de catálogo vigente la referencia; al ocultar o agotar el producto la fila se marca borrada y la foto deja de ser visible.
- Los pedidos son `reportes` con `tipo: 'pedido'`; el vendedor solo crea los suyos y solo en estado pendiente. No mueven inventario: la entrega se hace con una consignación normal (FEFO), que marca el pedido como atendido.

## Kits y precios propios (versión 2.10)
- Los kits son una colección aparte (`kits`) para no mezclarse con los productos (existencias, valor en bodega, auditorías y Excel no cambian). Al entregarlos se convierten en filas normales de consignación/venta con `kitId`, `kitNombre`, `kitCant` y `kitFotoId`, así que inventario, costos e informes siguen funcionando igual.
- El precio del kit se reparte proporcional al precio individual de cada artículo; el sobrante del redondeo va al artículo con cantidad 1.
- Los precios propios de cada vendedor se guardan en `reportes` con `tipo: 'precios'` e id `pv-<persona>`; solo ese vendedor puede escribir el suyo (regla en la base de datos) y la administradora y la socia los leen.

## Decisiones técnicas
| Tema | Decisión | Alternativa |
|---|---|---|
| Interés | Simple sobre capital no vencido, no capitalizable | Compuesto |
| Cuotas iguales | Sistema francés; administración aparte | Cuota total fija con administración |
| Recordatorios | La app envía la agenda al servicio; el servicio envía cada día a las 7 a. m. (no requiere Supabase) | Leer los datos directamente de Supabase |
| Firma remota | Página `firmar.html` publicada con la app; el PDF firmado queda en Drive de la cuenta dedicada y se envía a ambos | Proveedor certificado (costo por firma) |
| Códigos | `PR-AAAA-NNNN` préstamos, `CO-AAAA-NNNN` consignaciones | — |
| Correo remitente | Gmail dedicada (~100 correos/día) | Dominio propio con Brevo/Resend |

## Versión 2.15
- Pagaré: campo `datos.desglose` (false = solo total de la cuota). Los pagarés sin el campo (anteriores) se leen como detallados para no alterar lo firmado; la huella SHA-256 incluye el campo porque se fija antes de firmar. Solo se cambia en estado *sin firmar* (el enlace enviado guarda una copia en el servicio).
- Plan detallado = `generarPDF('plan')`, sin firmas; el correo usa `cuerpoCorreo('plan')`.
- Continuidad (`js/continuidad.js`): localStorage `prestamos_continuidad_v1` con ruta, scroll, estado del catálogo y borradores; se guarda en visibilitychange/pagehide/hashchange/scroll. Solo se retoma si la app arranca sin ruta (o con la misma), el rol es el mismo y han pasado menos de 12 h. Formularios de pantalla guardan su estado `p`; los de ventana guardan estado + valores de campos y se reabren con `registrarAbridor`.

## Versión 2.16
- Edge Function `crear-usuario` (supabase/functions/crear-usuario, verify_jwt): verifica `solo_admin()` con la sesión de quien llama; crea el usuario con la service role (email confirmado) y concede el acceso con `dar_acceso` usando la misma sesión; si `dar_acceso` falla, borra el usuario recién creado. `accion: 'cambiar_clave'` solo para usuarios de `miembros` con `owner_id` = quien llama.
- La contraseña nunca se guarda (ni en localStorage ni en Supabase como texto); la imagen se genera en el dispositivo (canvas) y se comparte con la Web Share API. "Ver una vez" lo marca la usuaria en WhatsApp: una web no puede activarlo.
- Errores de Supabase se muestran con su mensaje, sin el JSON técnico.

## Versión 2.17
- `js/categorias-ui.js`: `enlazarFila` (flechas, rueda, arrastre, conserva posición, centra la elegida) compartida por catálogo e inventario; `dialogoCategorias` con cuadrícula, buscador y conteos.
- Inventario: clase (usado/comisión/nuevo) separada de categoría; "Todos" limpia ambos.

## Versión 2.17.1 – 2.17.2
- Saludo de Inicio: la administradora usa `prestamistaNombre`; los demás, `syncCfg().nombre` (nombre de `miembros`).
- Renovación de sesión de una sola vez (`renovar()` con promesa compartida + `navigator.locks` entre pestañas). Si Supabase rechaza el token de renovación, `sesionVencida` y ventana "Entrar de nuevo" (password grant), sin borrar datos locales.
- Botón de sincronización con la hora de la última vez; si fue hace menos de 1 minuto, solo avisa "Ya está al día".

## Versión 2.18
- `js/ensayo.js`: persona con `prueba: true`; `personaVend()` reemplaza a `syncCfg().persona` en las acciones del vendedor, así la vista previa de la persona de prueba actúa como ella. Vista previa de vendedores reales sigue bloqueada.
- `borrarEnsayo`: borra (soft delete, sincronizado) abonos, reportes, pagarés, envíos y consignaciones de la persona de prueba y la persona; el inventario se recalcula de las consignaciones.
- Lista de vendedores en caché local (`prestamos_vendedores_v1`); se pinta primero lo conocido y solo se repinta si cambia.

## Versión 2.18.1 – 2.19
- 2.18.1: la ventana de categorías usaba la clase `.cat-grid` del catálogo (max-height + overflow) y convertía el catálogo en una caja con scroll propio; ahora `.dc-grid`.
- 2.19: bajas guardadas dentro del producto (`bajas[]`: grupo, fecha, motivo, para, nota, loteId, cantidad, costoUnit, por, deshecha) para no crear colección nueva en Supabase. `existencias` las resta del disponible (`deBaja`). Deshacer marca `deshecha` (no se borra: trazabilidad).

## Versión 2.20 – 2.21
- 2.20: selección múltiple en Inventario con precio único (`precioAuto:false`); vendedores con `margenCat` (precio propio > % categoría > % general).
- 2.21: Web Push. Tablas `prestamos_push`, `prestamos_avisos`, `prestamos_avisos_config` (RLS sin políticas, solo vía funciones SECURITY DEFINER). La app (admin/socia) sube 45 días de cobros con `avisos_guardar`; `pg_cron` `prestamos-avisos-8am` (13:00 UTC) llama la función `avisos-prestamos` con `x-cron-secret`; claves VAPID y secreto en Vault (`prestamos_secretos()` solo service_role). La clave privada no está en el repositorio.

## Mejoras posibles
- Firma digital certificada (proveedor autorizado por ONAC) para fuerza ejecutiva plena.
- Recordatorio por WhatsApp (enlace prellenado).
- Fotos de comprobantes de pago.
- Bloqueo con PIN o huella al abrir la app.
