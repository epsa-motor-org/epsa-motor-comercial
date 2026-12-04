/** Extrae el SQLSTATE funcional envuelto por una respuesta HTTP de PostgREST. */
export function codigoErrorPostgrest(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const candidato = error as { code?: unknown; message?: unknown };
  if (typeof candidato.code !== 'string') return '';
  if (candidato.code !== 'PGRST' || typeof candidato.message !== 'string') return candidato.code;
  try {
    const detalle: unknown = JSON.parse(candidato.message);
    if (detalle && typeof detalle === 'object' && 'code' in detalle) {
      const codigo = (detalle as { code?: unknown }).code;
      if (typeof codigo === 'string' && /^[A-Z0-9]{5}$/.test(codigo)) return codigo;
    }
  } catch {
    // Un error PGRST no estructurado conserva su código genérico.
  }
  return candidato.code;
}
