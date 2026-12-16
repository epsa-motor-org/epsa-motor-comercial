import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

const indexable = process.env.EPSA_SEO_INDEXABLE === "1";
const apiUrl = process.env.EPSA_SEO_API_URL;
if (indexable && (!apiUrl || new URL(apiUrl).origin !== "https://epsamotor.com.pe" || process.env.EPSA_DEMO === "1")) {
  throw new Error("Un build indexable requiere la API pública de producción y modo real.");
}

async function consultar(path) {
  const url = new URL(path, apiUrl);
  if (url.protocol !== "https:") throw new Error("La API pública para SEO debe usar HTTPS.");
  let ultimoError;
  for (let intento = 1; intento <= 3; intento += 1) {
    try {
      const respuesta = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!respuesta.ok) throw new Error(`${path}: HTTP ${respuesta.status}`);
      const { ok, data } = await respuesta.json();
      if (ok !== true || !Array.isArray(data)) throw new Error(`${path}: respuesta de catálogo no válida`);
      return data;
    } catch (err) {
      ultimoError = err;
      if (intento < 3) await new Promise((r) => setTimeout(r, 2000 * intento));
    }
  }
  throw ultimoError;
}

async function cargarCatalogo() {
  if (!apiUrl) return undefined;
  const [modelos, sedes] = await Promise.all([consultar("/api/modelos"), consultar("/api/sedes")]);
  if (!modelos.length || !sedes.some((s) => s.dirsed)) throw new Error("El catálogo público no contiene modelos o direcciones.");
  return {
    modelos: modelos.map(({ codmod, nommod, marmod, desmod, carmod, premod, codtmo, estmod, colores, imagenes }) => ({
      codmod, nommod, marmod, desmod, carmod, premod, codtmo, estmod, colores,
      imagenes: (imagenes || []).filter((i) => i?.estimo !== false && i?.urlimo).map(({ codimo, urlimo, ordimo, estimo }) => ({ codimo, urlimo, ordimo, estimo })),
    })),
    sedes: sedes.map(({ codsed, nomsed, dirsed, telsed, horsed }) => ({ codsed, nomsed, dirsed, telsed, horsed })),
  };
}

const escapar = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const jsonSeguro = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const titulo = (t) => `<title>${escapar(t)}</title>`;
const renderEtiqueta = ({ tag, ...attrs }) => `<${tag} data-epsa-seo ${Object.entries(attrs).map(([k, v]) => `${k}="${escapar(v)}"`).join(" ")}>`;
const postersInicio = [
  ["/videos/hero-mobile-poster.webp", "(max-width: 767px)"],
  ["/videos/background-animation-poster.webp", "(min-width: 768px) and (max-width: 1279px)"],
  ["/videos/background-animation-1080-poster.webp", "(min-width: 1280px)"],
].map(([href, media]) => `<link rel="preload" as="image" href="${href}" media="${media}" fetchpriority="high">`);

const dist = resolve("dist");
const plantilla = await readFile(join(dist, "index.html"), "utf8");
const catalogo = await cargarCatalogo();
const temporal = await mkdtemp(resolve("node_modules", ".epsa-seo-"));
try {
  await build({ logLevel: "warn", build: { ssr: "src/seo/prerender.jsx", outDir: temporal, copyPublicDir: false, emptyOutDir: false } });
  const { prepararRutas, generarArchivoLlms, renderizar, etiquetasSeo, SITIO } = await import(pathToFileURL(join(temporal, "prerender.js")).href);
  const rutas = prepararRutas(catalogo);
  const datos = catalogo ? `<script type="application/json" id="epsa-catalogo-inicial">${jsonSeguro(catalogo)}</script>` : "";
  const marca = /<!-- EPSA SEO INICIO -->[\s\S]*?<!-- EPSA SEO FIN -->/;
  const root = '<div id="root"></div>';
  if (!marca.test(plantilla) || !plantilla.includes(root)) throw new Error("Faltan los marcadores de prerender en index.html.");

  async function guardar(path, pagina, markup, inicial = "") {
    const destino = join(dist, path === "/" ? "index.html" : `${path.slice(1)}.html`);
    const cabecera = [
      titulo(pagina.title), ...etiquetasSeo(pagina, indexable).map(renderEtiqueta),
      pagina.schema && `<script data-epsa-seo type="application/ld+json">${jsonSeguro(pagina.schema)}</script>`,
      ...(path === "/" && catalogo ? postersInicio : []),
    ].filter(Boolean).join("\n");
    const html = plantilla.replace(marca, () => cabecera).replace(root, () => `<div id="root">${markup}</div>${inicial}`);
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, html, "utf8");
  }

  await guardar("/app", { title: "EPSA Motor" }, "");
  await guardar("/404", { title: "Página no encontrada | EPSA Motor" }, renderizar("/pagina-no-encontrada", catalogo));
  for (const { path, pagina } of rutas) {
    const markup = renderizar(path, catalogo);
    if ((markup.match(/<h1[\s>]/g) || []).length !== 1) throw new Error(`${path} debe renderizar un solo título principal.`);
    await guardar(path, pagina, markup, datos);
  }
  const robots = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin/",
    "Disallow: /dashboard/",
    "",
  ].join("\n");
  await writeFile(join(dist, "robots.txt"), robots + (indexable ? `Sitemap: ${SITIO}/sitemap.xml\n` : ""));
  if (indexable) {
    const hoy = new Date().toISOString().slice(0, 10);
    const urls = rutas
      .map(({ pagina }) => {
        const imgTag = pagina.sitemapImage?.loc
          ? `<image:image><image:loc>${escapar(pagina.sitemapImage.loc)}</image:loc><image:title>${escapar(pagina.sitemapImage.title || pagina.title)}</image:title></image:image>`
          : "";
        return `  <url><loc>${escapar(pagina.url)}</loc><lastmod>${hoy}</lastmod>${imgTag}</url>`;
      })
      .join("\n");
    await writeFile(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`);
    await writeFile(join(dist, "llms.txt"), generarArchivoLlms(catalogo), "utf8");
  }
  console.info(`SEO: ${rutas.length} páginas públicas generadas (${indexable ? "indexables + sitemap + llms.txt" : "noindex"}).`);
} finally {
  if (dirname(temporal) === resolve("node_modules")) await rm(temporal, { recursive: true, force: true });
}
