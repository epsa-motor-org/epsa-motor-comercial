// HU-020 · Historial cronológico de una moto (contrato de Michelle, docs/HU-020.md)
// El servidor arma la cronología desde los registros reales (compra, traslados, preparación, pedidos, separaciones,
// ventas, pagos, cancelaciones, correcciones, entregas y retornos), la ordena y la pagina. Aquí solo se traduce cada
// evento a texto: no se recalcula el orden, el conteo ni el contenido.

export const CATEGORIAS = [
  { id: "", nombre: "Todo" },
  { id: "Logística/Preparación", nombre: "Logística y preparación" },
  { id: "Comercial", nombre: "Comercial" },
  { id: "Entregas/Retornos", nombre: "Entregas y retornos" },
];
export const TAMANO_PAGINA = 20;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const dinero = (n) => (n === null || n === undefined || n === "" || Number.isNaN(Number(n)) ? "" : `S/ ${Number(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const limpio = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const unir = (...partes) => partes.filter(Boolean).join(" · ");

// «9 dic 2026, 14:05» o solo el día cuando la fuente guarda solo la fecha. La hora llega ya en Lima (o tal como se
// registró, si la fuente no guarda zona): no se convierte en el navegador.
export function fechaEvento(ev) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ev?.fecha || ""));
  if (!m) return "";
  const dia = `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}`;
  const h = /^(\d{2}):(\d{2})/.exec(String(ev?.hora || ""));
  return h && ev?.zonaHoraria !== "Solo fecha" ? `${dia}, ${h[1]}:${h[2]}` : dia;
}

const ESTADO_PREP = { Pendiente: "pendiente", Terminado: "terminado", "En proceso": "en proceso", Instalado: "instalado", "No requiere": "no requiere" };
const estadoPrep = (t) => ESTADO_PREP[t] || limpio(t).toLowerCase();

// Líneas de detalle por tipo de evento, solo con los datos que el servidor proyecta para cada fuente
export function detalleEvento(ev) {
  const d = ev?.detalle || {};
  const l = [];
  switch (ev?.tipo) {
    case "COMPRA_REGISTRADA":
      l.push(unir(d.codcom && `Compra N.º ${d.codcom}`, d.cantidad && `${d.cantidad} ${Number(d.cantidad) === 1 ? "moto" : "motos"}`, d.color && `color ${limpio(d.color)}`, d.estado));
      break;
    case "FACTURA_COMPRA_REGISTRADA":
      l.push(unir(d.numero && `Factura ${limpio(d.numero)}`, d.emisor && limpio(d.emisor), d.fechaEmision && `emitida el ${d.fechaEmision.split("-").reverse().join("/")}`));
      break;
    case "DOCUMENTO_COMPRA_IMPORTADO":
      l.push(unir(d.tipo && limpio(d.tipo), (d.serie || d.numero) && `${limpio(d.serie)}${d.serie && d.numero ? "-" : ""}${limpio(d.numero)}`, d.estado));
      break;
    case "UNIDAD_IDENTIFICADA":
      l.push("Motor y chasis registrados en el inventario.");
      break;
    case "MOVIMIENTO_INICIADO":
    case "RECEPCION_CONFIRMADA":
      l.push(unir(d.origen && d.destino ? `De ${limpio(d.origen)} a ${limpio(d.destino)}` : "", d.estado && `estado ${limpio(d.estado).toLowerCase()}`));
      if (d.observacion) l.push(limpio(d.observacion));
      break;
    case "PREPARACION_ARMADO_ACTUALIZADA":
    case "PREPARACION_TECHO_ACTUALIZADA":
      l.push(`${d.etapa === "Armado" ? "Armado" : "Techo"}: ${estadoPrep(d.estadoAnterior)} → ${estadoPrep(d.estadoNuevo)}`);
      if (d.proveedor) l.push(`Proveedor: ${limpio(d.proveedor)}`);
      if (d.observacion) l.push(limpio(d.observacion));
      break;
    case "SEPARACION_REGISTRADA":
      l.push(unir(d.codsep && `Separación N.º ${d.codsep}`, Number(d.adelanto) > 0 && `adelanto ${dinero(d.adelanto)}${d.medioPago ? ` en ${limpio(d.medioPago)}` : ""}`, d.estado && `estado ${limpio(d.estado).toLowerCase()}`));
      break;
    case "DECISION_TECHO_SEPARACION":
    case "DECISION_TECHO_VENTA":
      l.push(unir(d.codsep ? `Separación N.º ${d.codsep}` : d.codven && `Venta N.º ${d.codven}`, d.decision && `techo: ${limpio(d.decision).toLowerCase()}`));
      break;
    case "VENTA_REGISTRADA":
      l.push(unir(d.codven && `Venta N.º ${d.codven}`, d.estado && limpio(d.estado).toLowerCase()));
      l.push(unir(d.importe !== undefined && `Total ${dinero(d.importe)}`, Number(d.descuento) > 0 && `descuento ${dinero(d.descuento)}`, d.saldo !== undefined && `saldo ${dinero(d.saldo)}`));
      break;
    case "PAGO_REGISTRADO":
      l.push(unir(d.monto !== undefined && `${dinero(d.monto)}${d.medioPago ? ` en ${limpio(d.medioPago)}` : ""}`, d.numero && `pago N.º ${d.numero}`, d.codven && `venta N.º ${d.codven}`));
      if (d.referencia) l.push(`Referencia: ${limpio(d.referencia)}`);
      if (d.confirmadoPor) l.push(`Confirmado por ${limpio(d.confirmadoPor)}`);
      break;
    case "VENTA_CANCELADA":
    case "SEPARACION_CANCELADA":
    case "OPERACION_CANCELADA":
      if (d.motivo) l.push(`Motivo: ${limpio(d.motivo)}`);
      if (d.estadoAnterior || d.estadoResultante) l.push(unir(d.estadoAnterior && `Antes: ${limpio(d.estadoAnterior)}`, d.estadoResultante && `después: ${limpio(d.estadoResultante)}`));
      break;
    case "ENTREGA_REGISTRADA":
      l.push(unir(d.codven && `Venta N.º ${d.codven}`, d.modalidad && limpio(d.modalidad).toLowerCase(), d.sede && `en ${limpio(d.sede)}`));
      if (d.receptor) l.push(`Recibió: ${limpio(d.receptor)}`);
      if (d.documentosPendientes) l.push("Quedaron documentos pendientes (tarjeta o placa).");
      break;
    case "RETORNO_FISICO_REGISTRADO":
      l.push(unir(d.codven && `Venta N.º ${d.codven}`, d.ubicacion && `quedó en ${limpio(d.ubicacion)}`));
      if (d.condicion) l.push(`Condición: ${limpio(d.condicion)}`);
      if (d.observacion) l.push(limpio(d.observacion));
      break;
    case "CORRECCION_RELACION": {
      // Vendedor: el servidor manda el detalle vacío (marcador neutro aprobado por el PO); no se muestra nada más
      if (!Object.keys(d).length) break;
      l.push(unir(d.codven && `Venta N.º ${d.codven}`, d.tipo && limpio(d.tipo).toLowerCase()));
      const ca = d.compradorAnterior?.nombre && limpio(d.compradorAnterior.nombre);
      const cn = d.compradorNuevo?.nombre && limpio(d.compradorNuevo.nombre);
      if (ca && cn && ca !== cn) l.push(`Comprador: ${ca} → ${cn}`);
      if (d.unidadAnterior && d.unidadNueva && String(d.unidadAnterior) !== String(d.unidadNueva)) l.push(`Moto N.º ${d.unidadAnterior} → N.º ${d.unidadNueva}`);
      if (d.motivo) l.push(`Motivo: ${limpio(d.motivo)}`);
      break;
    }
    case "PEDIDO_CREADO":
    case "PEDIDO_UNIDAD_PROPUESTA":
    case "PEDIDO_VINCULADO":
    case "PEDIDO_CANCELADO":
    case "PEDIDO_ACTUALIZADO":
      l.push(unir(d.codped && `Pedido N.º ${d.codped}`, d.estadoAnterior && `antes ${limpio(d.estadoAnterior).toLowerCase()}`, d.destino && `destino ${limpio(d.destino)}`));
      break;
    default:
      break;
  }
  return l.filter(Boolean);
}

// Guía de remisión de una entrega: referencia escrita, archivo o ambos (Sprint 3: solo referencia, sin archivo)
export function guiaEvento(ev) {
  if (ev?.tipo !== "ENTREGA_REGISTRADA") return null;
  const d = ev.detalle || {};
  return { referencia: limpio(d.referenciaGuia), adjunta: d.tieneGuiaAdjunta === true, codven: d.codven ? String(d.codven) : ev.referencias?.codven || "" };
}

export const TONO_CATEGORIA = { "Logística/Preparación": "logistica", Comercial: "comercial", "Entregas/Retornos": "entregas" };
export const NOMBRE_CATEGORIA = Object.fromEntries(CATEGORIAS.filter((c) => c.id).map((c) => [c.id, c.nombre]));

// Une una página nueva con las ya cargadas sin repetir eventos (el servidor ya los entrega en orden)
export function juntarPaginas(previos, nuevos) {
  const vistos = new Set((previos || []).map((e) => e.id));
  return [...(previos || []), ...(nuevos || []).filter((e) => !vistos.has(e.id))];
}

// Mensaje para cada respuesta de error del historial
export function mensajeHistorial(e) {
  if (e?.detalle?.sinRuta) return "El historial de la moto estará disponible cuando se publique la versión del servidor.";
  if (e?.status === 401) return "Tu sesión venció. Vuelve a ingresar para ver el historial.";
  if (e?.status === 403) return "Tu usuario no tiene permiso para ver el historial de esta moto.";
  if (e?.status === 404) return "No se encontró esta moto.";
  if (e?.status === 0) return "No se pudo conectar. Revisa tu internet y vuelve a intentarlo.";
  return e?.message ? `No se pudo cargar el historial: ${e.message}` : "No se pudo cargar el historial.";
}

// Guía adjunta de la entrega: PDF, JPEG, PNG o WebP hasta 5 MB (5,242,880 bytes), igual que el servidor
export const TIPOS_GUIA = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export const MAX_BYTES_GUIA = 5242880;
export function errorArchivoGuia(archivo) {
  if (!archivo) return "";
  if (!TIPOS_GUIA.includes(archivo.type)) return "La guía debe ser un PDF o una imagen JPG, PNG o WebP.";
  if (archivo.size > MAX_BYTES_GUIA) return "La guía no puede pasar de 5 MB.";
  if (!archivo.size) return "El archivo está vacío.";
  return "";
}
