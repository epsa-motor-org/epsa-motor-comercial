/* global __EPSA_SEO_INDEXABLE__ */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { etiquetasSeo, seoPagina, SITIO } from "./paginas.js";

export default function Seo() {
  const { pathname } = useLocation();
  const { publicos, sedes } = useApp();
  const pagina = seoPagina(pathname, publicos, sedes);
  const datos = JSON.stringify(pagina);

  useEffect(() => {
    const meta = JSON.parse(datos);
    const indexable = __EPSA_SEO_INDEXABLE__ && window.location.origin === SITIO;
    document.title = meta.title;
    document.head.querySelectorAll("[data-epsa-seo]").forEach((tag) => tag.remove());
    for (const { tag, ...atributos } of etiquetasSeo(meta, indexable)) {
      const el = document.createElement(tag);
      el.dataset.epsaSeo = "";
      for (const [nombre, valor] of Object.entries(atributos)) el.setAttribute(nombre, valor);
      document.head.appendChild(el);
    }
    if (meta.schema) {
      const script = document.createElement("script");
      script.type = "application/ld+json";
      script.dataset.epsaSeo = "";
      script.textContent = JSON.stringify(meta.schema);
      document.head.appendChild(script);
    }
  }, [datos]);
  return null;
}
