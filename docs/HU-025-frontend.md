# HU-025 · Frontend (EMT-203)

Pantalla `/admin/metas` conectada al contrato de `docs/HU-025.md` (PR #149 de Michelle, migración `20261211023001_hu025_metas_mensuales.sql`). Sin cambios de base de datos ni de API: la pantalla llama directo a las funciones `hu025_*` de la base.

## Qué cambia
- Metas deja de redirigir al resumen en modo real. Está en «Ventas y pedidos» como pestaña «Metas» y solo la ven Gerente y Administradora. El vendedor no tiene la pestaña, la ruta lo saca y la base también le responde 403 (PT759).
- Se elige el mes (por defecto el mes actual en Lima). Arriba: meta del mes, ventas registradas y cumplimiento; el cumplimiento global solo suma las sedes que tienen meta.
- Una tarjeta por sede activa: «Sin meta» con sus ventas del mes, o la meta con barra, «X de Y ventas» y el porcentaje real. Si se supera la meta se muestra el porcentaje real (por ejemplo 120 %) y la barra se queda llena (CP-025-07).
- Registrar, editar y eliminar meta. La meta es un entero de 1 a 500: el valor escrito se valida tal cual, sin borrar caracteres, y la base vuelve a validarlo. Editar pide confirmar el cambio y eliminar avisa que las ventas no se borran.
- Mensajes claros para cada error de la base (PT755 a PT761). Si otra persona ya registró o borró la meta, se avisa y la pantalla se actualiza.
- Si la base todavía no tiene las funciones de metas, se muestra un aviso en lugar de un error.
- En celular las tarjetas se apilan sin salirse de la pantalla.

## Archivos
- `frontend/src/pages/dashboard/MetasCentral.jsx` (nuevo).
- `frontend/src/lib/metas.js` (nuevo): mes de Lima, validación, porcentaje, barra, resumen y mensajes.
- Cambios en `lib/api.js` (cuatro llamadas), `App.jsx` (ruta real) y `data/secciones.js` (pestaña y permiso).

## Depende de
- Que el PR #149 esté fusionado y su migración aplicada en Staging. Sin eso la pantalla muestra el aviso de que la base aún no tiene metas.

## Pruebas
- `tests/hu025.frontend.test.ts`: 4 pruebas de reglas.
- Pantalla con la base local (todas las migrations y la de HU-025, datos PRUEBA QA): permisos del vendedor en menú, ruta y servidor; sedes sin meta; validación de 0, 501, decimal y vacío; crear 10 con 3 ventas (30 %), editar a 20, duplicado PT758, venta cancelada que deja de contar, sobrecumplimiento 200 %, eliminar sin borrar ventas, mes anterior y celular.
