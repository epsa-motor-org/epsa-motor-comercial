import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { mensajeError } from "../../lib/errores";
import { ENTREGADA, entregaDeVentaApi } from "../../servicios/entregaCentral";
import { separacionActivaApi } from "../../servicios/separacionCentral";
import { sedesVentaApi, ventaDeUnidadApi } from "../../servicios/ventaCentral";
import { useToast } from "../ui";

function puedeDescargar(user, responsable) {
  const rol = String(user?.rol || "").toLowerCase();
  return rol === "gerente" || rol === "administradora"
    || (rol === "vendedor" && responsable != null && String(responsable) === String(user.codusu));
}

export default function BotonResumenComercial({ tipo, operacion, unidad, entregada = false }) {
  const { user } = useAuth();
  const toast = useToast();
  const [cargando, setCargando] = useState(false);
  const venta = tipo === "venta";
  const campoId = venta ? "codven" : "codsep";
  const numero = operacion?.[campoId];
  const responsable = operacion?.responsable?.codusu ?? operacion?.codusuResponsable;
  if (!numero || !unidad?.coduni || operacion.estado === "Cancelada" || !puedeDescargar(user, responsable)) return null;

  async function descargar() {
    if (cargando) return;
    setCargando(true);
    try {
      const consultar = venta ? ventaDeUnidadApi : separacionActivaApi;
      const vigente = await consultar(unidad.coduni);
      if (!vigente || String(vigente[campoId]) !== String(numero) || vigente.estado === "Cancelada") {
        throw new Error("Esta operación ya no está vigente en la ficha. Actualízala para ver su situación actual.");
      }
      if (!puedeDescargar(user, vigente.responsable?.codusu)) {
        throw new Error("La descarga está disponible para el responsable de la operación, gerencia y administración.");
      }
      if (!venta && vigente.ingresoConfirmado !== true) {
        throw new Error("El adelanto debe estar confirmado antes de descargar el resumen.");
      }
      const entrega = venta ? await entregaDeVentaApi(numero).catch(() => null) : null;
      const efectiva = entrega?.entrega?.sedeEfectiva;
      const acordada = entrega?.sedeAcordada || entrega?.entrega?.sedeAcordada;
      const sede = efectiva || acordada || vigente.sedeEntregaPrevista;
      let sedeEntrega = null;
      if (sede?.nombre) {
        const sedes = sede.codsed ? await sedesVentaApi().catch(() => []) : [];
        sedeEntrega = {
          nombre: sede.nombre,
          direccion: sedes.find((s) => s.codsed === String(sede.codsed))?.direccion,
          prevista: !efectiva && !acordada,
        };
      }
      const { descargarPdfResumen } = await import("../../lib/resumenComercial");
      await descargarPdfResumen(tipo, vigente, unidad, {
        entregada: entregada || entrega?.estado === ENTREGADA,
        sedeEntrega,
      });
    } catch (error) {
      toast(`No se pudo descargar el resumen. ${mensajeError(error)}`, "error");
    } finally {
      setCargando(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-secondary !py-2 text-[13px]"
      onClick={descargar}
      disabled={cargando}
      data-descargar-resumen={tipo}
    >
      {cargando ? "Preparando resumen…" : "Descargar resumen"}
    </button>
  );
}
