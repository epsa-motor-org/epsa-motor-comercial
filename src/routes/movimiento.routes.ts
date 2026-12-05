import { Router } from 'express';
import { confirmarRecepcion, consultarMovimientos, iniciarMovimiento } from '../controllers/movimiento.controller';
import { autenticar, exigirRoles } from '../middleware/autenticacion';
import type { FabricaCliente } from '../middleware/autenticacion';

const ROLES_CONSULTA = ['Gerente', 'Administradora', 'Vendedor'] as const;

export function crearRutasMovimiento(fabrica?: FabricaCliente) {
  const router = Router();
  router.post('/:coduni/movimientos', autenticar(fabrica), exigirRoles(...ROLES_CONSULTA), iniciarMovimiento);
  router.patch('/:coduni/movimientos/:codmub/recepcion', autenticar(fabrica), exigirRoles(...ROLES_CONSULTA), confirmarRecepcion);
  router.get('/:coduni/movimientos', autenticar(fabrica), exigirRoles(...ROLES_CONSULTA), consultarMovimientos);
  return router;
}
