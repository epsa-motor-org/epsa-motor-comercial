// Página hiperlocal de sede (Comas, Puente Piedra, Ventanilla) optimizada para SEO Local y GEO
import { Link, useParams } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "../components/CotizarModal";
import ModeloImg from "../components/ModeloImg";
import IlustracionTecho from "../components/IlustracionTecho";
import { enlaceGoogleMaps, formatoSoles, SIN_TECHO } from "../data/mockData";
import { WHATSAPP_NUMERO } from "../lib/config";
import { DETALLE_SEDES, EMPRESA_INFO } from "../data/seoContenido";
import { useTechos } from "../servicios/techos";
import { slugModelo } from "../lib/modelos";
import { rutaSede } from "../seo/paginas";
import WhatsAppButton from "../components/WhatsAppButton.HU-013";
import { IconCheck, IconFlecha, IconPin } from "../components/Icons";
import { NotFound } from "./Errores";

export default function SedeDetalle() {
  const { id } = useParams();
  const { sedes, publicos, catalogo } = useApp();
  const cotizar = useCotizar();
  const TECHOS = useTechos();
  const sede = sedes.find((item) => item.direccion && rutaSede(item) === `/sedes/${id}`);

  if (!sede && catalogo.estado === "cargando") return <p className="wrap py-16" role="status">Cargando sede…</p>;
  if (!sede) return <NotFound />;

  const slug = slugModelo(sede.nombre);
  const detalle = DETALLE_SEDES[slug];
  const telefono = sede.telefono?.replace(/\D/g, "").slice(-9) || WHATSAPP_NUMERO.slice(2);
  const mapsQuery = encodeURIComponent(detalle?.mapsQuery || sede.direccion);
  const mapEmbedUrl = `https://maps.google.com/maps?q=${mapsQuery}&z=16&output=embed`;
  const otrasSedes = sedes.filter((s) => s.direccion && rutaSede(s) !== `/sedes/${id}`);

  return (
    <div className="fade-in">
      <section className="border-b border-slate-200 bg-marino text-white dark:border-white/10">
        <div className="wrap max-w-5xl py-12 lg:py-16">
          <nav aria-label="Ruta de navegación" className="text-[13.5px] text-white/60">
            <Link to="/" className="hover:text-white hover:underline">Inicio</Link>
            <span aria-hidden="true"> / </span>
            <Link to="/sedes" className="hover:text-white hover:underline">Sedes</Link>
            <span aria-hidden="true"> / </span>
            <span className="text-white/90" aria-current="page">{sede.nombre}</span>
          </nav>

          <p className="mt-5 text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento">
            {detalle?.etiqueta || `Sede Oficial · ${sede.nombre}`}
          </p>
          <h1 className="mt-2 font-display text-[2.6rem] font-bold uppercase leading-[0.95] tracking-tight sm:text-[3.7rem]">
            Mototaxis Bajaj Torito en {sede.nombre}
          </h1>
          <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/80">
            {detalle?.resumenLocal || `Visita nuestra sede de ${sede.nombre} para comparar modelos Bajaj Torito, consultar disponibilidad y recibir orientación sobre cotización y crédito directo.`}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => cotizar()} className="btn btn-acento">
              Cotizar en sede {sede.nombre}
            </button>
            <WhatsAppButton mensaje={`Hola, me gustaría cotizar un Bajaj Torito y agendar visita en la sede de ${sede.nombre}.`} />
            <a className="btn btn-claro" href={enlaceGoogleMaps(sede.direccion)} target="_blank" rel="noopener noreferrer">
              Cómo llegar en Google Maps
            </a>
          </div>
        </div>
      </section>

      <div className="wrap max-w-5xl py-12 lg:py-16">
        {/* Foto oficial o referencial de la sede */}
        {detalle?.foto && (
          <figure className="mb-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card dark:border-white/15 dark:bg-[#101c33]">
            <img
              src={detalle.foto}
              alt={detalle.fotoAlt || `Fachada de EPSA Motor Sede ${sede.nombre} en ${sede.direccion}`}
              width={detalle.fotoAncho || 1344}
              height={detalle.fotoAlto || 756}
              fetchPriority="high"
              decoding="async"
              className="aspect-[16/9] w-full object-cover"
            />
            <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 px-5 py-3 text-[13px] text-slate-600 dark:border-white/10 dark:text-slate-300">
              <span>
                <strong className="text-marino dark:text-white">Sede {sede.nombre}</strong> — {sede.direccion}
              </span>
              <span className="text-[12px] font-semibold uppercase tracking-wider text-acento dark:text-red-300">
                Distribuidor oficial Bajaj Torito
              </span>
            </figcaption>
          </figure>
        )}

        {/* Dirección, horario, contacto y mapa */}
        <section className="grid gap-6 lg:grid-cols-[1.05fr_1fr]" aria-labelledby="datos-sede">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/15 dark:bg-[#101c33] sm:p-7">
            <h2 id="datos-sede" className="titulo-sm">Dirección, horario y contacto</h2>
            <address className="mt-4 space-y-3 text-[15px] not-italic text-slate-600 dark:text-slate-300">
              <p className="flex items-start gap-2.5">
                <IconPin className="mt-1 h-4 w-4 shrink-0 text-acento" />
                <span><strong className="text-marino dark:text-white">Dirección:</strong> {sede.direccion}</span>
              </p>
              <p><strong className="text-marino dark:text-white">Horario:</strong> {sede.horario || EMPRESA_INFO.horarioDefault}</p>
              {sede.horarioNota && <p className="text-[13.5px] text-slate-500">{sede.horarioNota}</p>}
              <p>
                <strong className="text-marino dark:text-white">Teléfono / WhatsApp:</strong>{" "}
                <a className="underline underline-offset-4 hover:text-acento" href={`tel:+51${telefono}`}>
                  +51 {telefono.replace(/(\d{3})(?=\d)/g, "$1 ")}
                </a>
              </p>
              <p><strong className="text-marino dark:text-white">Distribuidor oficial:</strong> {EMPRESA_INFO.razonSocial} (RUC {EMPRESA_INFO.ruc})</p>
            </address>

            {detalle?.comoLlegar && (
              <p className="mt-4 border-t border-slate-200 pt-4 text-[14px] leading-relaxed text-slate-600 dark:border-white/10 dark:text-slate-300">
                <strong className="text-marino dark:text-white">Referencia de acceso:</strong> {detalle.comoLlegar}
              </p>
            )}

            {detalle?.distritosAtendidos?.length > 0 && (
              <div className="mt-4">
                <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-500">Zonas que atendemos desde esta sede</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {detalle.distritosAtendidos.map((d) => (
                    <span key={d} className="rounded-full bg-escenario px-3 py-1 text-[12.5px] font-medium text-marino dark:bg-white/10 dark:text-white/90">
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="min-h-[300px] overflow-hidden rounded-3xl border border-slate-200 bg-escenario dark:border-white/15 dark:bg-escenario-oscuro">
            <iframe
              src={mapEmbedUrl}
              title={`Mapa de EPSA Motor Sede ${sede.nombre}: ${sede.direccion}`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              className="h-full min-h-[300px] w-full border-0"
            />
          </div>
        </section>

        {/* Servicios disponibles en esta sede */}
        {detalle?.servicios?.length > 0 && (
          <section className="mt-12" aria-labelledby="servicios-sede">
            <h2 id="servicios-sede" className="titulo-sm">Qué puedes gestionar en EPSA Motor {sede.nombre}</h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {detalle.servicios.map((srv) => (
                <li key={srv} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#101c33]">
                  <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" />
                  <span className="text-[14.5px] leading-relaxed text-slate-700 dark:text-slate-200">{srv}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <Link to="/credito-directo" className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-acento hover:underline dark:text-red-300">
                Ver requisitos completos del Crédito Directo sin Infocorp y Lima Bike <IconFlecha className="h-4 w-4" />
              </Link>
            </div>
          </section>
        )}

        {/* Opciones de techo visibles en sede */}
        {TECHOS.length > 0 && (
          <section className="mt-12" aria-labelledby="techos-sede">
            <h2 id="techos-sede" className="titulo-sm">Techos configurables en sede {sede.nombre}</h2>
            <p className="mt-2 text-[14.5px] text-slate-600 dark:text-slate-300">
              Elige el acabado de tu techo al cotizar; lo instalamos antes de la entrega de tu Torito nuevo.
            </p>
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {TECHOS.map((o) => (
                <li key={o.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-white/10 dark:bg-[#101c33]">
                  <div className="aspect-[4/3] overflow-hidden rounded-xl bg-white p-1.5">
                    <IlustracionTecho tipo={o.id} nombre={o.nombre} color="Rojo" className="h-full w-full" />
                  </div>
                  <p className="mt-2 text-[13px] font-bold leading-tight text-marino dark:text-white">
                    {o.id === SIN_TECHO.id ? "Sin techo" : o.nombre}
                  </p>
                  <p className="cifra mt-0.5 text-[12px] font-semibold text-slate-500">
                    {o.precio ? `+ ${formatoSoles(o.precio)}` : "S/ 0"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Catálogo de modelos con fotos reales */}
        <section className="mt-12" aria-labelledby="catalogo-sede">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="catalogo-sede" className="titulo-sm">Modelos Bajaj Torito disponibles para cotizar en {sede.nombre}</h2>
              <p className="mt-2 text-[14.5px] text-slate-600 dark:text-slate-300">
                Precios referenciales sin techo. Consulta stock, colores y opciones de techo con un asesor de la sede antes de tu visita.
              </p>
            </div>
            <Link className="btn btn-secondary" to="/modelos">Ver catálogo completo</Link>
          </div>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {publicos.map((m) => (
              <li key={m.id} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-marino/40 hover:shadow-cardHover dark:border-white/10 dark:bg-[#101c33]">
                <Link to={`/modelos/${m.id}`} className="relative block aspect-[16/10] overflow-hidden bg-escenario p-3 dark:bg-escenario-oscuro">
                  <ModeloImg
                    modelo={m}
                    alt={`Mototaxi ${m.nombre} disponible en EPSA Motor ${sede.nombre}`}
                    className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.04]"
                  />
                  <span className="absolute left-3 top-3 rounded-md bg-marino/90 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    {m.combustible}
                  </span>
                </Link>
                <div className="p-4">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">{m.resumen?.Cilindrada || m.familia}</p>
                  <Link className="mt-0.5 block text-[16px] font-bold text-marino hover:text-acento hover:underline dark:text-white" to={`/modelos/${m.id}`}>
                    {m.nombre}
                  </Link>
                  <p className="cifra mt-1 font-display text-[1.4rem] font-bold leading-none text-marino dark:text-white">
                    {Number(m.precioDesde) > 0 ? formatoSoles(m.precioDesde) : "A consultar"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* FAQs locales de la sede (sincronizadas con JSON-LD FAQPage) */}
        {detalle?.faqs?.length > 0 && (
          <section className="mt-12 border-t border-slate-200 pt-10 dark:border-white/10" aria-labelledby="faq-sede">
            <h2 id="faq-sede" className="titulo-sm">Preguntas frecuentes sobre la sede {sede.nombre}</h2>
            <div className="mt-4 space-y-3">
              {detalle.faqs.map((f) => (
                <details key={f.question} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#101c33]">
                  <summary className="cursor-pointer font-semibold text-marino dark:text-white">{f.question}</summary>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">{f.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {/* Enlaces a las otras sedes con miniatura */}
        {otrasSedes.length > 0 && (
          <section className="mt-12 border-t border-slate-200 pt-8 dark:border-white/10">
            <h2 className="text-[14px] font-bold uppercase tracking-wide text-slate-500">Otras sedes autorizadas de EPSA Motor</h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {otrasSedes.map((otra) => {
                const detOtra = DETALLE_SEDES[slugModelo(otra.nombre)];
                return (
                  <li key={otra.id}>
                    <Link to={rutaSede(otra)} className="group flex items-center gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-marino/40 dark:border-white/10 dark:bg-[#101c33]">
                      {detOtra?.foto && (
                        <img
                          src={detOtra.foto}
                          alt={detOtra.fotoAlt || `Sede EPSA Motor ${otra.nombre}`}
                          loading="lazy"
                          decoding="async"
                          className="h-20 w-28 shrink-0 rounded-xl object-cover transition duration-300 group-hover:scale-105"
                        />
                      )}
                      <div className="min-w-0">
                        <span className="font-bold text-marino group-hover:text-acento dark:text-white">Sede {otra.nombre}</span>
                        <span className="mt-1 block text-[13px] text-slate-500">{otra.direccion}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
