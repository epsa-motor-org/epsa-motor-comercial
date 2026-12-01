// Secciones del panel, organizadas en 3 bloques limpios (HU-028 / EMT-33)
// Una sola lista para el menú lateral y para «Roles y permisos».
// «Pedidos» hereda el permiso de «ventas» sin duplicar filas en Roles y permisos (enPermisos: false).
import { MODO_REAL } from "../lib/config";

export const GRUPOS_PANEL = [
  {
    titulo: "Gestión Comercial",
    items: [
      { to: "/admin", label: "Resumen", seccion: "resumen", icono: "resumen", end: true, fija: true, descripcion: "Indicadores diarios del negocio." },
      { to: "/admin/leads", label: "Leads", seccion: "leads", icono: "leads", descripcion: "Interesados y asignación por vendedor." },
      { to: "/admin/seguimiento", label: "Seguimiento", seccion: "seguimiento", icono: "seguimiento", descripcion: "Contactos y próximos recordatorios." },
      ...(MODO_REAL ? [] : [{ to: "/admin/separaciones", label: "Separaciones", seccion: "separaciones", icono: "separaciones", descripcion: "Motos separadas con adelanto." }]),
      { to: "/admin/ventas", label: "Ventas a clientes", seccion: "ventas", icono: "ventas", descripcion: "Ventas, pedidos, pagos y entregas." },
      { to: "/admin/pedidos", label: "Pedidos", seccion: "ventas", icono: "pedidos", enPermisos: false, descripcion: "Solicitudes sin unidad asignada." },
      ...(MODO_REAL ? [] : [{ to: "/admin/metas", label: "Metas", seccion: "metas", icono: "metas", descripcion: "Metas mensuales por sede." }]),
    ],
  },
  {
    titulo: "Operaciones e Inventario",
    items: [
      { to: "/admin/disponibilidad", label: "Disponibilidad", seccion: "disponibilidad", icono: "disponibilidad", descripcion: "Stock libre compartido por modelo y sede." },
      { to: "/admin/inventario", label: "Inventario", seccion: "inventario", icono: "inventario", descripcion: "Ficha, ubicación, techo y estado por unidad." },
      { to: "/admin/movimientos", label: "Movimientos", seccion: "movimientos", icono: "movimientos", descripcion: "Traslados entre almacén, talleres y sedes." },
      { to: "/admin/preparacion", label: "Preparación", seccion: "preparacion", icono: "preparacion", descripcion: "Armado, techo y condición de entrega." },
      { to: "/admin/compras", label: "Compras a proveedor", seccion: "compras", icono: "compras", descripcion: "Compras a Crosland y motos por identificar." },
      { to: "/admin/facturas-recibidas", label: "Facturas recibidas", seccion: "facturasRecibidas", icono: "facturasRecibidas", descripcion: "Facturas de proveedor y revisión automática." },
    ],
  },
  {
    titulo: "Administración y Catálogo",
    items: [
      { to: "/admin/modelos", label: "Modelos", seccion: "modelos", icono: "modelos", descripcion: "Catálogo, precios y fotos de la web." },
      { to: "/admin/ubicaciones", label: "Ubicaciones", seccion: "ubicaciones", icono: "ubicaciones", descripcion: "Sedes, almacenes y talleres autorizados." },
      { to: "/admin/equipo", label: "Equipo", seccion: "equipo", icono: "equipo", descripcion: "Cuentas del panel, roles y turnos." },
      { to: "/admin/permisos", label: "Roles y permisos", seccion: "permisos", icono: "permisos", soloGerente: true, descripcion: "Secciones visibles por cada rol." },
    ],
  },
];

// Roles que el gerente puede limitar y su nombre en la base de datos
export const ROLES_LIMITABLES = [
  { id: "administradora", nombre: "Administradora" },
  { id: "vendedor", nombre: "Vendedor" },
];
