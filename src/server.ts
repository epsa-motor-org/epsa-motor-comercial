import 'dotenv/config';
import { crearApp } from './app';
import { procesarCopia } from './services/libro.service';
setInterval(() => {
  void procesarCopia().catch(() => console.warn('Libro de Reclamaciones: copia pendiente. Revisar el servicio de correo.'));
}, 30000).unref();
const port = process.env.PORT || 3000;
crearApp().listen(port, () => console.log(`API EPSA Motor en puerto ${port}`));

