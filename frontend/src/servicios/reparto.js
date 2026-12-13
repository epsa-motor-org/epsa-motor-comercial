// HU-035 · Servicios del reparto automático durante la ausencia (API de Michelle, PR #84)
// Todas las llamadas van con la sesión del usuario; el servidor valida que sea Gerente o Administradora.
import { pedir } from "../lib/api";
import { modoDesdeApi, pendienteDesdeApi, resultadoDesdeApi, servicioNoDisponible, vendedorDesdeApi } from "../lib/reparto";

// Si la API publicada todavía no tiene estas rutas, no se insiste cada pocos segundos: se recuerda el aviso
// hasta recargar la página (mismo criterio que otras funciones nuevas del panel)
let ausente = null;
async function consultar(ruta) {
  if (ausente) throw ausente;
  try { return await pedir(ruta); }
  catch (e) { if (servicioNoDisponible(e)) ausente = e; throw e; }
}

export const modoRepartoApi = () => consultar("/api/leads/reparto/ausencia").then((r) => modoDesdeApi(r.data));

// Activar o desactivar. Activar estando ya activo vuelve a intentar los interesados que siguen pendientes.
export const cambiarModoRepartoApi = (activo) =>
  pedir("/api/leads/reparto/ausencia", { metodo: "PUT", cuerpo: { activo: activo === true } }).then((r) => resultadoDesdeApi(r.data));

// Pendientes con su motivo (páginas de 200, el máximo que acepta la API)
export async function pendientesRepartoApi() {
  const items = []; let total = 0;
  for (let offset = 0, n = 0; n < 20; n++, offset += 200) {
    const r = await consultar(`/api/leads/reparto/pendientes?limite=200&offset=${offset}`);
    const lote = Array.isArray(r.data?.items) ? r.data.items : [];
    total = Number(r.data?.total ?? items.length + lote.length);
    items.push(...lote.map(pendienteDesdeApi));
    if (lote.length < 200 || items.length >= total) break;
  }
  return { items, total: Math.max(total, items.length) };
}

export const vendedoresRepartoApi = () =>
  consultar("/api/leads/reparto/vendedores").then((r) => (Array.isArray(r.data) ? r.data : []).map(vendedorDesdeApi));
