import { Router } from 'express';
import { autenticar, exigirRoles } from '../middleware/autenticacion';
import type { FabricaCliente } from '../middleware/autenticacion';
import { registrarLeadManual } from '../controllers/lead.controller';
import { asignarResponsableLead, listarLeadsGestion, listarResponsablesLead } from '../controllers/lead.asignacion.controller';
import {
  configurarModoAusenciaLead,
  consultarModoAusenciaLead,
  listarLeadsRepartoPendientes,
  listarVendedoresReparto
} from '../controllers/lead.reparto.controller';

export function crearRutasLead(fabrica?: FabricaCliente) {
  const router = Router();
  // Las rutas estáticas se registran antes que cualquier ruta con parámetros.
  router.get('/reparto/ausencia', autenticar(fabrica), exigirRoles('Gerente', 'Administradora'), consultarModoAusenciaLead);
  router.put('/reparto/ausencia', autenticar(fabrica), exigirRoles('Gerente', 'Administradora'), configurarModoAusenciaLead);
  router.get('/reparto/pendientes', autenticar(fabrica), exigirRoles('Gerente', 'Administradora'), listarLeadsRepartoPendientes);
  router.get('/reparto/vendedores', autenticar(fabrica), exigirRoles('Gerente', 'Administradora'), listarVendedoresReparto);
  router.get('/', autenticar(fabrica), exigirRoles('Gerente', 'Administradora', 'Vendedor'), listarLeadsGestion);
  router.get('/responsables', autenticar(fabrica), exigirRoles('Gerente', 'Administradora'), listarResponsablesLead);
  router.patch('/:codlea/responsable', autenticar(fabrica), exigirRoles('Gerente', 'Administradora'), asignarResponsableLead);
  router.post('/', autenticar(fabrica), exigirRoles('Gerente', 'Administradora', 'Vendedor'), registrarLeadManual);
  return router;
}
