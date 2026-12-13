import { jsPDF } from "jspdf";
import { CON_TECHO, SIN_TECHO, nombreComprador, soles, techoInstaladoDe } from "../servicios/separacionCentral";
import { EMPRESA } from "./empresa";
import { formatoDia, limpiarTexto } from "./validar";

const MARINO = [7, 30, 61];
const ROJO = [207, 36, 52];
const TEXTO = [25, 39, 56];
const SECUNDARIO = [72, 88, 108];
const LINEA = [221, 229, 239];
const FONDO = [240, 245, 251];

const fecha = (valor) => formatoDia(valor, { day: "2-digit", month: "2-digit", year: "numeric" });
const tieneMonto = (valor) => ["number", "string"].includes(typeof valor) && String(valor).trim() !== "" && Number.isFinite(Number(valor));
const monto = (valor) => tieneMonto(valor) ? soles(Number(valor)) : "Sin dato registrado";

function plazoPorInstalacion(techo, unidad, fechaSeparacion) {
  if (techo?.decision !== CON_TECHO || techo.requiereInstalacion === false) return "";
  const estadoFisico = unidad?.preparacion?.operativa?.techo;
  const porConfirmar = "Fecha de entrega por confirmar con EPSA Motor.";
  if (!techo.codtte || !["Instalado", "Pendiente", "En proceso", "No requiere"].includes(estadoFisico?.estado)) return porConfirmar;
  if (estadoFisico.estado === "Instalado" && !estadoFisico.codtte) return porConfirmar;
  const instalado = techoInstaladoDe(unidad);
  const proveedorDistinto = techo.codpro && unidad.codproTecho && String(techo.codpro) !== String(unidad.codproTecho);
  const colorDistinto = techo.color && unidad.colorTecho
    && limpiarTexto(techo.color).toLowerCase() !== limpiarTexto(unidad.colorTecho).toLowerCase();
  if (instalado && instalado.codtte === String(techo.codtte) && !proveedorDistinto && !colorDistinto) return "";
  if (!fechaSeparacion) return porConfirmar;
  return "El techo elegido está pendiente de instalación. Plazo estimado de entrega de 15 a 20 días desde la separación. Separación registrada el " + fechaSeparacion + ".";
}

export function datosResumenComercial(tipo, operacion, unidad, { entregada = false, sedeEntrega = null } = {}) {
  const venta = tipo === "venta";
  const comprador = operacion.comprador;
  const techo = venta ? operacion.techo : operacion.decisionTecho;
  const techoAcordado = techo?.decision === CON_TECHO;
  const detalleTecho = techoAcordado
    ? [operacion.techoNombre || techo.nombre || CON_TECHO, operacion.techoMarca || techo.marca, operacion.techoColor || techo.color].filter(Boolean).join(" · ")
    : techo?.decision;
  const adelanto = operacion.adelantoSeparacion;
  const fechaSeparacion = fecha(venta ? adelanto?.fechaRegistro : operacion.fechaRegistro);
  const precioBase = operacion.precioBaseAcordado;
  const descuento = operacion.descuento;
  const desgloseMoto = tieneMonto(precioBase) && tieneMonto(descuento);
  const descuentoExcedeMoto = desgloseMoto && Number(descuento) > Number(precioBase);
  const precioNetoMoto = desgloseMoto && !descuentoExcedeMoto ? Number(precioBase) - Number(descuento) : null;
  const descuentoTexto = tieneMonto(descuento) && Number(descuento) > 0 ? "- " + monto(descuento) : monto(descuento);
  const precioTecho = techoAcordado ? monto(operacion.adicionalTechoAcordado)
    : techo?.decision === SIN_TECHO ? monto(0) : techo?.decision || "Sin dato registrado";
  const precio = [
    ["Precio base de la moto", monto(precioBase)],
    [descuentoExcedeMoto ? "Descuento registrado" : "Descuento aplicado a la moto", descuentoTexto],
    ...(precioNetoMoto !== null ? [["Subtotal de la moto", monto(precioNetoMoto)]] : []),
    ["Precio del techo (por separado)", precioTecho],
    ["Total de la venta", monto(operacion.importe), "total"],
    ...(adelanto?.ingresoConfirmado === true ? [["Adelanto de separación (incluido en total recibido)", monto(adelanto.monto)]] : []),
    ["Total recibido", monto(operacion.totalRecibido)],
    [operacion.modalidad === "Crédito" ? "Saldo a crédito" : "Saldo pendiente", monto(operacion.saldo), "saldo"],
  ];
  const separacion = [
    ["Adelanto confirmado", monto(operacion.monto), "total"],
    ["Medio de pago", operacion.medioPago],
    ["Fecha del adelanto", fecha(operacion.fechaPago)],
  ];

  return {
    titulo: venta ? "Resumen de venta" : "Resumen de separación",
    numero: venta ? operacion.codven : operacion.codsep,
    fecha: fecha(venta ? operacion.fechaVenta : operacion.fechaRegistro),
    datos: [
      ["Comprador", nombreComprador(comprador) || comprador?.nombre],
      ...(comprador?.numeroDocumento ? [[comprador.tipoDocumento || "Documento", comprador.numeroDocumento]] : []),
      ["Asesor responsable", operacion.responsable?.nombre],
      ...(venta ? [["Sede de atención", operacion.sedeAtencion?.nombre], ["Modalidad", operacion.modalidad]] : []),
      ...(sedeEntrega ? [[sedeEntrega.prevista ? "Sede de entrega prevista" : "Sede de entrega", [sedeEntrega.nombre, sedeEntrega.direccion].filter(Boolean).join(" · ")]] : []),
    ],
    unidad: [
      ["Modelo", unidad.nommod],
      ["Color", unidad.coluni],
      ["Motor", unidad.nummotuni],
      ["Chasis", unidad.chauni],
      ["Techo elegido", detalleTecho],
    ],
    importes: venta ? precio : separacion,
    plazo: entregada ? "" : plazoPorInstalacion(techo, unidad, fechaSeparacion),
    nota: venta
      ? descuentoExcedeMoto
        ? "El descuento registrado supera el precio base de la moto. Confirma el desglose con EPSA Motor. La boleta o factura electrónica se emite por separado."
        : "La boleta o factura electrónica se emite por separado."
      : "El precio final y el saldo se detallan al registrar la venta.",
  };
}

export function crearPdfResumen(resumen, logo) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const margen = 17;
  const derecha = ancho - margen;
  const contenido = derecha - margen;
  const columna = (contenido - 6) / 2;
  const linea = (y) => {
    doc.setDrawColor(...LINEA);
    doc.setLineWidth(0.25);
    doc.line(margen, y, derecha, y);
  };
  const estilo = (size, color = TEXTO, font = "normal") => {
    doc.setFont("helvetica", font);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const valor = (text) => limpiarTexto(text) || "Sin dato registrado";
  let y;

  function cabecera() {
    doc.setFillColor(...ROJO);
    doc.rect(0, 0, ancho, 2, "F");
    const img = doc.getImageProperties(logo);
    doc.addImage(logo, "PNG", margen, 12, 64, 64 * img.height / img.width, "epsa-motor", "FAST");

    estilo(10, MARINO, "bold");
    doc.text(EMPRESA.razon, derecha, 17, { align: "right" });
    estilo(9, SECUNDARIO);
    doc.text("RUC " + EMPRESA.ruc, derecha, 22, { align: "right" });
    linea(36);

    estilo(23, MARINO, "bold");
    doc.text(resumen.titulo, margen, 49);
    estilo(10, MARINO, "bold");
    doc.text("Operación N° " + resumen.numero, derecha, 45, { align: "right" });
    estilo(9, SECUNDARIO);
    doc.text(resumen.fecha, derecha, 51, { align: "right" });
    y = 60;
  }

  function reservar(espacio) {
    if (y + espacio > alto - 28) {
      doc.addPage();
      cabecera();
    }
  }

  function prepararFicha(filas) {
    estilo(10, TEXTO, "bold");
    return filas.map(([etiqueta, texto]) => [etiqueta, doc.splitTextToSize(valor(texto), columna - 12)]);
  }

  function ficha(titulo, filas, x, altoFicha) {
    doc.setFillColor(...FONDO);
    doc.roundedRect(x, y, columna, altoFicha, 2, 2, "F");
    estilo(10, MARINO, "bold");
    doc.text(titulo, x + 6, y + 8);
    let base = y + 16;
    for (const [etiqueta, texto] of filas) {
      estilo(8, SECUNDARIO);
      doc.text(etiqueta, x + 6, base);
      estilo(10, TEXTO, "bold");
      doc.text(texto, x + 6, base + 4);
      base += 6 + texto.length * 4.2;
    }
  }

  cabecera();
  const datos = prepararFicha(resumen.datos);
  const unidad = prepararFicha(resumen.unidad);
  const altoFicha = 17 + Math.max(...[datos, unidad].map((filas) => filas.reduce((sum, [, texto]) => sum + 6 + texto.length * 4.2, 0)));
  ficha("Cliente y operación", datos, margen, altoFicha);
  ficha("Moto y techo", unidad, margen + columna + 6, altoFicha);
  y += altoFicha + 9;

  reservar(17);
  estilo(12, MARINO, "bold");
  doc.text("Detalle de importes", margen, y);
  y += 4;
  linea(y);
  for (const [etiqueta, importe, tipo] of resumen.importes) {
    reservar(8);
    if (tipo) {
      doc.setFillColor(...(tipo === "total" ? MARINO : FONDO));
      doc.rect(margen, y, contenido, 8, "F");
    }
    estilo(tipo ? 10 : 9, tipo === "total" ? [255, 255, 255] : TEXTO, tipo ? "bold" : "normal");
    doc.text(etiqueta, margen + 3, y + 5.4);
    doc.text(valor(importe), derecha - 3, y + 5.4, { align: "right" });
    y += 8;
    if (!tipo) linea(y);
  }

  y += 7;
  if (resumen.plazo) {
    estilo(9, TEXTO);
    const texto = doc.splitTextToSize(resumen.plazo, contenido - 13);
    const altura = 13 + texto.length * 4;
    reservar(altura + 4);
    doc.setFillColor(...FONDO);
    doc.roundedRect(margen, y, contenido, altura, 2, 2, "F");
    doc.setFillColor(...ROJO);
    doc.rect(margen, y + 1, 1, altura - 2, "F");
    estilo(10, MARINO, "bold");
    doc.text("Plazo de entrega", margen + 6, y + 7);
    estilo(9);
    doc.text(texto, margen + 6, y + 12);
    y += altura + 5;
  }
  estilo(8, SECUNDARIO);
  const nota = doc.splitTextToSize(resumen.nota, contenido);
  reservar(nota.length * 4);
  estilo(8, SECUNDARIO);
  doc.text(nota, margen, y + 2);

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i += 1) {
    doc.setPage(i);
    linea(alto - 20);
    estilo(8, SECUNDARIO);
    doc.text(EMPRESA.telefono + "  ·  " + EMPRESA.correo, margen, alto - 14);
    doc.text("epsamotor.com.pe", derecha, alto - 14, { align: "right" });
  }
  doc.setProperties({ title: resumen.titulo, author: EMPRESA.razon });
  return doc;
}

export async function descargarPdfResumen(tipo, operacion, unidad, contexto) {
  const respuesta = await fetch("/assets/epsa_motor_logo.png");
  if (!respuesta.ok) throw new Error("No se pudo cargar el logo de EPSA Motor. Vuelve a intentarlo.");
  const logo = new Uint8Array(await respuesta.arrayBuffer());
  const resumen = datosResumenComercial(tipo, operacion, unidad, contexto);
  crearPdfResumen(resumen, logo).save("resumen-" + tipo + "-" + resumen.numero + ".pdf");
}
