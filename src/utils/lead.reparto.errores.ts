import type { Response } from 'express';
import { ErrorHttp } from './errores';

export function responderErrorRepartoLead(res: Response, error: unknown) {
  if (error instanceof ErrorHttp) return res.status(error.status).json({ ok: false, message: error.message });
  const codigo = (error as { code?: string } | null)?.code;
  const errores: Record<string, [number, string]> = {
    '42501': [403, 'No tienes permisos para gestionar el reparto de leads'],
    PT400: [400, 'Revisa los datos enviados para el reparto'],
    PT404: [404, 'El lead no existe'],
    '40001': [409, 'El lead cambió mientras se procesaba el reparto'],
    '40P01': [409, 'Conflicto concurrente al procesar el reparto; vuelve a intentarlo']
  };
  const [status, message] = errores[codigo ?? ''] ?? [500, 'Error interno al procesar el reparto de leads'];
  return res.status(status).json({ ok: false, message });
}
