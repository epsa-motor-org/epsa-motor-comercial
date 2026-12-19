// Detalle de guía SEO/GEO con portada visual, imágenes por sección, galería de techos, modelos y FAQs
import { Link, useParams } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "../components/CotizarModal";
import ModeloImg from "../components/ModeloImg";
import IlustracionTecho from "../components/IlustracionTecho";
import WhatsAppButton from "../components/WhatsAppButton.HU-013";
import { IconFlecha } from "../components/Icons";
import { GUIAS_SEO, guiaPorSlug } from "../data/seoContenido";
import { formatoSoles, SIN_TECHO } from "../data/mockData";
import { useTechos } from "../servicios/techos";
import { rutaGuia } from "../seo/paginas";
import { NotFound } from "./Errores";

export default function GuiaDetalle() {
  const { slug } = useParams();
  const { publicos } = useApp();
  const cotizar = useCotizar();
  const TECHOS = useTechos();
  const guia = guiaPorSlug(slug);

  if (!guia) return <NotFound />;

  const modelos = (guia.modelosRelacionados || [])
    .map((id) => publicos.find((m) => m.id === id))
    .filter(Boolean);
  const otrasGuias = GUIAS_SEO.filter((g) => g.slug !== guia.slug);

  return (
    <article className="fade-in">
      <header className="border-b border-slate-200 bg-marino text-white dark:border-white/10">
        <div className="wrap max-w-4xl py-12 lg:py-16">
          <nav aria-label="Ruta de navegación" className="text-[13.5px] text-white/60">
            <Link to="/" className="hover:text-white hover:underline">Inicio</Link>
            <span aria-hidden="true"> / </span>
            <Link to="/guias" className="hover:text-white hover:underline">Guías</Link>
            <span aria-hidden="true"> / </span>
            <span className="text-white/90" aria-current="page">{guia.categoria}</span>
          </nav>

          <p className="mt-5 text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento">
            {guia.categoria} · Lectura {guia.tiempoLectura}
          </p>
          <h1 className="mt-2 font-display text-[2.4rem] font-bold uppercase leading-[0.98] tracking-tight sm:text-[3.4rem]">
            {guia.titulo}
          </h1>
          <p className="mt-4 text-[13px] text-white/65">
            Por EPSA Motor (Distribuidor autorizado Bajaj Torito) · Actualizado el {guia.fechaActualizacion}
          </p>
        </div>
      </header>

      <div className="wrap max-w-4xl py-10 lg:py-14">
        {/* Portada visual de la guía */}
        {guia.imagen && (
          <figure className="mb-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card dark:border-white/15 dark:bg-[#101c33]">
            <img
              src={guia.imagen}
              alt={guia.imagenAlt || guia.titulo}
              width={1280}
              height={720}
              fetchPriority="high"
              decoding="async"
              className="aspect-[16/9] w-full object-cover"
            />
            {guia.imagenAlt && (
              <figcaption className="border-t border-slate-200/80 px-5 py-3 text-[13px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                {guia.imagenAlt}
              </figcaption>
            )}
          </figure>
        )}

        {/* Bloque de respuesta directa (optimizado para Google AI Overviews, ChatGPT y Perplexity) */}
        <section className="rounded-3xl border-l-4 border-acento bg-escenario/70 p-6 dark:bg-[#101c33] sm:p-7" aria-labelledby="respuesta-rapida">
          <h2 id="respuesta-rapida" className="text-[13px] font-bold uppercase tracking-[0.12em] text-acento dark:text-red-300">
            Resumen rápido
          </h2>
          <p className="mt-2 text-[16px] leading-relaxed text-marino dark:text-white/90">{guia.respuestaRapida}</p>
        </section>

        {/* Tabla comparativa HTML */}
        {guia.tabla && (
          <section className="mt-10" aria-labelledby="tabla-guia">
            <h2 id="tabla-guia" className="titulo-sm">{guia.tabla.titulo}</h2>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/15">
              <table className="w-full min-w-[580px] border-collapse text-left text-[14px]">
                <thead className="bg-marino text-white">
                  <tr>
                    {guia.tabla.columnas.map((col) => (
                      <th key={col} className="px-4 py-3 font-semibold">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-white/10 dark:bg-[#101c33]">
                  {guia.tabla.filas.map((fila) => (
                    <tr key={fila[0]}>
                      <th scope="row" className="px-4 py-3 font-semibold text-marino dark:text-white">{fila[0]}</th>
                      {fila.slice(1).map((celda, idx) => (
                        <td key={`${fila[0]}-${idx}`} className="px-4 py-3 text-slate-600 dark:text-slate-300">{celda}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Galería visual de tipos de techo cuando la guía trata precios y techos */}
        {guia.mostrarGaleriaTechos && TECHOS.length > 0 && (
          <section className="mt-10" aria-labelledby="galeria-techos-guia">
            <h2 id="galeria-techos-guia" className="titulo-sm">Opciones de techo disponibles al cotizar</h2>
            <p className="mt-2 text-[14.5px] text-slate-600 dark:text-slate-300">
              Imágenes referenciales de cada configuración de techo y su adicional aproximado sobre el precio base del Torito.
            </p>
            <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {TECHOS.map((o) => (
                <li key={o.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-white/10 dark:bg-[#101c33]">
                  <div className="aspect-[4/3] overflow-hidden rounded-xl bg-white p-1.5">
                    <IlustracionTecho tipo={o.id} nombre={o.nombre} color="Rojo" className="h-full w-full" />
                  </div>
                  <p className="mt-2.5 text-[13px] font-bold leading-tight text-marino dark:text-white">
                    {o.id === SIN_TECHO.id ? "Sin techo" : o.nombre}
                  </p>
                  <p className="cifra mt-1 text-[12.5px] font-semibold text-acento dark:text-red-300">
                    {o.precio ? `+ ${formatoSoles(o.precio)}` : "S/ 0"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Secciones editoriales acompañadas de imagen real del tema o modelo nombrado */}
        <div className="mt-10 space-y-8">
          {guia.secciones.map((sec, idx) => {
            const modeloSeccion = sec.modeloId ? publicos.find((m) => m.id === sec.modeloId) : null;
            const invertir = idx % 2 === 1;
            return (
              <section key={sec.titulo} className="grid items-center gap-6 rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#101c33] sm:p-7 md:grid-cols-2">
                <div className={invertir ? "md:order-2" : ""}>
                  <h2 className="titulo-sm">{sec.titulo}</h2>
                  <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {sec.parrafos.map((p) => <p key={p}>{p}</p>)}
                  </div>
                  {modeloSeccion && (
                    <Link
                      to={`/modelos/${modeloSeccion.id}`}
                      className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-acento hover:underline dark:text-red-300"
                    >
                      Ver {modeloSeccion.nombre} ({Number(modeloSeccion.precioDesde) > 0 ? formatoSoles(modeloSeccion.precioDesde) : "Ficha"}) <IconFlecha className="h-4 w-4" />
                    </Link>
                  )}
                </div>

                {(sec.imagen || modeloSeccion) && (
                  <div className={invertir ? "md:order-1" : ""}>
                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-escenario dark:border-white/10 dark:bg-escenario-oscuro">
                      {sec.imagen ? (
                        <img
                          src={sec.imagen}
                          alt={sec.imagenAlt || sec.titulo}
                          loading="lazy"
                          decoding="async"
                          className="aspect-[16/10] w-full object-cover"
                        />
                      ) : (
                        <ModeloImg
                          modelo={modeloSeccion}
                          alt={`Mototaxi ${modeloSeccion.nombre} — ${sec.titulo}`}
                          className="aspect-[16/10] w-full object-contain p-4"
                        />
                      )}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* Modelos mencionados en esta guía con foto real */}
        {modelos.length > 0 && (
          <section className="mt-12 border-t border-slate-200 pt-10 dark:border-white/10" aria-labelledby="modelos-guia">
            <h2 id="modelos-guia" className="titulo-sm">Modelos mencionados en esta guía</h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {modelos.map((m) => (
                <li key={m.id} className="group flex items-center gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-marino/40 dark:border-white/10 dark:bg-[#101c33]">
                  <Link to={`/modelos/${m.id}`} className="grid h-24 w-28 shrink-0 place-items-center overflow-hidden rounded-xl bg-escenario p-2 dark:bg-escenario-oscuro">
                    <ModeloImg
                      modelo={m}
                      alt={`Mototaxi ${m.nombre} disponible en EPSA Motor`}
                      className="h-full w-full object-contain transition duration-300 group-hover:scale-105"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">{m.combustible} · {m.resumen?.Cilindrada || m.familia}</p>
                    <h3 className="mt-0.5 truncate text-[17px] font-bold text-marino dark:text-white">{m.nombre}</h3>
                    <p className="cifra mt-1 font-display text-[1.5rem] font-bold leading-none text-marino dark:text-white">
                      {Number(m.precioDesde) > 0 ? formatoSoles(m.precioDesde) : "A consultar"}
                    </p>
                    <Link to={`/modelos/${m.id}`} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-acento hover:underline dark:text-red-300">
                      Ver ficha y calcular cuota <IconFlecha className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* FAQs sincronizadas con JSON-LD FAQPage */}
        {guia.faqs?.length > 0 && (
          <section className="mt-12 border-t border-slate-200 pt-10 dark:border-white/10" aria-labelledby="faq-guia">
            <h2 id="faq-guia" className="titulo-sm">Preguntas frecuentes</h2>
            <div className="mt-4 space-y-3">
              {guia.faqs.map((f) => (
                <details key={f.question} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#101c33]">
                  <summary className="cursor-pointer font-semibold text-marino dark:text-white">{f.question}</summary>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">{f.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {/* CTA de conversión */}
        <section className="mt-12 rounded-3xl bg-marino p-7 text-white sm:p-8">
          <h2 className="font-display text-[1.9rem] font-bold uppercase leading-tight">Cotiza tu Bajaj Torito con placa SUNARP gratis</h2>
          <p className="mt-2 max-w-2xl text-[15px] text-white/75">
            Atendemos en Comas, Puente Piedra y Ventanilla con Crédito Directo EPSA Motor (6 a 24 meses, sin revisar Infocorp) y financiamiento Lima Bike.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => cotizar()} className="btn btn-acento">Cotizar mi Torito</button>
            <Link to="/credito-directo" className="btn btn-claro">Ver requisitos de crédito</Link>
            <WhatsAppButton mensaje={`Hola, leí la guía "${guia.titulo}" y quiero cotizar un Bajaj Torito.`} />
          </div>
        </section>

        {/* Otras guías con miniatura */}
        {otrasGuias.length > 0 && (
          <section className="mt-10 border-t border-slate-200 pt-8 dark:border-white/10">
            <h2 className="text-[15px] font-bold uppercase tracking-wide text-slate-500">Otras guías de EPSA Motor</h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-3">
              {otrasGuias.map((g) => (
                <li key={g.slug}>
                  <Link to={rutaGuia(g)} className="group block overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-marino/40 dark:border-white/10 dark:bg-[#101c33]">
                    {g.imagen && (
                      <img src={g.imagen} alt={g.imagenAlt || g.titulo} loading="lazy" decoding="async" className="aspect-[16/10] w-full object-cover transition duration-300 group-hover:scale-105" />
                    )}
                    <div className="p-3.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-acento dark:text-red-300">{g.categoria}</span>
                      <span className="mt-1 block text-[13.5px] font-semibold leading-snug text-marino group-hover:underline dark:text-white/90">{g.titulo}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
