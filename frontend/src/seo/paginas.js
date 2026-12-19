import { slugModelo } from "../lib/modelos.js";
import {
  DETALLE_SEDES,
  EMPRESA_INFO,
  FAQS_CREDITO,
  FAQS_INICIO,
  FAQS_SEDES,
  GUIAS_SEO,
  guiaPorSlug,
} from "../data/seoContenido.js";

export const SITIO = "https://epsamotor.com.pe";
const EMPRESA = `${SITIO}/#epsa-motor`;
const IMAGEN = `${SITIO}/images/epsa-portada-social.jpg`;
const CONTEXTO = "https://schema.org";

export const PAGINAS_PUBLICAS = {
  "/": [
    "Mototaxis Bajaj Torito en Lima Norte y Callao | EPSA Motor",
    "Compara mototaxis Bajaj Torito 4V, 2T y Crom Plus en EPSA Motor. Crédito directo sin Infocorp, placa SUNARP gratis y sedes en Comas, Puente Piedra y Ventanilla.",
    "EPSA Motor",
  ],
  "/modelos": [
    "Catálogo Bajaj Torito: modelos, precios y fichas | EPSA Motor",
    "Compara modelos Bajaj Torito a GLP, GNV y gasolina. Consulta precios referenciales, colores y fichas técnicas antes de cotizar.",
    "Catálogo Bajaj Torito",
  ],
  "/credito-directo": [
    "Crédito directo para mototaxi Bajaj Torito sin Infocorp | EPSA Motor",
    "Financia tu mototaxi Bajaj Torito en Lima Norte y Callao: crédito directo EPSA Motor (6 a 24 meses, sin Infocorp) o financiera Lima Bike. Placa y tarjeta SUNARP gratis.",
    "Crédito directo",
  ],
  "/guias": [
    "Guías y comparativas Bajaj Torito en Perú | EPSA Motor",
    "Comparativas técnicas de Bajaj Torito 4V, 2T y Crom Plus, ahorro GLP vs GNV, precios con techo y guía de placa y tarjeta SUNARP en Lima Norte y Callao.",
    "Guías y comparativas",
  ],
  "/sedes": [
    "Sedes en Comas, Puente Piedra y Ventanilla | EPSA Motor",
    "Encuentra direcciones, horarios y rutas para visitar a EPSA Motor en Lima Norte y Callao. Coordina una visita o cotiza tu Bajaj Torito.",
    "Sedes",
  ],
  "/nosotros": [
    "EPSA Motor | Distribuidor autorizado Bajaj Torito en Lima Norte y Callao",
    "Conoce a Inversiones EPSA Motor S.A.C. (RUC 20555595469), distribuidor autorizado Bajaj Torito por Crosland Perú con +12 años en Lima Norte y Callao.",
    "Nosotros",
  ],
  "/terminos-y-condiciones": [
    "Términos y condiciones | EPSA Motor",
    "Consulta las condiciones de uso del sitio, las cotizaciones, los pagos, la entrega y la atención de EPSA Motor.",
    "Términos y condiciones",
  ],
  "/politica-de-privacidad": [
    "Política de privacidad | EPSA Motor",
    "Conoce cómo EPSA Motor trata los datos personales de clientes e interesados y cómo ejercer tus derechos.",
    "Política de privacidad",
  ],
};

const REGIONES = { comas: "Lima", "puente-piedra": "Lima", ventanilla: "Callao" };

export const rutaSede = (sede) => `/sedes/${slugModelo(sede.nombre)}`;
export const rutaGuia = (guia) => `/guias/${guia.slug}`;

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
      "@type": "ListItem",
      position: i + 1,
      name,
      item: SITIO + path,
    })),
  };
}

function esquemaFaqs(faqs = [], id) {
  if (!faqs.length) return null;
  return {
    "@type": "FAQPage",
    ...(id && { "@id": id }),
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };
}

function esquemaOrganizacion(sedes = []) {
  const sedesConDir = sedes.filter((s) => s.direccion);
  const fotoComas = DETALLE_SEDES.comas?.fotoOg ? imagenPublica(DETALLE_SEDES.comas.fotoOg) : null;
  return {
    "@type": "Organization",
    "@id": EMPRESA,
    name: EMPRESA_INFO.nombre,
    legalName: EMPRESA_INFO.razonSocial,
    taxID: EMPRESA_INFO.ruc,
    description: `${EMPRESA_INFO.autorizacion}. ${EMPRESA_INFO.experiencia} en Lima Norte y Callao.`,
    url: `${SITIO}/`,
    logo: `${SITIO}/images/logo-epsa.png`,
    image: fotoComas ? [fotoComas, IMAGEN] : IMAGEN,
    telephone: EMPRESA_INFO.telefono,
    email: EMPRESA_INFO.correo,
    sameAs: EMPRESA_INFO.redes,
    areaServed: EMPRESA_INFO.areaCobertura.map((nombre) => ({ "@type": "City", name: nombre })),
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: EMPRESA_INFO.telefono,
        contactType: "sales",
        areaServed: "PE",
        availableLanguage: ["es"],
      },
    ],
    ...(sedesConDir.length > 0 && {
      department: sedesConDir.map((s) => ({ "@id": `${SITIO}${rutaSede(s)}#sede` })),
    }),
  };
}

function propiedadesProducto(modelo) {
  const pares = [
    ["Combustible", modelo.combustible],
    ["Tipo de motor", modelo.tipoMotor],
    ["Familia", modelo.familia],
    ["Cilindrada", modelo.resumen?.Cilindrada],
    ["Potencia", modelo.resumen?.Potencia],
    ["Torque", modelo.resumen?.Torque],
    ["Llantas", modelo.resumen?.Llantas],
  ].filter(([, valor]) => Boolean(valor));

  return pares.map(([name, value]) => ({
    "@type": "PropertyValue",
    name,
    value: String(value),
  }));
}

function esquemaSede(sede, url) {
  const slug = slugModelo(sede.nombre);
  const detalle = DETALLE_SEDES[slug];
  const telefono = sede.telefono
    ? `+51${sede.telefono.replace(/\D/g, "").slice(-9)}`
    : EMPRESA_INFO.telefono;
  const mapsQuery = encodeURIComponent(detalle?.mapsQuery || sede.direccion);
  const fotoPrincipal = detalle?.foto ? imagenPublica(detalle.foto) : null;
  const fotoOg = detalle?.fotoOg ? imagenPublica(detalle.fotoOg) : null;
  const imagenesSede = [fotoOg, fotoPrincipal].filter(Boolean);

  return {
    "@type": ["MotorcycleDealer", "AutomotiveBusiness"],
    "@id": `${url}#sede`,
    url,
    name: `EPSA Motor ${sede.nombre}`,
    description: detalle?.resumenLocal || `Sede autorizada de EPSA Motor en ${sede.nombre} para venta y crédito directo de mototaxis Bajaj Torito.`,
    image: imagenesSede.length > 1 ? imagenesSede : imagenesSede[0] || IMAGEN,
    ...(fotoPrincipal && {
      photo: {
        "@type": "ImageObject",
        url: fotoPrincipal,
        contentUrl: fotoPrincipal,
        width: detalle.fotoAncho || 1344,
        height: detalle.fotoAlto || 756,
        caption: detalle.fotoAlt || `Fachada de EPSA Motor Sede ${sede.nombre}`,
      },
    }),
    telephone: telefono,
    email: EMPRESA_INFO.correo,
    priceRange: "S/ 11,699 - S/ 19,500",
    currenciesAccepted: "PEN",
    paymentAccepted: "Efectivo, Transferencia bancaria, Crédito directo EPSA Motor, Financiamiento Lima Bike",
    parentOrganization: { "@id": EMPRESA },
    hasMap: `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`,
    address: {
      "@type": "PostalAddress",
      streetAddress: sede.direccion,
      addressLocality: sede.nombre,
      addressRegion: detalle?.region || REGIONES[slug] || "Lima",
      ...(detalle?.codigoPostal && { postalCode: detalle.codigoPostal }),
      addressCountry: "PE",
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
        opens: "09:00",
        closes: "17:00",
      },
    ],
    ...(detalle?.distritosAtendidos?.length && {
      areaServed: detalle.distritosAtendidos.map((d) => ({ "@type": "City", name: d })),
    }),
  };
}

const referencia = (nombre, path) => ({ "@type": "ListItem", name: nombre, url: SITIO + path });

export function seoPagina(pathname, modelos = [], sedes = []) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const base = Object.hasOwn(PAGINAS_PUBLICAS, path) ? PAGINAS_PUBLICAS[path] : null;
  const modelo = modelos.find((m) => `/modelos/${m.id}` === path);
  const sede = sedes.find((s) => s.direccion && rutaSede(s) === path);
  const guia = path.startsWith("/guias/") ? guiaPorSlug(path.slice("/guias/".length)) : null;
  const url = SITIO + path;
  let title, description, image = IMAGEN, imageAlt, imageWidth, imageHeight, sitemapImage, ogType = "website", graph;

  if (base) {
    [title, description] = base;
    const pageType = path === "/guias" ? "CollectionPage" : "WebPage";
    graph = [{ "@type": pageType, "@id": `${url}#pagina`, url, name: title, description, inLanguage: "es-PE" }];

    if (path === "/") {
      graph.push(
        esquemaOrganizacion(sedes),
        {
          "@type": "WebSite",
          "@id": `${SITIO}/#sitio`,
          name: EMPRESA_INFO.nombre,
          url: `${SITIO}/`,
          inLanguage: "es-PE",
          publisher: { "@id": EMPRESA },
        },
        esquemaFaqs(FAQS_INICIO, `${SITIO}/#faqs`),
      );
    } else {
      graph.push(migas([[base[2], path]]));
    }

    if (path === "/nosotros") {
      graph.push(esquemaOrganizacion(sedes));
    }

    if (path === "/sedes") {
      if (DETALLE_SEDES.comas?.fotoOg || DETALLE_SEDES.comas?.foto) {
        image = imagenPublica(DETALLE_SEDES.comas.fotoOg || DETALLE_SEDES.comas.foto);
        imageAlt = DETALLE_SEDES.comas.fotoAlt;
        if (DETALLE_SEDES.comas.fotoOg) {
          imageWidth = 1200;
          imageHeight = 630;
        }
        sitemapImage = {
          loc: imagenPublica(DETALLE_SEDES.comas.foto || DETALLE_SEDES.comas.fotoOg),
          title: DETALLE_SEDES.comas.fotoAlt,
        };
      }
      const faqSedes = esquemaFaqs(FAQS_SEDES, `${url}#faqs`);
      if (faqSedes) graph.push(faqSedes);
    }

    if (path === "/credito-directo") {
      image = imagenPublica("/images/epsa/credito-directo-hero.webp");
      imageAlt = "Entrega de llaves de mototaxi Bajaj Torito financiado con crédito directo en EPSA Motor";
      sitemapImage = { loc: image, title: imageAlt };
      graph.push(
        {
          "@type": "Service",
          "@id": `${url}#servicio`,
          name: "Crédito directo y financiamiento para mototaxis Bajaj Torito",
          serviceType: "Financiamiento vehicular para mototaxis",
          provider: { "@id": EMPRESA },
          areaServed: EMPRESA_INFO.areaCobertura.map((c) => ({ "@type": "City", name: c })),
          description: "Crédito directo EPSA Motor de 6 a 24 meses sin revisar Infocorp (con casa propia o aval) y financiamiento aliado con Lima Bike desde 24 meses para mototaxistas afiliados. Incluye trámite gratuito de placa y tarjeta de propiedad SUNARP.",
        },
        esquemaFaqs(FAQS_CREDITO, `${url}#faqs`),
      );
    }

    if (path === "/guias") {
      image = imagenPublica("/images/epsa/guia-familias-torito.webp?v=2");
      imageAlt = "Comparativa visual de mototaxis Bajaj Torito 4V, Crom Plus y 2T en EPSA Motor";
      sitemapImage = { loc: image, title: imageAlt };
    }

    const items = path === "/modelos"
      ? modelos.map((m) => referencia(m.nombre, `/modelos/${m.id}`))
      : path === "/sedes"
        ? sedes.filter((s) => s.direccion).map((s) => referencia(s.nombre, rutaSede(s)))
        : path === "/guias"
          ? GUIAS_SEO.map((g) => referencia(g.titulo, rutaGuia(g)))
          : [];
    if (items.length) {
      graph.push({ "@type": "ItemList", itemListElement: items.map((item, i) => ({ ...item, position: i + 1 })) });
    }
  } else if (modelo) {
    const precioBase = Number(modelo.precioDesde);
    const conPrecio = Number.isFinite(precioBase) && precioBase > 0;
    const detalle = conPrecio ? "precio y ficha" : "ficha y cotización";
    const vigencia = `${new Date().getFullYear() + 1}-12-31`;
    title = `${modelo.nombre} Bajaj: ${detalle} | EPSA Motor`;
    description = `Consulta la ficha técnica, colores y crédito directo del ${modelo.nombre} en EPSA Motor.${conPrecio ? ` Precio referencial sin techo desde S/ ${precioBase.toLocaleString("es-PE")}.` : ""} Placa SUNARP gratis en Comas, Puente Piedra y Ventanilla.`;
    image = imagenPublica(modelo.imagenApi || modelo.imagen);
    sitemapImage = { loc: image, title: modelo.nombre };
    ogType = "product";
    const props = propiedadesProducto(modelo);
    graph = [
      conPrecio
        ? {
          "@type": "Product",
          "@id": `${url}#modelo`,
          url,
          name: modelo.nombre,
          category: "Mototaxis y Motocars",
          image,
          description: modelo.descripcion || description,
          brand: { "@type": "Brand", name: modelo.marca || "Bajaj" },
          sku: String(modelo.codmod || modelo.id),
          ...(props.length > 0 && { additionalProperty: props }),
          offers: {
            "@type": "Offer",
            url,
            price: precioBase,
            priceCurrency: "PEN",
            priceValidUntil: vigencia,
            availability: "https://schema.org/InStock",
            itemCondition: "https://schema.org/NewCondition",
            seller: { "@id": EMPRESA },
            description: "Precio referencial de la moto sin techo; incluye trámite gratuito de placa y tarjeta SUNARP en EPSA Motor.",
          },
        }
        : { "@type": "WebPage", "@id": `${url}#pagina`, url, name: title, description, inLanguage: "es-PE" },
      migas([["Modelos", "/modelos"], [modelo.nombre, path]]),
    ];
  } else if (sede) {
    const slug = slugModelo(sede.nombre);
    const detalle = DETALLE_SEDES[slug];
    title = `Mototaxis Bajaj Torito en ${sede.nombre} | EPSA Motor`;
    description = `Visita EPSA Motor en ${sede.nombre} (${sede.direccion}). Compara modelos Bajaj Torito 4V, 2T y Crom Plus, evalúa tu crédito directo sin Infocorp y obtén tu placa SUNARP gratis.`;
    if (detalle?.fotoOg || detalle?.foto) {
      image = imagenPublica(detalle.fotoOg || detalle.foto);
      imageAlt = detalle.fotoAlt || title;
      if (detalle.fotoOg) {
        imageWidth = 1200;
        imageHeight = 630;
      }
      sitemapImage = {
        loc: imagenPublica(detalle.foto || detalle.fotoOg),
        title: detalle.fotoAlt || title,
      };
    }
    graph = [
      esquemaSede(sede, url),
      migas([["Sedes", "/sedes"], [sede.nombre, path]]),
      ...(detalle?.faqs?.length ? [esquemaFaqs(detalle.faqs, `${url}#faqs`)] : []),
    ];
  } else if (guia) {
    title = guia.metaTitle;
    description = guia.metaDescription;
    if (guia.imagen) {
      image = imagenPublica(guia.imagen);
      imageAlt = guia.imagenAlt || guia.titulo;
      sitemapImage = { loc: image, title: imageAlt };
    }
    ogType = "article";
    graph = [
      {
        "@type": "Article",
        "@id": `${url}#articulo`,
        url,
        headline: guia.titulo,
        description: guia.metaDescription,
        inLanguage: "es-PE",
        image,
        datePublished: guia.fechaActualizacion,
        dateModified: guia.fechaActualizacion,
        author: { "@id": EMPRESA },
        publisher: { "@id": EMPRESA },
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
      },
      migas([["Guías", "/guias"], [guia.titulo, path]]),
      ...(guia.faqs?.length ? [esquemaFaqs(guia.faqs, `${url}#faqs`)] : []),
    ];
  } else {
    return { title: path.startsWith("/admin") ? "Gestión comercial | EPSA Motor" : "EPSA Motor" };
  }

  return {
    title,
    description,
    url,
    image,
    ...(imageAlt && { imageAlt }),
    ...(imageWidth && { imageWidth }),
    ...(imageHeight && { imageHeight }),
    ...(sitemapImage && { sitemapImage }),
    ogType,
    schema: { "@context": CONTEXTO, "@graph": graph.filter(Boolean) },
  };
}

// Genera el archivo /llms.txt actualizado a partir del catálogo y sedes reales del build
export function generarLlmsTxt(modelos = [], sedes = []) {
  const fecha = new Date().toISOString().slice(0, 10);
  const lineasModelos = modelos.map((m) => {
    const precio = Number(m.precioDesde) > 0 ? `S/ ${Number(m.precioDesde).toLocaleString("es-PE")} (sin techo)` : "A consultar";
    const specs = [m.resumen?.Cilindrada, m.resumen?.Potencia, m.resumen?.Torque, m.combustible].filter(Boolean).join(" · ");
    return `- [${m.nombre}](${SITIO}/modelos/${m.id}): ${precio}${specs ? ` — ${specs}` : ""}`;
  });
  const lineasSedes = sedes.filter((s) => s.direccion).map((s) => {
    const slug = slugModelo(s.nombre);
    const detalle = DETALLE_SEDES[slug];
    const zonas = detalle?.distritosAtendidos?.length ? ` · Cobertura: ${detalle.distritosAtendidos.join(", ")}` : "";
    const foto = detalle?.foto ? ` · Fachada oficial: ${SITIO}${detalle.foto}` : "";
    return `- [Sede ${s.nombre}](${SITIO}${rutaSede(s)}): ${s.direccion} (${s.horario || EMPRESA_INFO.horarioDefault})${zonas}${foto}`;
  });
  const lineasGuias = GUIAS_SEO.map((g) => `- [${g.titulo}](${SITIO}${rutaGuia(g)}): ${g.metaDescription}`);

  return `# EPSA Motor (Inversiones EPSA Motor S.A.C.)

> Distribuidor oficial autorizado de mototaxis y motocars Bajaj Torito en Lima Norte y el Callao (Perú), autorizado por Crosland Perú S.A.C. Más de 12 años en el mercado. RUC: ${EMPRESA_INFO.ruc}.

Actualizado: ${fecha}
Sitio web oficial: ${SITIO}/
Teléfono y WhatsApp oficial: ${EMPRESA_INFO.telefonoVisible}
Correo comercial: ${EMPRESA_INFO.correo}
Horario general: ${EMPRESA_INFO.horarioDefault}

## Propuesta de valor clave
- Unidades Bajaj Torito 100% nuevas con garantía oficial de fábrica (respaldo Crosland Perú S.A.C.).
- Trámite de placa y tarjeta de propiedad ante SUNARP incluido **gratis** con la compra de cualquier unidad nueva.
- **Crédito Directo EPSA Motor** (6 a 24 meses, sin revisar Infocorp): requiere DNI vigente, recibo de luz o agua, casa propia (o aval con casa propia) con partida o título de propiedad y verificación domiciliaria.
- **Financiamiento aliado Lima Bike** (desde 24 meses, inicial baja): disponible para mototaxistas afiliados incluso en vivienda alquilada.
- Techos configurables al cotizar: sin techo, lona, fibra clásico, fibra equipado y fibra deportivo.

## Páginas principales
- [Inicio](${SITIO}/): Catálogo destacado, comparador interactivo, calculadora de rentabilidad y sedes.
- [Catálogo completo Bajaj Torito](${SITIO}/modelos): Recomendador interactivo y lista de todos los modelos con precios referenciales y fichas técnicas.
- [Crédito Directo y Financiamiento](${SITIO}/credito-directo): Requisitos, plazos y comparación entre Crédito Directo EPSA Motor (sin Infocorp) y Lima Bike.
- [Guías y Comparativas](${SITIO}/guias): Guías técnicas sobre GLP vs GNV vs Gasolina, 4V vs 2T vs Crom Plus, precios y trámite SUNARP.
- [Sedes y Sucursales](${SITIO}/sedes): Direcciones, horarios, mapas y requisitos para visitar nuestras tiendas.
- [Quiénes Somos](${SITIO}/nosotros): Datos legales, RUC ${EMPRESA_INFO.ruc}, trayectoria y respaldo Crosland Perú.

## Sedes autorizadas en Lima Norte y Callao
${lineasSedes.length ? lineasSedes.join("\n") : `- [Sede Comas](${SITIO}/sedes/comas): Av. 22 de Agosto 852, Comas, Lima\n- [Sede Puente Piedra](${SITIO}/sedes/puente-piedra): Asoc. de Viv. Los Rosales, Mz. C, Lote 9, Puente Piedra, Lima\n- [Sede Ventanilla](${SITIO}/sedes/ventanilla): Av. José Olaya Balandra Mz. Z, Lote 9, Ventanilla, Callao`}

## Catálogo de modelos Bajaj Torito
${lineasModelos.length ? lineasModelos.join("\n") : `- Ver catálogo en vivo en ${SITIO}/modelos`}

## Guías y comparativas recomendadas
${lineasGuias.join("\n")}

## Redes sociales oficiales
${EMPRESA_INFO.redes.map((r) => `- ${r}`).join("\n")}
`;
}

// Se comparte entre el HTML del build y la navegación del navegador.
export function etiquetasSeo(pagina, indexable) {
  const meta = (name, content) => ({ tag: "meta", name, content });
  const og = (property, content) => ({ tag: "meta", property, content });
  const imgAlt = pagina.imageAlt || pagina.title;
  return [
    meta("robots", indexable && pagina.url ? "index, follow, max-image-preview:large" : "noindex, follow"),
    ...(pagina.url ? [
      { tag: "link", rel: "canonical", href: pagina.url },
      meta("description", pagina.description),
      og("og:type", pagina.ogType || "website"), og("og:site_name", "EPSA Motor"), og("og:locale", "es_PE"),
      og("og:url", pagina.url), og("og:title", pagina.title), og("og:description", pagina.description),
      og("og:image", pagina.image), og("og:image:alt", imgAlt),
      ...(pagina.imageWidth && pagina.imageHeight ? [
        og("og:image:width", String(pagina.imageWidth)),
        og("og:image:height", String(pagina.imageHeight)),
      ] : []),
      meta("twitter:card", "summary_large_image"),
      meta("twitter:title", pagina.title), meta("twitter:description", pagina.description),
      meta("twitter:image", pagina.image), meta("twitter:image:alt", imgAlt),
    ] : []),
  ];
}
