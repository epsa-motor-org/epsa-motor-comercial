import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import App from "../App";
import { ThemeProvider } from "../ThemeContext";
import { AuthProvider } from "../context/AuthContext";
import { AppProvider, modelosDesdeCatalogo, unirSedes } from "../store/appStore";
import { GUIAS_SEO } from "../data/seoContenido";
import { etiquetasSeo, generarLlmsTxt, PAGINAS_PUBLICAS, rutaGuia, rutaSede, seoPagina, SITIO } from "./paginas";

export { etiquetasSeo, SITIO };

export function prepararRutas(catalogo) {
  const modelos = modelosDesdeCatalogo(catalogo?.modelos || []);
  const sedes = unirSedes(catalogo?.sedes || [], []);
  const paths = [
    ...Object.keys(PAGINAS_PUBLICAS),
    ...modelos.map((m) => `/modelos/${m.id}`),
    ...sedes.filter((s) => s.direccion).map(rutaSede),
    ...GUIAS_SEO.map(rutaGuia),
  ];
  if (new Set(paths).size !== paths.length || paths.some((path) => !/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)?)?$/.test(path))) {
    throw new Error("El catálogo produjo rutas vacías, duplicadas o no válidas.");
  }
  return paths.map((path) => ({ path, pagina: seoPagina(path, modelos, sedes) }));
}

export function generarArchivoLlms(catalogo) {
  const modelos = modelosDesdeCatalogo(catalogo?.modelos || []);
  const sedes = unirSedes(catalogo?.sedes || [], []);
  return generarLlmsTxt(modelos, sedes);
}

export function renderizar(path, catalogoInicial) {
  return renderToString(
    <StaticRouter location={path}>
      <ThemeProvider>
        <AuthProvider>
          <AppProvider catalogoInicial={catalogoInicial}>
            <App />
          </AppProvider>
        </AuthProvider>
      </ThemeProvider>
    </StaticRouter>,
  );
}
