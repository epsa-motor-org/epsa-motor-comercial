import { Router } from 'express';
import { autenticar, exigirRoles } from '../middleware/autenticacion';
import type { FabricaCliente } from '../middleware/autenticacion';
import { actualizarPreparacionUnidad, consultarPreparacionUnidad } from '../controllers/preparacion.unidad.controller';

const ROLES_PREPARACION = ['Gerente', 'Administradora', 'Vendedor'] as const;

export function crearRutasPreparacionUnidad(fabrica?: FabricaCliente) {
  const router = Router();
  router.get('/:coduni/preparacion', autenticar(fabrica), exigirRoles(...ROLES_PREPARACION), consultarPreparacionUnidad);
  router.patch('/:coduni/preparacion', autenticar(fabrica), exigirRoles(...ROLES_PREPARACION), actualizarPreparacionUnidad);
  return router;
}
