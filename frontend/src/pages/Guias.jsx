// Índice de guías prácticas y comparativas SEO/GEO sobre mototaxis Bajaj Torito en Perú
import { Link } from "react-router-dom";
import { GUIAS_SEO } from "../data/seoContenido";
import { rutaGuia } from "../seo/paginas";
import { useCotizar } from "../components/CotizarModal";
import { IconFlecha } from "../components/Icons";

export default function Guias() {
  const cotizar = useCotizar();

  return (
    <div className="fade-in">
      <section className="relative overflow-hidden bg-marino text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-acento/20 blur-3xl" aria-hidden="true" />
        <div className="wrap relative grid items-center gap-10 py-14 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <div>
            <nav aria-label="Ruta de navegación" className="text-[13.5px] text-white/60">
              <Link to="/" className="hover:text-white hover:underline">Inicio</Link>
              <span aria-hidden="true"> / </span>
              <span className="text-white/90" aria-current="page">Guías y comparativas</span>
            </nav>
            <p className="mt-5 text-[13px] font-bold uppercase tracking-[0.14em] text-acento">Centro de orientación Bajaj Torito</p>
            <h1 className="mt-2 font-display text-[2.6rem] font-bold uppercase leading-[0.95] tracking-tight sm:text-[3.6rem]">
              Guías y comparativas de mototaxis Bajaj Torito en Perú
            </h1>
            <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/80">
              Respuestas claras con cifras técnicas reales sobre GLP vs GNV, motores 4V vs 2T vs Crom Plus, precios con techo y trámites de placa SUNARP en Lima Norte y Callao.
            </p>
          </div>
          <figure className="overflow-hidden rounded-3xl border border-white/15 bg-white/5 shadow-2xl">
            <img
              src="/images/epsa/guia-familias-torito.webp?v=2"
              alt="Exhibición comparativa de mototaxis Bajaj Torito 4V, Crom Plus y 2T en EPSA Motor"
              width={1280}
              height={720}
              fetchPriority="high"
              decoding="async"
              className="aspect-[16/10] w-full object-cover"
            />
          </figure>
        </div>
      </section>

      <section className="wrap py-14 lg:py-20" aria-label="Listado de guías">
        <div className="grid gap-6 md:grid-cols-2">
          {GUIAS_SEO.map((guia) => (
            <article key={guia.slug} className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card transition hover:border-marino/40 hover:shadow-cardHover dark:border-white/10 dark:bg-[#101c33]">
              {guia.imagen && (
                <Link to={rutaGuia(guia)} className="relative block aspect-[16/9] overflow-hidden bg-escenario dark:bg-escenario-oscuro">
                  <img
                    src={guia.imagen}
                    alt={guia.imagenAlt || guia.titulo}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                  />
                  <span className="absolute left-4 top-4 rounded-md bg-marino/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                    {guia.categoria}
                  </span>
                </Link>
              )}
              <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                    <span className="text-acento dark:text-red-300">{guia.categoria}</span>
                    <span>Lectura: {guia.tiempoLectura}</span>
                  </div>
                  <h2 className="mt-2 font-display text-[1.7rem] font-bold uppercase leading-tight text-marino dark:text-white">
                    <Link to={rutaGuia(guia)} className="hover:underline underline-offset-4">{guia.titulo}</Link>
                  </h2>
                  <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {guia.respuestaRapida}
                  </p>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-white/10">
                  <span className="text-[12.5px] text-slate-400">Actualizado: {guia.fechaActualizacion}</span>
                  <Link to={rutaGuia(guia)} className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-marino hover:text-acento dark:text-white">
                    Leer guía completa <IconFlecha className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-12 grid items-stretch overflow-hidden rounded-3xl bg-marino text-white shadow-card lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col justify-center p-7 sm:p-10">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#ff737a]">Asesoría directa EPSA Motor</p>
            <h2 className="mt-1 font-display text-[2rem] font-bold uppercase leading-tight sm:text-[2.4rem]">¿Prefieres comparar tu caso con un asesor?</h2>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/80">Te ayudamos a elegir el modelo, combustible, techo y cuota que mejor rinden en tu ruta diaria en Lima Norte y Callao.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/credito-directo" className="btn btn-claro">Ver crédito directo</Link>
              <button type="button" onClick={() => cotizar()} className="btn btn-acento">Cotizar mi Torito</button>
            </div>
          </div>
          <div className="relative min-h-[300px] overflow-hidden bg-[#061830] sm:min-h-[360px] lg:min-h-[380px]">
            <img
              src="/images/epsa/asesor-visita-epsa.webp?v=2"
              alt="Asesor comercial de EPSA Motor con polo oficial en sede Lima Norte"
              width={864}
              height={1152}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-[50%_36%]"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-marino/55 via-transparent to-transparent lg:bg-gradient-to-r lg:from-marino lg:via-marino/15 lg:to-transparent"
              aria-hidden="true"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
