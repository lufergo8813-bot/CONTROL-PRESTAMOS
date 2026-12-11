# Cómo calcula la app

Implementado en `js/calc.js` y verificado por `tests/calc.test.js` (`node tests/calc.test.js`, 24 pruebas).

## 1. Tasa mensual equivalente (im)
| Tipo de tasa | Fórmula | Ejemplo |
|---|---|---|
| Mensual | im = tasa | 2% → 2% |
| Anual efectiva (E.A.) | im = (1 + tasa)^(1/12) − 1 | 26,82% E.A. → 2% |
| Anual nominal (÷12) | im = tasa / 12 | 24% → 2% |

## 2. Interés remuneratorio
Interés = capital NO vencido × im × meses, donde **meses = meses calendario completos + días sobrantes / 30**. No se capitaliza: si un pago no lo cubre, queda pendiente sin generar más interés.

## 3. Interés de mora
- Base: **capital vencido**, es decir, el capital de las cuotas cuya fecha ya pasó y no se ha pagado (en abonos libres, todo el capital después de la fecha límite).
- Desde el **día siguiente** al vencimiento hasta la fecha real del pago que registre.
- Tasa: **tasa de usura del mes** (consumo y ordinario, certificada por la Superfinanciera), convertida a mensual: (1 + usura)^(1/12) − 1, y prorrateada por días: × días / 30. Si un atraso cruza varios meses, cada tramo usa la tasa de su mes.
- Mientras un capital está en mora no causa además interés remuneratorio (no se cobran los dos sobre el mismo capital).
- Ejemplo verificado: $1.000.000 vencidos el 1-oct-2026, sin pagar al 25-nov-2026: 30 días de octubre a 28,59% E.A. ($21.176) + 25 días de noviembre a 28,34% E.A. ($17.509) = **$38.685**.
- La tasa de usura se actualiza desde Ajustes (lectura automática del comunicado de la Superfinanciera = 1,5 × interés bancario corriente) o a mano.

## 4. Administración
Fija por mes (× meses), % mensual sobre saldo de capital, o cobro único con el primer pago.

## 5. Aplicación de cada pago
1) mora → 2) administración → 3) interés → 4) capital. Si sobra, se muestra como saldo a favor. Las devoluciones de mercancía reducen directamente el capital.

## 6. Formas de pago
- **Cuotas iguales (sistema francés):** cuota = P·r / (1 − (1+r)^−n), con r = im × meses del periodo (semanal 7/30, quincenal 15/30, cada N días N/30, mensual 1…). Ej.: $1.000.000 al 2% mensual en 12 cuotas → $94.560.
- **Intereses periódicos y capital al final:** cada periodo se paga el interés; la última cuota incluye todo el capital. Ej.: $1.000.000 al 2% en 3 meses → 20.000, 20.000, 1.020.000.
- **Todo al final:** un solo pago con capital + interés de todo el plazo.
- **Cuotas personalizadas:** usted define fechas y valores; la app indica cuánto va a capital/interés/administración y si falta cubrir algo (botón *Ajustar la última cuota*).
- **Abonos libres:** sin calendario; fecha límite obligatoria.

## 6b. Pagos extraordinarios (abono a capital)
Disponibles en cuotas iguales, intereses periódicos y todo al final. El abono paga primero el interés y la administración causados desde la última cuota hasta ese día; el resto baja el capital. Desde esa fecha el plan se recalcula:
- **Reducir plazo** (cuotas iguales): misma cuota, menos cuotas; la última ajusta el saldo.
- **Reducir cuota**: mismas fechas restantes, cuota nueva con la fórmula del sistema francés sobre el saldo nuevo (en intereses periódicos, bajan los intereses de cada periodo).
Ejemplo verificado: $1.000.000 al 2% en 12 cuotas, 3 cuotas pagadas y abono de $300.000 diez días después: $5.145 van a interés y $294.855 a capital. Reduciendo plazo quedan 6 cuotas en vez de 9 (ahorro de $46.546 en intereses); reduciendo cuota, la cuota baja de $94.560 a unos $58.400.

## 7. Ganancia estimada (vista previa)
Suma de intereses + administración del plan si el deudor paga puntual. No incluye mora.

## 8. Score de cumplimiento (0 a 100)
Para cada cuota ya vencida se mira si quedó cubierta a tiempo con los pagos acumulados.
`score = 100 − 45 × (cuotas tarde / cuotas vencidas) − min(25, 0,8 × días promedio de atraso) − (si hay cuotas vencidas sin pagar hoy: min(25, 10 + 5 × cuántas)) + min(10, 3 × operaciones saldadas)`.
Niveles: **A** ≥ 85 excelente · **B** ≥ 70 bueno · **C** ≥ 50 regular · **D** < 50 en riesgo. Sin cuotas vencidas: "Sin historial". Incluye préstamos y consignaciones.

## 9. Flujo de caja proyectado
Por cada mes: lo que falta por cobrar de las cuotas con fecha en ese mes (descontando lo ya pagado). Lo vencido se muestra aparte. Abonos libres y consignaciones cuentan en el mes de su fecha límite.

## 10. Consignación
Valor = Σ cantidad × valor unitario. Ventas reportadas = pagos (con detalle de unidades); devoluciones reducen el capital. Inventario "en su poder" = entregado − vendido − devuelto. Interés opcional sobre el saldo; mora opcional después de la fecha límite.

Redondeo: a los decimales configurados (COP: 0).

## 11. Inventario
- Cada entrada de mercancía es un **lote** (cantidad y vencimiento opcional).
- Por lote: **en bodega** = ingresado − entregado en consignación + devuelto; **en consignación** = entregado − devuelto − vendido.
- Al consignar, la cantidad pedida se reparte entre lotes empezando por el que vence antes (**FEFO**). No se permite entregar más de lo que hay en bodega.
- **Por vencer:** lotes con unidades (en bodega o en consignación) que vencen dentro de los días configurados en Ajustes (30 por defecto) o ya vencidos.
- **Ganancia de la consignación:** (precio − costo) × unidades. "Realizada" cuenta las vendidas; "pendiente", las que la persona aún tiene.
- Verificado en `tests/inventario.test.js` (6 pruebas).

## 12. Auditoría por muestreo (AQL)
- Población N = lotes con unidades disponibles en bodega de las categorías elegidas (todo el inventario si se eligen todas; los productos sin categoría forman el grupo "Sin categoría"). Con N y el nivel de inspección general II se obtiene la letra de código (A…Q) y el tamaño de muestra n (ISO 2859-1, tabla 1 y tabla 2-A).
- Con la letra y el AQL elegido se leen Ac (máximo de ítems con diferencia para aprobar) y Re = Ac + 1. Si la tabla remite a otra letra (flecha), se usa el plan de esa letra. Si n ≥ N se cuentan todos.
- Muestra aleatoria con `crypto.getRandomValues` (Fisher–Yates).
- Defectuoso: |físico − sistema| > 0. Aprobada si defectuosos ≤ Ac.
- Exactitud por ítems = ítems sin diferencia ÷ ítems contados. Exactitud por unidades = 1 − Σ|dif| ÷ Σ sistema. Valor de la diferencia = Σ (físico − sistema) × costo.
- Nota: Excelente ≥ 98 %, Buena ≥ 95 %, Regular ≥ 90 %, Deficiente < 90 % (exactitud por ítems).

## 13. Ganancia esperada en el flujo de caja
- Para cada cuota futura del plan (préstamos y ventas a cuotas) se toma lo que falta por pagar y se separa en capital, intereses y administración según el plan de pagos.
- Si la cuota está pagada en parte, lo que falta se considera primero capital (los pagos cubren antes administración e intereses), para no sobreestimar la ganancia.
- Consignaciones sin plan: en la fecha límite se toman los intereses, la administración y la mora pendientes al día de hoy.
- Ganancia esperada = intereses + administración. No incluye mora (depende de atrasos futuros) ni la ganancia por precio de las ventas (esa se ve en cada venta).

## 14. Informe de ventas
- **Ventas directas**: cuentan en la fecha de la venta. Valor = (unidades − devueltas) × precio unitario × (total ÷ subtotal), es decir, ya con el descuento general prorrateado.
- **Consignación**: cuenta lo que el consignatario pagó como vendido (movimientos de pago con detalle de productos), en la fecha de ese pago, al precio pactado.
- Ganancia en productos = valor vendido − unidades × costo. Lo vendido sin costo registrado se muestra aparte y no entra en la ganancia ni en el margen.
- "Cómo está hoy" no depende del periodo: por cobrar y vencido de ventas y consignaciones, y mercancía aún en poder de consignatarios (a precio y a costo). "Recaudado" sí es del periodo: pagos recibidos (incluida la cuota inicial).

## 15. Comisión, propietarios, dólares y tallas
- **Costo en dólares**: costo en pesos = costo USD × TRM del día de ingreso (fija; no cambia con el dólar). La TRM sugerida es la oficial publicada en datos.gov.co (Superintendencia Financiera).
- **Por comisión**: el artículo no es inventario propio. Tu ganancia = precio cobrado × comisión %. Al propietario le corresponde precio cobrado × (1 − comisión %). No cuenta en el valor de bodega a costo.
- **Cuándo se le debe al propietario**: venta directa → su parte × (lo cobrado al cliente ÷ total neto de la venta), así en ventas a cuotas se le debe a medida que el cliente paga; consignación → cuando el consignatario paga lo vendido. Devoluciones no generan deuda.
- Le debes = lo que le corresponde por lo cobrado − pagos registrados. "Le deberás" = su parte de lo que aún falta cobrar.
- **Tallas**: cada lote lleva su talla; al vender se elige la talla y se toman primero los lotes que vencen antes dentro de esa talla.
- En cada venta o entrega se copia la clasificación del artículo (propietario, modalidad, comisión, talla), para que cambios posteriores no alteren lo ya vendido.
