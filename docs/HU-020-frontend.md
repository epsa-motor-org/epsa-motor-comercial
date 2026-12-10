# HU-020 · Frontend (EMT-207)

Ficha de la moto y entrega conectadas al contrato de `docs/HU-020.md` y `docs/HU-032.md` (PR #156 de Michelle, migraciones `202612080001_hu032_guia_adjunto.sql` y `202612080002_hu020_historial_unidad.sql`). Sin cambios de base de datos ni de API.

## Qué cambia
- Nueva pestaña «Historial» en la ficha de la moto (`/admin/inventario/:id`). Lee `GET /api/unidades/:coduni/historial`: compra y factura, documentos de compra, traslados, armado y techo, pedidos, separaciones, ventas, pagos, cancelaciones, correcciones, entregas y retornos.
- Cada evento muestra fecha y hora tal como la da el servidor (solo la fecha cuando la fuente no guarda hora), categoría, resumen, sus datos y quién lo registró. El orden y el total vienen del servidor.
- Filtros por categoría: Logística y preparación, Comercial, Entregas y retornos. «Ver más» carga de 20 en 20 sin repetir ni saltar eventos. Al recargar se vuelve a leer del servidor.
- El vendedor ve las correcciones de HU-022 solo con el aviso «Se realizó una corrección de relación», sin datos ni autor (decisión del PO).
- Registrar entrega (HU-032, CP-032-07): la guía de remisión se registra con la referencia escrita, con el archivo (PDF, JPG, PNG o WebP hasta 5 MB) o con ambos. Si quedan documentos pendientes, se exige una de las dos; si no, la guía es opcional. El archivo se valida al elegirlo y se envía con la entrega en un solo paso.
- La ficha de entrega y el historial muestran la guía: «Ver guía» pide al servidor una dirección temporal y la abre. Las entregas anteriores sin archivo dicen «sin archivo adjunto».
- La búsqueda de una moto por motor o chasis sigue en Inventario.

## Archivos
- `frontend/src/components/dashboard/HistorialUnidad.jsx` (nuevo).
- `frontend/src/components/dashboard/GuiaEntrega.jsx` (nuevo): botón «Ver guía».
- `frontend/src/lib/historial.js` (nuevo): textos de cada evento, fecha, guía y validación del archivo.
- `frontend/src/servicios/historialUnidad.js` (nuevo): historial y dirección temporal de la guía.
- Cambios en `FichaCentral.HU-004.jsx` (pestaña), `EntregaCentral.jsx` y `servicios/entregaCentral.js` (guía adjunta).

## Pruebas
- `tests/hu020.frontend.test.ts`: 6 pruebas de reglas.
- Pantalla con la API real y la base local con todas las migraciones (datos PRUEBA QA): entrega solo con referencia, solo con archivo, archivo .txt y de más de 5 MB rechazados, archivo guardado en la carpeta de su venta, «Ver guía» desde la ficha y desde el historial, historial con el mismo orden y total del servidor, «Ver más», filtros, recarga, corrección con detalle para gerencia y neutra para el vendedor, celular, y 401/404 del servidor.
