// Página SEO/GEO de alta intención transaccional: Crédito directo y financiamiento Bajaj Torito
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "../components/CotizarModal";
import ModeloImg from "../components/ModeloImg";
import WhatsAppButton from "../components/WhatsAppButton.HU-013";
import { IconCheck, IconFlecha, IconPin } from "../components/Icons";
import { DETALLE_SEDES, FAQS_CREDITO, GUIAS_SEO } from "../data/seoContenido";
import { formatoSoles } from "../data/mockData";
import { slugModelo } from "../lib/modelos";
import { rutaGuia, rutaSede } from "../seo/paginas";

const PASOS_EVALUACION = [
  {
    numero: "01",
    titulo: "Elige tu modelo y techo",
    desc: "Revisa el catálogo oficial Bajaj Torito (4V, 250, Maxima, 2T o Crom Plus) y calcula tu inversión aproximada.",
    imagen: "/images/epsa/guia-precios-techos.webp?v=2",
    alt: "Selección de modelo y techo para Bajaj Torito en showroom EPSA Motor",
  },
  {
    numero: "02",
    titulo: "Pre-evaluación rápida",
    desc: "Envía tu consulta desde la web o por WhatsApp indicando si buscas Crédito Directo EPSA Motor o Financiera Lima Bike.",
    imagen: "/images/epsa/benefit-credito-directo.webp",
    alt: "Asesora de EPSA Motor revisando cronograma de crédito directo con cliente",
  },
  {
    numero: "03",
    titulo: "Visita tu sede y verificación",
    desc: "Presenta tu DNI vigente, recibo de servicios y respaldo correspondiente en Comas, Puente Piedra o Ventanilla.",
    imagen: "/images/epsa/branches/sede-comas.webp",
    alt: "Sede EPSA Motor Comas para atención presencial y verificación",
  },
  {
    numero: "04",
    titulo: "Entrega y placa SUNARP gratis",
    desc: "Instalamos el techo elegido y gestionamos tu placa y tarjeta de propiedad SUNARP sin costo adicional.",
    imagen: "/images/epsa/benefit-tramite-placa-modelo-real-v2.webp",
    alt: "Placa y tarjeta de propiedad SUNARP gratis al comprar tu Bajaj Torito",
  },
];

const COMPARATIVA_OPCIONES = [
  ["Plazo de pago", "6 a 24 meses", "Desde 24 meses"],
  ["¿Revisa Infocorp?", "No revisa Infocorp", "Sujeto a evaluación de financiera"],
  ["Tipo de vivienda", "Casa propia o aval con casa propia (título o partida)", "Aplica incluso en casa alquilada"],
  ["Perfil ideal", "Emprendedores y conductores con vivienda propia o aval en Lima Norte y Callao", "Mototaxistas afiliados que buscan cuota inicial baja"],
  ["Documentos clave", "DNI vigente, recibo de luz o agua, título/partida y verificación domiciliaria", "DNI vigente, recibo de servicios y constancia de afiliación"],
  ["Placa y tarjeta SUNARP", "Gratis (incluido)", "Gratis (incluido)"],
];

export default function CreditoDirecto() {
  const { publicos, sedes } = useApp();
  const cotizar = useCotizar();
  const destacados = publicos.slice(0, 6);

  return (
    <div className="fade-in">
      {/* Hero visual con entrega real en showroom */}
      <section className="relative overflow-hidden bg-marino text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-acento/20 blur-3xl" aria-hidden="true" />
        <div className="wrap relative grid items-center gap-10 py-14 lg:grid-cols-[1.08fr_0.92fr] lg:py-20">
          <div>
            <nav aria-label="Ruta de navegación" className="text-[13.5px] text-white/60">
              <Link to="/" className="hover:text-white hover:underline">Inicio</Link>
              <span aria-hidden="true"> / </span>
              <span className="text-white/90" aria-current="page">Crédito directo</span>
            </nav>

            <p className="mt-5 text-[13px] font-bold uppercase tracking-[0.14em] text-acento">Financiamiento en Lima Norte y Callao</p>
            <h1 className="mt-2 font-display text-[2.6rem] font-bold uppercase leading-[0.95] tracking-tight sm:text-[3.5rem]">
              Crédito directo para mototaxi Bajaj Torito sin Infocorp
            </h1>
            <p className="mt-5 text-[16px] leading-relaxed text-white/80">
              En EPSA Motor (distribuidor autorizado Bajaj por Crosland Perú) puedes financiar tu Torito nuevo de dos formas: con nuestro <strong>Crédito Directo de 6 a 24 meses sin revisar Infocorp</strong> o mediante la <strong>financiera aliada Lima Bike</strong> con inicial baja, incluso si vives en casa alquilada. Ambas modalidades incluyen <strong>placa y tarjeta de propiedad SUNARP gratis</strong>.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" onClick={() => cotizar({ tipo: "consulta" })} className="btn btn-acento">
                Evaluar mi crédito ahora
              </button>
              <WhatsAppButton mensaje="Hola, quiero evaluar el crédito directo para un mototaxi Bajaj Torito." />
            </div>
          </div>

          <figure className="relative overflow-hidden rounded-3xl border border-white/15 bg-white/5 shadow-2xl">
            <img
              src="/images/epsa/credito-directo-hero.webp"
              alt="Entrega de llaves de mototaxi Bajaj Torito financiado en showroom EPSA Motor"
              width={1280}
              height={720}
              fetchPriority="high"
              decoding="async"
              className="aspect-[16/10] w-full object-cover"
            />
            <figcaption className="flex flex-wrap items-center justify-between gap-2 bg-[#061830]/90 px-4 py-3 text-[12.5px] text-white/85">
              <span>Aprobación directa con respaldo oficial Crosland Perú</span>
              <span className="rounded-full bg-acento/90 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">Placa SUNARP gratis</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Comparativa visual de las 2 modalidades */}
      <section className="wrap py-14 lg:py-20" aria-labelledby="comparativa-credito">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento dark:text-red-300">Dos caminos claros</p>
          <h2 id="comparativa-credito" className="titulo mt-1">Crédito Directo EPSA Motor vs. Financiera Lima Bike</h2>
          <p className="bajada mt-3">Compara requisitos, plazos y condiciones para elegir la opción que mejor calza con tu situación actual.</p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <article className="overflow-hidden rounded-3xl border-2 border-marino bg-white shadow-card dark:border-white/25 dark:bg-[#101c33]">
            <div className="relative aspect-[16/9] overflow-hidden bg-escenario dark:bg-escenario-oscuro">
              <img
                src="/images/epsa/benefit-credito-directo.webp"
                alt="Evaluación de Crédito Directo EPSA Motor con DNI y recibo de servicios"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <span className="absolute left-4 top-4 rounded-md bg-acento px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-wide text-white shadow">
                Sin revisar Infocorp
              </span>
            </div>
            <div className="p-6 sm:p-8">
              <h3 className="font-display text-[1.9rem] font-bold uppercase leading-tight text-marino dark:text-white">Crédito Directo EPSA Motor</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                Evaluación directa en tienda de 6 a 24 meses, pensada para emprendedores y conductores independientes que cuentan con casa propia o un aval con casa propia.
              </p>
              <ul className="mt-5 space-y-2.5 text-[14.5px] text-slate-700 dark:text-slate-200">
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>DNI vigente del titular (y del aval si aplica)</span></li>
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>Recibo de luz o agua reciente</span></li>
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>Título o partida registral de casa propia o aval</span></li>
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>Verificación domiciliaria en Lima Norte o Callao</span></li>
              </ul>
            </div>
          </article>

          <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card dark:border-white/15 dark:bg-[#101c33]">
            <div className="relative aspect-[16/9] overflow-hidden bg-escenario dark:bg-escenario-oscuro">
              <img
                src="/images/epsa/finder-pasajeros.webp"
                alt="Mototaxista afiliado trabajando con Bajaj Torito financiado mediante Lima Bike"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <span className="absolute left-4 top-4 rounded-md bg-marino px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-wide text-white shadow">
                Aplica en casa alquilada
              </span>
            </div>
            <div className="p-6 sm:p-8">
              <h3 className="font-display text-[1.9rem] font-bold uppercase leading-tight text-marino dark:text-white">Financiera Aliada Lima Bike</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                Alternativa con cuota inicial baja y plazos desde 24 meses, orientada a mototaxistas afiliados incluso si alquilan vivienda.
              </p>
              <ul className="mt-5 space-y-2.5 text-[14.5px] text-slate-700 dark:text-slate-200">
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>DNI vigente del titular</span></li>
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>Recibo de luz o agua del domicilio actual</span></li>
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>Constancia o acreditación de mototaxista afiliado</span></li>
                <li className="flex gap-2.5"><IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-acento" /><span>Trámite de placa y tarjeta SUNARP gratis con EPSA Motor</span></li>
              </ul>
            </div>
          </article>
        </div>

        {/* Tabla resumen */}
        <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/15">
          <table className="w-full min-w-[600px] border-collapse text-left text-[14px]">
            <thead className="bg-marino text-white">
              <tr>
                <th className="px-4 py-3 font-semibold">Criterio</th>
                <th className="px-4 py-3 font-semibold">Crédito Directo EPSA Motor</th>
                <th className="px-4 py-3 font-semibold">Financiera Lima Bike</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white dark:divide-white/10 dark:bg-[#101c33]">
              {COMPARATIVA_OPCIONES.map(([criterio, directo, limaBike]) => (
                <tr key={criterio}>
                  <th scope="row" className="px-4 py-3 font-semibold text-marino dark:text-white">{criterio}</th>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{directo}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{limaBike}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cómo funciona el proceso con fotos reales por paso */}
      <section className="border-y border-slate-200 bg-escenario/50 py-14 dark:border-white/10 dark:bg-white/[0.02] lg:py-16" aria-labelledby="pasos-credito">
        <div className="wrap">
          <h2 id="pasos-credito" className="titulo">Cómo sacar tu Bajaj Torito a crédito en 4 pasos</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PASOS_EVALUACION.map((paso) => (
              <li key={paso.numero} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#101c33]">
                <div className="relative aspect-[16/10] overflow-hidden bg-escenario dark:bg-escenario-oscuro">
                  <img src={paso.imagen} alt={paso.alt} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  <span className="cifra absolute left-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-marino font-display text-[15px] font-bold text-white shadow">
                    {paso.numero}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="text-[16px] font-bold text-marino dark:text-white">{paso.titulo}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-slate-600 dark:text-slate-300">{paso.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Modelos populares con foto real del catálogo */}
      {destacados.length > 0 && (
        <section className="wrap py-14 lg:py-16" aria-labelledby="simular-modelos">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="simular-modelos" className="titulo">Simula la cuota en tu modelo favorito</h2>
              <p className="bajada mt-2">Cada ficha incluye calculadora de techo, cuota inicial y plazo referencial.</p>
            </div>
            <Link to="/modelos" className="btn btn-secondary">Ver los {publicos.length} modelos <IconFlecha className="h-4 w-4" /></Link>
          </div>
          <ul className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {destacados.map((m) => (
              <li key={m.id} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-marino/40 hover:shadow-cardHover dark:border-white/10 dark:bg-[#101c33]">
                <Link to={`/modelos/${m.id}`} className="relative block aspect-[16/10] overflow-hidden bg-escenario p-4 dark:bg-escenario-oscuro">
                  <ModeloImg
                    modelo={m}
                    alt={`Mototaxi ${m.nombre} disponible a crédito en EPSA Motor`}
                    className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.04]"
                  />
                  <span className="absolute left-3 top-3 rounded-md bg-marino/90 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    {m.combustible}
                  </span>
                </Link>
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{m.familia}</p>
                  <h3 className="mt-1 text-[18px] font-bold text-marino dark:text-white">{m.nombre}</h3>
                  <p className="cifra mt-2 font-display text-[1.8rem] font-bold leading-none text-marino dark:text-white">
                    {Number(m.precioDesde) > 0 ? formatoSoles(m.precioDesde) : "A consultar"}
                  </p>
                  <p className="mt-1 text-[12px] text-slate-500">Precio referencial sin techo · Placa SUNARP gratis</p>
                  <Link to={`/modelos/${m.id}`} className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-acento hover:underline dark:text-red-300">
                    Ver ficha y simular cuota <IconFlecha className="h-4 w-4" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Sedes con foto oficial */}
      {sedes.length > 0 && (
        <section className="border-t border-slate-200 bg-escenario/40 py-14 dark:border-white/10 dark:bg-white/[0.02]" aria-labelledby="sedes-credito">
          <div className="wrap">
            <h2 id="sedes-credito" className="titulo">Evalúa tu crédito en nuestras sedes autorizadas</h2>
            <ul className="mt-7 grid gap-5 md:grid-cols-3">
              {sedes.filter((s) => s.direccion).map((s) => {
                const detalle = DETALLE_SEDES[slugModelo(s.nombre)];
                return (
                  <li key={s.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#101c33]">
                    {detalle?.foto && (
                      <Link to={rutaSede(s)} className="block aspect-[16/10] overflow-hidden bg-escenario dark:bg-escenario-oscuro">
                        <img
                          src={detalle.foto}
                          alt={detalle.fotoAlt || `Sede EPSA Motor ${s.nombre}`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition duration-500 hover:scale-[1.04]"
                        />
                      </Link>
                    )}
                    <div className="p-5">
                      <p className="flex items-center gap-2 font-bold text-marino dark:text-white">
                        <IconPin className="h-4 w-4 text-acento" /> Sede {s.nombre}
                      </p>
                      <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-300">{s.direccion}</p>
                      <p className="mt-1 text-[13px] text-slate-500">{s.horario || "Lunes a Sábado de 9:00 AM a 5:00 PM"}</p>
                      <Link to={rutaSede(s)} className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-marino underline underline-offset-4 hover:text-acento dark:text-white">
                        Ver detalles de sede {s.nombre}
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      {/* FAQs sincronizadas con JSON-LD FAQPage */}
      <section className="wrap max-w-4xl py-14 lg:py-20" aria-labelledby="faq-credito">
        <h2 id="faq-credito" className="titulo text-center">Preguntas frecuentes sobre financiamiento</h2>
        <div className="mt-8 space-y-3">
          {FAQS_CREDITO.map((item) => (
            <details key={item.question} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#101c33]">
              <summary className="cursor-pointer font-semibold text-marino dark:text-white">{item.question}</summary>
              <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">{item.answer}</p>
            </details>
          ))}
        </div>

        <div className="mt-12 rounded-3xl border border-slate-200 bg-escenario/60 p-6 dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="text-[16px] font-bold text-marino dark:text-white">Guías recomendadas antes de elegir tu unidad</h3>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {GUIAS_SEO.map((g) => (
              <li key={g.slug}>
                <Link to={rutaGuia(g)} className="group flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-3 transition hover:border-marino/40 dark:border-white/10 dark:bg-[#101c33]">
                  {g.imagen && (
                    <img
                      src={g.imagen}
                      alt={g.imagenAlt || g.titulo}
                      loading="lazy"
                      decoding="async"
                      className="h-16 w-24 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <span className="text-[13.5px] font-semibold leading-snug text-marino group-hover:text-acento dark:text-white/90">
                    {g.titulo}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
