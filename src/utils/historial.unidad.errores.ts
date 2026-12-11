import type { Response } from 'express';
import { ErrorHttp } from './errores';

export function responderErrorHistorialUnidad(res: Response, error: unknown) {
  if (error instanceof ErrorHttp) return res.status(error.status).json({ ok: false, message: error.message });
  const codigo = (error as { code?: string } | null)?.code ?? '';
  const errores: Record<string, [number, string]> = {
    '42501': [403, 'No tienes permisos para consultar el historial de esta unidad'],
    PT400: [400, 'Los filtros del historial no son válidos'],
    PT404: [404, 'No se encontró la unidad solicitada'],
    PGRST202: [503, 'El historial no está disponible temporalmente']
  };
  const [status, message] = errores[codigo] ?? [500, 'Error interno al consultar el historial'];
  return res.status(status).json({ ok: false, message });
}
