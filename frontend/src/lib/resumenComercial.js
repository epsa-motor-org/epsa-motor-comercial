import { jsPDF } from "jspdf";
import { nombreComprador, soles } from "../servicios/separacionCentral";
import { formatoDia, limpiarTexto } from "./validar";

const MARINO = [7, 30, 61];
const fecha = (valor) => formatoDia(valor, { day: "2-digit", month: "2-digit", year: "numeric" });
const tieneMonto = (valor) => ["number", "string"].includes(typeof valor) && String(valor).trim() !== "" && Number.isFinite(Number(valor));
const monto = (valor) => tieneMonto(valor) ? soles(Number(valor)) : "Sin dato registrado";

export function datosResumenComercial(tipo, operacion, unidad) {
  const venta = tipo === "venta";
  const comprador = operacion.comprador;
  const techo = venta ? operacion.techo : operacion.decisionTecho;
  const detalleTecho = techo?.decision === "Con techo"
    ? [operacion.techoNombre || techo.nombre || "Con techo", operacion.techoMarca || techo.marca, operacion.techoColor || techo.color].filter(Boolean).join(" · ")
    : techo?.decision;
  const adelanto = operacion.adelantoSeparacion;
  const descuento = operacion.descuento;
  const precio = [
    ["Precio acordado de la moto", monto(operacion.precioBaseAcordado)],
    ["Adicional de techo", techo?.decision === "Con techo" ? monto(operacion.adicionalTechoAcordado) : techo?.decision || "Sin dato registrado"],
    ["Descuento aplicado", tieneMonto(descuento) && Number(descuento) > 0 ? `- ${monto(descuento)}` : monto(descuento)],
    ["Total de la venta", monto(operacion.importe), true],
    ...(adelanto?.ingresoConfirmado === true ? [["Adelanto aplicado (incluido en el total recibido)", monto(adelanto.monto)]] : []),
    ["Total recibido", monto(operacion.totalRecibido)],
    [operacion.modalidad === "Crédito" ? "Saldo a crédito" : "Saldo pendiente", monto(operacion.saldo), true],
  ];
  const separacion = [
    ["Adelanto confirmado", monto(operacion.monto), true],
    ["Medio de pago", operacion.medioPago],
    ["Fecha del adelanto", fecha(operacion.fechaPago)],
  ];
  return {
    titulo: venta ? "Resumen de venta" : "Resumen de separación",
    numero: venta ? operacion.codven : operacion.codsep,
    datos: [
      [venta ? "Fecha de venta" : "Fecha de separación", fecha(venta ? operacion.fechaVenta : operacion.fechaRegistro)],
      ["Comprador", nombreComprador(comprador) || comprador?.nombre],
      ...(comprador?.numeroDocumento ? [[comprador.tipoDocumento || "Documento", comprador.numeroDocumento]] : []),
      ["Responsable", operacion.responsable?.nombre],
      ...(venta ? [["Sede de atención", operacion.sedeAtencion?.nombre], ["Modalidad", operacion.modalidad]] : []),
    ],
    unidad: [
      ["Modelo", unidad.nommod],
      ["Color", unidad.coluni],
      ["Número de motor", unidad.nummotuni],
      ["Número de chasis", unidad.chauni],
      ["Techo elegido", detalleTecho],
    ],
    importes: venta ? precio : separacion,
    nota: venta
      ? "Resumen comercial de la operación. La boleta o factura electrónica se emite por separado."
      : "Resumen comercial de la separación. El precio final y el saldo se detallan al registrar la venta.",
  };
}

export function crearPdfResumen(resumen) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const margen = 18;
  const derecha = ancho - margen;
  const anchoEtiqueta = 87;
  let y;

  function cabecera() {
    doc.setFillColor(...MARINO);
    doc.rect(0, 0, ancho, 46, "F");
    doc.setTextColor(255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("EPSA MOTOR", margen, 15);
    doc.setFontSize(22);
    doc.text(resumen.titulo, margen, 28);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Operación N° ${resumen.numero}`, margen, 37);
    doc.setTextColor(...MARINO);
    y = 57;
  }

  function reservar(espacio) {
    if (y + espacio > alto - margen) {
      doc.addPage();
      cabecera();
    }
  }

  function seccion(titulo, filas) {
    reservar(26);
    doc.setFillColor(235, 240, 247);
    doc.rect(margen, y, derecha - margen, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(titulo, margen + 3, y + 5.5);
    y += 15;

    for (const [etiqueta, valor, destacado] of filas) {
      doc.setFont("helvetica", destacado ? "bold" : "normal");
      doc.setFontSize(10);
      const izq = doc.splitTextToSize(etiqueta, anchoEtiqueta - 7);
      const der = doc.splitTextToSize(limpiarTexto(valor) || "Sin dato registrado", derecha - margen - anchoEtiqueta - 3);
      const espacio = 5 * Math.max(izq.length, der.length) + 3;
      reservar(espacio);
      doc.setFont("helvetica", destacado ? "bold" : "normal");
      doc.setFontSize(10);
      doc.text(izq, margen + 3, y);
      doc.text(der, margen + anchoEtiqueta, y);
      doc.setDrawColor(222, 230, 240);
      doc.line(margen, y + espacio - 5, derecha, y + espacio - 5);
      y += espacio;
    }
    y += 4;
  }

  cabecera();
  seccion("Datos de la operación", resumen.datos);
  seccion("Moto", resumen.unidad);
  seccion("Importes", resumen.importes);
  reservar(17);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(doc.splitTextToSize(resumen.nota, derecha - margen), margen, y + 3);
  doc.setProperties({ title: resumen.titulo, author: "EPSA Motor" });
  return doc;
}
