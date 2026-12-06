# HU-019 · Frontend (EMT-199)

Pantalla Seguimiento conectada a `hu019_seguimientos_pendientes` (`docs/HU-019.md`, migración 202612050003). Sin cambios de base de datos ni de API.

## Qué cambia
- Las tarjetas (Vencidos, Para hoy, Próximos, Sin fecha), las pestañas y el orden de los pendientes vienen de la base: clasificación, orden y resumen no se recalculan en el navegador.
- Semáforo por fila: rojo vencido, ámbar para hoy o sin fecha, verde al día o venta concretada.
- El vendedor solo ve lo suyo. Gerencia ve todo el equipo; el filtro por responsable se pide a la base y «Sin responsable» muestra los no asignados.
- Filtro por etapa y búsqueda recalculan las cifras sobre las mismas filas. «Cerrados» sale de la lista completa.
- Después de programar, registrar avance o cambiar etapa, la bandeja se actualiza sin recargar.
- Si la base todavía no tiene la bandeja (hoy en producción), la pantalla usa la lista de seguimiento con la misma clasificación y el mismo orden, sin aviso de error.
- En celular cada interesado se muestra como tarjeta, sin salirse de la pantalla.

## Archivos
- `frontend/src/lib/seguimiento.js`: traducción de la clasificación, semáforo, unión con el detalle, conteos, vistas y orden de respaldo.
- Cambios en `SeguimientoCentral` y `lib/api.js`.

## Pruebas
- `tests/hu019.frontend.test.ts`: 8 pruebas de reglas.
- Pantalla con la base local (migrations reales): orden y cifras iguales a la base, segregación del vendedor, filtros, Cerrados, gerencia, sin responsable, actualización inmediata, celular y respaldo sin la función.
