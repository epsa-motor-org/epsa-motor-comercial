import { slugModelo } from "../lib/modelos.js";

export const SITIO = "https://epsamotor.com.pe";
const EMPRESA = `${SITIO}/#epsa-motor`;
const IMAGEN = `${SITIO}/images/epsa-portada-social.jpg`;
const CONTEXTO = "https://schema.org";

export const PAGINAS_PUBLICAS = {
  "/terminos-y-condiciones": ["Términos y condiciones | EPSA Motor", "Consulta las condiciones de uso del sitio, las cotizaciones, los pagos, la entrega y la atención de EPSA Motor.", "Términos y condiciones"],
  "/politica-de-privacidad": ["Política de privacidad | EPSA Motor", "Conoce cómo EPSA Motor trata los datos personales de clientes e interesados y cómo ejercer tus derechos.", "Política de privacidad"],
  "/libro-de-reclamaciones": ["Libro de Reclamaciones | EPSA Motor", "Registra un reclamo o una queja en el Libro de Reclamaciones virtual de EPSA Motor y conserva tu hoja numerada.", "Libro de Reclamaciones"],
  "/": [
    "Mototaxis Bajaj Torito en Lima Norte y Callao | EPSA Motor",
    "Compara mototaxis Bajaj Torito 4V, 2T y Crom Plus en EPSA Motor. Cotiza y visita nuestras sedes en Comas, Puente Piedra o Ventanilla.",
    "EPSA Motor",
  ],
  "/modelos": [
    "Catálogo Bajaj Torito: modelos, precios y fichas | EPSA Motor",
    "Compara modelos Bajaj Torito a GLP, GNV y gasolina. Consulta precios referenciales, colores y fichas técnicas antes de cotizar.",
    "Catálogo Bajaj Torito",
  ],
  "/sedes": [
    "Sedes en Comas, Puente Piedra y Ventanilla | EPSA Motor",
    "Encuentra direcciones, horarios y rutas para visitar a EPSA Motor en Lima Norte y Callao. Coordina una visita o cotiza tu Bajaj Torito.",
    "Sedes",
  ],
  "/nosotros": [
    "EPSA Motor | Distribuidor autorizado Bajaj Torito",
    "Conoce a EPSA Motor, distribuidor autorizado Bajaj Torito, y la orientación que ofrecemos para elegir y cotizar tu mototaxi.",
    "Nosotros",
  ],
};

const REGIONES = { comas: "Lima", "puente-piedra": "Lima", ventanilla: "Callao" };

export const rutaSede = (sede) => `/sedes/${slugModelo(sede.nombre)}`;

function imagenPublica(imagen) {
  if (typeof imagen !== "string" || !imagen) return IMAGEN;
  try {
    const url = new URL(imagen, SITIO);
    return url.protocol === "https:" ? url.href : IMAGEN;
  } catch {
    return IMAGEN;
  }
}

function migas(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [["Inicio", "/"], ...items].map(([name, path], i) => ({
      "@type": "ListItem", position: i + 1, name, item: SITIO + path,
    })),
  };
}

const referencia = (nombre, path) => ({ "@type": "ListItem", name: nombre, url: SITIO + path });

export function seoPagina(pathname, modelos = [], sedes = []) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const base = Object.hasOwn(PAGINAS_PUBLICAS, path) ? PAGINAS_PUBLICAS[path] : null;
  const modelo = modelos.find((m) => `/modelos/${m.id}` === path);
  const sede = sedes.find((s) => s.direccion && rutaSede(s) === path);
  const url = SITIO + path;
  let title, description, image = IMAGEN, graph;

  if (base) {
    [title, description] = base;
    graph = [{ "@type": "WebPage", "@id": `${url}#pagina`, url, name: title, description, inLanguage: "es-PE" }];
    if (path === "/") graph.push(
      {
        "@type": "Organization", "@id": EMPRESA, name: "EPSA Motor", legalName: "Inversiones EPSA Motor S.A.C.",
        url, logo: `${SITIO}/images/logo-epsa.png`,
        sameAs: ["https://www.facebook.com/epsamotorperu/", "https://www.instagram.com/toritobajajepsamotor/"],
      },
      { "@type": "WebSite", "@id": `${SITIO}/#sitio`, name: "EPSA Motor", url, inLanguage: "es-PE", publisher: { "@id": EMPRESA } },
    );
    else graph.push(migas([[base[2], path]]));
    const items = path === "/modelos" ? modelos.map((m) => referencia(m.nombre, `/modelos/${m.id}`))
      : path === "/sedes" ? sedes.filter((s) => s.direccion).map((s) => referencia(s.nombre, rutaSede(s))) : [];
    if (items.length) graph.push({ "@type": "ItemList", itemListElement: items.map((item, i) => ({ ...item, position: i + 1 })) });
  } else if (modelo) {
    const precioBase = Number(modelo.precioDesde);
    const conPrecio = Number.isFinite(precioBase) && precioBase > 0;
    const detalle = conPrecio ? "precio y ficha" : "ficha y cotización";
    title = `${modelo.nombre} Bajaj: ${detalle} | EPSA Motor`;
    description = `Consulta la ficha técnica y los colores del ${modelo.nombre}.${conPrecio ? " Revisa el precio referencial sin techo." : ""} Cotiza este mototaxi Bajaj con EPSA Motor en Lima Norte y Callao.`;
    image = imagenPublica(modelo.imagenApi || modelo.imagen);
    graph = [
      conPrecio
        ? {
          "@type": "Product", "@id": `${url}#modelo`, url, name: modelo.nombre, image,
          description: modelo.descripcion || description,
          brand: { "@type": "Brand", name: modelo.marca },
          sku: modelo.codmod,
          offers: {
            "@type": "Offer", url, price: precioBase, priceCurrency: "PEN",
            description: "Precio referencial de la moto sin techo; puede variar por zona.",
          },
        }
        : { "@type": "WebPage", "@id": `${url}#pagina`, url, name: title, description, inLanguage: "es-PE" },
      migas([["Modelos", "/modelos"], [modelo.nombre, path]]),
    ];
  } else if (sede) {
    title = `Mototaxis Bajaj Torito en ${sede.nombre} | EPSA Motor`;
    description = `Visita EPSA Motor en ${sede.nombre}. Revisa la dirección y el horario, consulta modelos Bajaj Torito y coordina tu cotización.`;
    graph = [
      {
        "@type": "AutomotiveBusiness", "@id": `${url}#sede`, url, name: `EPSA Motor ${sede.nombre}`,
        parentOrganization: { "@id": EMPRESA },
        address: {
          "@type": "PostalAddress", streetAddress: sede.direccion, addressLocality: sede.nombre,
          addressRegion: REGIONES[slugModelo(sede.nombre)], addressCountry: "PE",
        },
        ...(sede.telefono && { telephone: `+51${sede.telefono.replace(/\D/g, "").slice(-9)}` }),
      },
      migas([["Sedes", "/sedes"], [sede.nombre, path]]),
    ];
  } else {
    return { title: path.startsWith("/admin") ? "Gestión comercial | EPSA Motor" : "EPSA Motor" };
  }
  return { title, description, url, image, schema: { "@context": CONTEXTO, "@graph": graph } };
}

// Se comparte entre el HTML del build y la navegación del navegador.
export function etiquetasSeo(pagina, indexable) {
  const meta = (name, content) => ({ tag: "meta", name, content });
  const og = (property, content) => ({ tag: "meta", property, content });
  return [
    meta("robots", indexable && pagina.url ? "index, follow, max-image-preview:large" : "noindex, follow"),
    ...(pagina.url ? [
      { tag: "link", rel: "canonical", href: pagina.url },
      meta("description", pagina.description),
      og("og:type", "website"), og("og:site_name", "EPSA Motor"), og("og:locale", "es_PE"),
      og("og:url", pagina.url), og("og:title", pagina.title), og("og:description", pagina.description),
      og("og:image", pagina.image), og("og:image:alt", pagina.title),
      meta("twitter:card", "summary_large_image"),
      meta("twitter:title", pagina.title), meta("twitter:description", pagina.description),
      meta("twitter:image", pagina.image), meta("twitter:image:alt", pagina.title),
    ] : []),
  ];
}
