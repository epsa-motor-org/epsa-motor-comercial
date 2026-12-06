# HU-018 · Frontend (EMT-195)

Pantallas conectadas al contrato de `docs/HU-018.md` (migración 202612040004). Sin cambios de base de datos ni de API.

## Qué cambia
- El próximo contacto es un **día** (sin hora), siempre el de Lima aunque la computadora esté en otra zona horaria.
- «Programar» o «Reprogramar» en la fila de Seguimiento abre su propio panel: fecha desde hoy en adelante, aviso si el compromiso ya pasó e historial (programación, reprogramación, cierre) con antes, después, autor y hora. Usa `hu018_programar_proximo_contacto` con la versión del próximo contacto; si otra persona lo cambió (PT754) se avisa y el reintento usa la versión nueva.
- «Registrar avance»: la fecha es opcional. Vacía mantiene el compromiso actual (se muestra cuál es); con fecha lo reprograma. Al cerrar no se pide fecha y la base quita el compromiso.
- Leads muestra «Próximo: …» en la columna de estado.
- Mensajes claros para PT750 a PT754 (fecha pasada, sin permiso, no existe, cerrado, versión obsoleta).

## Archivos
- `frontend/src/lib/proximo.js`: día de Lima, validación, textos y mensajes.
- `frontend/src/components/dashboard/ProximoContacto.jsx`: panel de programar y su historial.
- Cambios en `SeguimientoCentral`, `LeadsCentral` y `lib/api.js`.

## Pruebas
- `tests/hu018.frontend.test.ts`: 4 pruebas de reglas.
- Pantalla con la base local (migrations reales): fecha vacía y fecha pasada rechazadas, reprogramar con antes/después/autor, PT754 y reintento, programar para hoy, avance sin fecha que mantiene el compromiso, avance con fecha, cierre que lo quita, Leads y computadora en Tokio.
