# Atención al consumidor en EPSA Motor

## Qué puede revisar el negocio

- En `/terminos-y-condiciones`, confirmar las reglas de cotización, descuentos sobre la moto, techo, abonos, plazos acordados y financiamiento.
- En `/politica-de-privacidad`, contrastar con el tratamiento real de datos, el nombre y registro de los bancos, proveedores, transferencias fuera de Perú, periodos de conservación, canal de derechos y aviso de las consultas. Confirmar el domicilio de atención en Comas, el correo de contacto y la fecha de actualización antes de publicar.
- En `/libro-de-reclamaciones`, validar el código exclusivo EPSA-WEB para el establecimiento virtual, la dirección, el aviso visible del libro según el anexo II y los datos de la hoja. La numeración se inicia en 1. Confirmar que no existe otra serie en uso. Los libros de las sedes físicas se gestionan por separado.

## Operación

La persona revisa la hoja, da su conformidad y recibe un número con fecha y hora de Lima. Puede imprimir o guardar como PDF desde el navegador. La copia por correo queda pendiente en la base hasta que el servidor SMTP acepta el envío. Un envío aceptado por SMTP no garantiza recepción en la bandeja. Si el navegador pierde la respuesta, repetir el envío sin salir de la página conserva el identificador.

Gerencia y Administración consultan `/admin/reclamaciones`. Revisar la bandeja a diario, responder por escrito dentro del plazo y guardar la evidencia de entrega. Después, registrar el medio, la fecha y las acciones adoptadas. El botón de atención deja constancia interna y no envía la respuesta comercial. La bandeja no calcula feriados ni reemplaza el control de vencimientos. Una hoja con seis fallos de envío queda marcada para revisión y envío manual. Los datos del libro están separados de los leads y ventas.

## Publicación por entorno

1. Aplicar la migración `supabase/migrations/20261213175618_libro_reclamaciones_web.sql` en el proyecto Supabase del entorno. La clave de servicio debe estar disponible únicamente en el servidor. La API utiliza la misma configuración privada del backend.
2. Configurar secretos de GitHub por ambiente para `LIBRO_SMTP_HOST`, `LIBRO_SMTP_PUERTO` (465 con TLS o 587 con STARTTLS), `LIBRO_SMTP_USUARIO`, `LIBRO_SMTP_CLAVE` y `LIBRO_REMITENTE` (dirección de envío verificada). Usar un buzón de captura en pruebas. Evitar reutilizar credenciales entre entornos. El proceso reintentará las copias pendientes al configurar el correo.
3. Actualizar la configuración del sitio con `deploy/epsa-web.nginx.conf`, validar con `nginx -t` y recargar el servicio correspondiente. El flujo existente de GitHub publica archivos y API pero no sustituye la configuración del servidor Nginx.
4. Comprobar las tres rutas directas y los enlaces desde el pie, las citas y las cotizaciones. En un entorno aislado, registrar una queja y un reclamo ficticios, imprimir la hoja, verificar la copia y revisar la bandeja con ambos perfiles autorizados. Probar el rechazo a vendedores. No utilizar clientes reales para pruebas.
5. Si se revierte la interfaz, conservar las hojas y sus números. Atender las solicitudes recibidas aunque el sitio se encuentre en mantenimiento.

## Referencias para la revisión

- [Indecopi, preguntas frecuentes y plazo de respuesta](https://consumidor.gob.pe/wp-content/uploads/2020/07/Preguntas_Respuestas_LR_12.11.2025.pdf)
- [Reglamento del Libro de Reclamaciones](https://www.gob.pe/institucion/indecopi/normas-legales/3462732-decreto-supremo-n-011-2011-pcm)
- [Modelo de hoja, anexo I](https://cdn.www.gob.pe/uploads/document/file/3510113/Anexo%20I%20DS%20N%20101-2022-PCM_.pdf.pdf)
- [Ley 32495, acceso al libro](https://busquedas.elperuano.pe/dispositivo/NL/2457203-1/)
- [Reglamento de protección de datos personales](https://cdn.www.gob.pe/uploads/document/file/7568330/6426760-decreto-supremo-n-016-2024-jus-reglamento-de-la-ley-n-29733-ley-de-proteccion-de-datos-personales-publicado-nov-2024.pdf)
