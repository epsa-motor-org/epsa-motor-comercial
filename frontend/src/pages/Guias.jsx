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
        <div className="wrap relative py-14 lg:py-20">
          <nav aria-label="Ruta de navegación" className="text-[13.5px] text-white/60">
            <Link to="/" className="hover:text-white hover:underline">Inicio</Link>
            <span aria-hidden="true"> / </span>
            <span className="text-white/90" aria-current="page">Guías y comparativas</span>
          </nav>
          <p className="mt-5 text-[13px] font-bold uppercase tracking-[0.14em] text-acento">Centro de orientación Bajaj Torito</p>
          <h1 className="mt-2 max-w-3xl font-display text-[2.7rem] font-bold uppercase leading-[0.95] tracking-tight sm:text-[3.8rem]">
            Guías y comparativas de mototaxis Bajaj Torito en Perú
          </h1>
          <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/80">
            Respuestas claras con cifras técnicas reales sobre GLP vs GNV, motores 4V vs 2T vs Crom Plus, precios con techo y trámites de placa SUNARP en Lima Norte y Callao.
          </p>
        </div>
      </section>

      <section className="wrap py-14 lg:py-20" aria-label="Listado de guías">
        <div className="grid gap-6 md:grid-cols-2">
          {GUIAS_SEO.map((guia) => (
            <article key={guia.slug} className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-card transition hover:border-marino/40 dark:border-white/10 dark:bg-[#101c33] sm:p-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="text-acento dark:text-red-300">{guia.categoria}</span>
                  <span>Lectura: {guia.tiempoLectura}</span>
                </div>
                <h2 className="mt-2 font-display text-[1.75rem] font-bold uppercase leading-tight text-marino dark:text-white">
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
            </article>
          ))}
        </div>

        <div className="mt-12 rounded-3xl bg-marino p-8 text-white sm:flex sm:items-center sm:justify-between sm:gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-[2rem] font-bold uppercase leading-tight">¿Prefieres comparar tu caso con un asesor?</h2>
            <p className="mt-2 text-[15px] text-white/75">Te ayudamos a elegir el modelo, combustible, techo y cuota que mejor rinden en tu ruta diaria.</p>
          </div>
          <div className="mt-5 flex flex-wrap gap-3 sm:mt-0 sm:shrink-0">
            <Link to="/credito-directo" className="btn btn-claro">Ver crédito directo</Link>
            <button type="button" onClick={() => cotizar()} className="btn btn-acento">Cotizar mi Torito</button>
          </div>
        </div>
      </section>
    </div>
  );
}
