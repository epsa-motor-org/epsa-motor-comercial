# HU-017 · Frontend (EMT-191)

Pantallas conectadas al contrato de `docs/HU-017.md`. Sin cambios de base de datos ni de API. Se respeta el registro de venta en 5 pasos de Harold (comprador, techo, precio, pagos y cierre).

## Qué cambia

**Seguimiento**
- «Venta concretada» ya no guarda un avance: abre la elección de moto (libres o separadas) y luego «Registrar venta» con el interesado ya elegido. La base deja al interesado como «Venta concretada» al guardar la venta.
- «Cambiar etapa» (debajo del estado): Nuevo, Contactado, En seguimiento o Cerrado sin venta. Cerrar o reabrir pide motivo. Se envía la versión de la etapa; si otra persona la cambió (PT734) se avisa y se puede reintentar con la versión nueva.
- «Cambiar color» (debajo del interesado): colores activos del catálogo del modelo y «Por definir». Un color antiguo escrito a mano se sigue leyendo como «(anterior)».

**Leads**
- «Registrar interesado»: el color de interés sale del catálogo del modelo (colormodelo) o «Por definir». El registro no recibe colores del catálogo, así que se guarda justo después con `hu017_guardar_color_lead`; si no se pudo, se avisa para elegirlo con «Cambiar color».
- «Cambiar etapa» y «Cambiar color» también en cada fila de la pestaña Leads, con las mismas reglas que en Seguimiento.

**Registrar venta (asistente de Harold)**
- El interesado se elige en el buscador de Leads y Clientes o llega desde Seguimiento. Se precargan contacto y sede; la modalidad solo se propone si la consulta dice Financiamiento (Crédito) o Pago al contado (Contado).
- El techo pedido en la web también se propone en el paso 2 (CP-017-02): «Sin techo», «Techo por definir» o «Techo Lona» eligen la misma opción y el tipo del catálogo, con la nota «Propuesto por la consulta del interesado». No se propone si la moto ya tiene techo instalado o viene de una separación, y lo que el vendedor cambie manda.
- Si la moto no es del modelo o color que pidió, se confirma el cambio y su motivo. Queda en la observación de la venta; el pedido original del interesado no cambia.
- Pagos: Yape / Plin, Transferencia, Efectivo y Depósito. El efectivo de toda la operación, incluido el adelanto en efectivo de una separación, no pasa de S/ 2,000.00 (también al agregar pagos después desde la ficha).
- Al contado sin pagos y con saldo: aviso y confirmación expresa antes de guardar.
- Si el interesado quedó vinculado a otro comprador (PT627), vuelve al paso 1 con el aviso y no guarda nada.
- La lista de Ventas muestra el interesado y su etapa.
- Corrección del asistente: «Siguiente: Pagos y cierre» registraba la venta sin mostrar el paso 3 (el botón se reutilizaba como «submit»), y un Enter en los pasos 1 y 2 también enviaba. Ahora solo se registra desde el paso 3.

**Corregir comprador o moto (HU-022)**
- Si la venta está vinculada a un interesado y cambia el comprador, se decide el vínculo: mantenerlo, pasarlo al interesado elegido en el buscador o quitarlo (`codleaNuevo`). Si la venta no tenía interesado, se puede vincular al elegido. PT739 y PT740 se muestran en esa decisión sin cambiar nada.
- Si la moto nueva no es la que pidió el interesado, se confirma que el cliente la decidió.
- La revisión y el resultado muestran el interesado antes y después.

**Separación y pedidos**
- Separación: Depósito y tope de S/ 2,000.00 en efectivo.
- Pedidos: «Color solicitado» del catálogo del modelo o «Por definir», al crear y al actualizar el acuerdo. Interesado opcional al crear (no lo marca como venta). Adelantos con Depósito y tope de efectivo acumulado del pedido.

## Archivos
- `frontend/src/lib/hu017.js`: reglas (etapas, motivo, precarga, diferencias, color, tope de efectivo).
- `frontend/src/components/dashboard/EtapaLead.jsx`: cambiar etapa y color de interés.
- `frontend/src/components/dashboard/ColorCatalogo.jsx`: selector de color de pedidos.
- Cambios en `SeguimientoCentral`, `LeadsCentral`, `Leads.HU-014`, `VenderCentral`, `VentasCentral`, `OperacionVentaModales`, `CorregirCentral`, `servicios/correccionCentral.js`, `SepararCentral`, `PedidosCentral`, `PedidoAccion` y `lib/api.js` (el error de las funciones conserva su código PT7xx).

## Pruebas
- `tests/hu017.frontend.test.ts`: 7 pruebas de reglas.
- Pantalla con la API Express real y una base local con todas las migrations del repo (datos PRUEBA QA): etapa con motivo y autor, PT734, color por catálogo, color anterior, venta desde Seguimiento con precarga, cambio de preferencia, contado sin pagos, PT627, tope de efectivo en pantalla y en la base (PT741), Depósito de Gerencia, pago posterior desde la ficha, pedidos con interesado, color y adelantos, registro de interesado con color del catálogo, etapa y color desde Leads, y corrección con vínculo (mantener, cambiar, quitar, PT740) y cambio de preferencia.
