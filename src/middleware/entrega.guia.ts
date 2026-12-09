import type { RequestHandler } from 'express';
import multer from 'multer';
import { MAX_BYTES_EVIDENCIA } from '../utils/separacion.apoyo.validacion';

const TIPOS = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const parsear = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES_EVIDENCIA, files: 1, fields: 1, parts: 2 },
  fileFilter: (_req, archivo, callback) => TIPOS.includes(archivo.mimetype)
    ? callback(null, true) : callback(new Error('mime'))
}).single('guia');

export const recibirGuiaEntrega: RequestHandler = (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  parsear(req, res, error => {
    if (error) {
      const status = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const message = status === 413 ? 'La guía supera el máximo de 5 MiB'
        : error instanceof Error && error.message === 'mime'
          ? 'La guía debe ser PDF, JPEG, PNG o WebP' : 'Envía un archivo guía y el campo datos en multipart/form-data';
      res.status(status).json({ ok: false, message });
      return;
    }
    try {
      if (typeof req.body.datos !== 'string') throw new Error('datos');
      req.body = JSON.parse(req.body.datos) as unknown;
      if (!req.file) throw new Error('guia');
      next();
    } catch {
      res.status(400).json({ ok: false, message: 'El campo datos debe contener el JSON válido de entrega y adjuntarse guia' });
    }
  });
};
