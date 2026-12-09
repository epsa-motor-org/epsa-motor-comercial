import { Router } from 'express';
import { autenticar, exigirRoles } from '../middleware/autenticacion';
import type { FabricaCliente } from '../middleware/autenticacion';
import { consultarHistorialUnidadController } from '../controllers/historial.unidad.controller';

export function crearRutasHistorialUnidad(fabrica?: FabricaCliente) {
  const router = Router();
  router.get('/:coduni/historial', autenticar(fabrica), exigirRoles('Gerente', 'Administradora', 'Vendedor'), consultarHistorialUnidadController);
  return router;
}
