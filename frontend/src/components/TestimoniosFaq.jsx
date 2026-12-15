// EMT-185 · Cinta infinita «Historias de Éxito Comercial» (sin botón de pausa ni pausa en hover) + Preguntas Frecuentes estilo exacto de epsamotor.com.pe
import { useApp } from "../store/appStore.jsx";
import ModeloImg from "./ModeloImg";
import "./TestimoniosFaq.css";
import "./EpsaSecciones.css";

const HISTORIAS = [
  {
    nombre: "Carlos M.",
    asociacion: "Comas · Torito 4V GLP",
    modeloId: "torito-4v-glp",
    etiqueta: "Pasajeros",
    texto: "Trabajo turnos largos y el motor responde parejo. En EPSA me asesoraron bien con el financiamiento y salí rodando el mismo mes.",
  },
  {
    nombre: "Rosa P.",
    asociacion: "Ventanilla · 2T UG GSL",
    modeloId: "torito-2t-ug-gsl",
    etiqueta: "Inicio de negocio",
    texto: "Buscaba algo accesible para empezar. Me explicaron opciones al contado y a crédito sin presión. La atención por WhatsApp fue rápida.",
  },
  {
    nombre: "Héctor G.",
    asociacion: "Callao · Maxima 4V GLP",
    modeloId: "torito-maxima-4v-glp",
    etiqueta: "Carga",
    texto: "Necesitaba carga útil real para reparto. Cotizaron claro el precio y me mostraron la unidad en sede. Buena atención comercial.",
  },
  {
    nombre: "Walter G.",
    asociacion: "Comas · Torito 4V GSL",
    modeloId: "torito-4v-gsl",
    etiqueta: "Financiamiento",
    texto: "Evaluaron mi perfil con DNI y recibo de servicios. En pocos días ya estaba con mi unidad 4T. Atención seria y profesional.",
  },
  {
    nombre: "Elena C.",
    asociacion: "Lima Norte · Torito 4V GNV",
    modeloId: "torito-4v-gnv",
    etiqueta: "Ahorro",
    texto: "Mi mototaxi a gas gasta mucho menos que la gasolina. El ahorro diario me ayuda a pagar la cuota con tranquilidad.",
  },
  {
    nombre: "Julio C.",
    asociacion: "Puente Piedra · Torito 250 4V",
    modeloId: "torito-250-4v-glp",
    etiqueta: "Logística",
    texto: "Adquirí una unidad de mayor cilindrada para mercadería. Buen torque en pendientes y el proceso de compra con EPSA fue claro.",
  },
];

const FAQS = [
  {
    question: "¿Qué opciones de financiamiento ofrecen y qué necesito?",
    answer: "Contamos con dos opciones: 1) Crédito directo EPSA Motor (de 6 a 24 meses, sin revisar Infocorp): requiere DNI vigente, recibo de luz o agua, casa propia (o aval con casa propia) con partida o título de propiedad y verificación domiciliaria. 2) Financiera aliada Lima Bike (desde 24 meses, con inicial baja): disponible incluso si vives en casa alquilada, dirigido a mototaxistas afiliados.",
  },
  {
    question: "¿La placa y tarjeta de propiedad tienen costo adicional?",
    answer: "No. En EPSA Motor el trámite de placa y tarjeta de propiedad Sunarp viene incluido gratis con tu unidad nueva.",
  },
  {
    question: "¿Qué diferencia hay entre los motores 2T y 4T (4V)?",
    answer: "El 2T es económico en precio inicial y muy ágil en trayectos cortos. Los nuevos 4T de 4 válvulas (236.2 cc) ofrecen mayor torque, menor consumo en jornadas largas, menor vibración y versiones en GLP, GNV y Gasolina.",
  },
  {
    question: "¿Me conviene GLP, GNV o Gasolina?",
    answer: "Si trabajas más de 100 km al día y tienes grifo GNV cerca, el gas natural ofrece el mayor ahorro (~60%). GLP ahorra ~40% con excelente autonomía y cobertura en todo Lima Norte y Callao. Gasolina tiene el precio inicial más bajo.",
  },
  {
    question: "¿El precio publicado incluye techo?",
    answer: "El precio base corresponde a la unidad sin techo para que elijas libremente: sin techo, lona, fibra clásico, equipado o fibra deportivo. Puedes ver el total en vivo en la ficha de cada modelo.",
  },
  {
    question: "¿Puedo ver el Torito en persona antes de decidir?",
    answer: "Sí. Puedes agendar una visita en cualquiera de nuestras 3 sedes autorizadas (Comas, Puente Piedra o Ventanilla) y un asesor te espera con el modelo para mostrarte todos los detalles.",
  },
  {
    question: "¿Las unidades cuentan con garantía oficial?",
    answer: "Sí. Somos distribuidor autorizado de Bajaj y Crosland Perú S.A.C. con más de 12 años en el mercado; todas las unidades son nuevas y cuentan con garantía oficial de la marca.",
  },
];

function TarjetaHistoria({ item, modelo }) {
  return (
    <article className="epsa-story-card">
      <div className="space-y-2 sm:space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-0.5 text-[11px] tracking-wider text-[#ed111d] sm:text-[13px]" role="img" aria-label="5 de 5 estrellas">
            ★★★★★
          </div>
          <span className="epsa-story-tag">{item.etiqueta}</span>
        </div>
        <p className="epsa-story-copy">“{item.texto}”</p>
      </div>
      <div className="epsa-story-footer">
        <div className="epsa-story-avatar">
          {modelo ? (
            <ModeloImg modelo={modelo} alt="" className="h-full w-full object-contain p-1" />
          ) : (
            <span className="font-display text-[11px] font-bold text-white/80 sm:text-[13px]">{item.nombre.slice(0, 2).toUpperCase()}</span>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="truncate text-[12px] font-bold text-white sm:text-[13.5px]">{item.nombre}</h3>
          <span className="block truncate text-[10.5px] text-[#aebdce] sm:text-[11.5px]">{item.asociacion}</span>
        </div>
      </div>
    </article>
  );
}

export function Testimonios() {
  const { publicos = [] } = useApp();
  const fila1 = [...HISTORIAS, ...HISTORIAS];
  const fila2 = [...HISTORIAS.slice().reverse(), ...HISTORIAS.slice().reverse()];
  const buscarModelo = (id, idx) => publicos.find((m) => m.id === id) || publicos[idx % Math.max(publicos.length, 1)] || null;

  return (
    <section id="testimonials-section" className="epsa-stories-section scroll-mt-20" aria-labelledby="home-testimonios">
      <div className="wrap relative z-10 mb-8 sm:mb-11">
        <div className="mx-auto max-w-2xl text-center">
          <span className="mb-2 block text-[12px] font-bold uppercase tracking-[0.18em] text-[#ed111d]">
            Opiniones de clientes
          </span>
          <h2 id="home-testimonios" className="font-display text-[2.4rem] font-bold uppercase leading-[0.95] tracking-tight text-white sm:text-[3.1rem]">
            Historias de Éxito Comercial
          </h2>
          <p className="mt-3.5 text-[14.5px] leading-relaxed text-white/75 sm:text-[15.5px]">
            La experiencia de emprendedores locales que consolidaron su herramienta de trabajo confiando en la venta y el financiamiento de EPSA Motor.
          </p>
        </div>
      </div>

      {/* Doble cinta infinita: sin botón de pausa y continua aunque el cursor haga hover */}
      <div className="epsa-stories-stage">
        <div className="epsa-stories-edge epsa-stories-edge--left" aria-hidden="true" />
        <div className="epsa-stories-edge epsa-stories-edge--right" aria-hidden="true" />

        <div className="epsa-stories-row">
          <div className="epsa-stories-track epsa-stories-track--forward">
            {fila1.map((item, idx) => (
              <TarjetaHistoria
                key={`f1-${item.nombre}-${idx}`}
                item={item}
                modelo={buscarModelo(item.modeloId, idx)}
              />
            ))}
          </div>
        </div>

        <div className="epsa-stories-row mt-2.5 sm:mt-4" aria-hidden="true">
          <div className="epsa-stories-track epsa-stories-track--reverse">
            {fila2.map((item, idx) => (
              <TarjetaHistoria
                key={`f2-${item.nombre}-${idx}`}
                item={item}
                modelo={buscarModelo(item.modeloId, idx + 2)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// Preguntas Frecuentes: diseño exacto de Faq.tsx en epsamotor.com.pe (<details>/<summary> nativo)
export function PreguntasFrecuentes() {
  return (
    <section id="faq-section" className="faq-section scroll-mt-20 py-14 sm:py-16 lg:py-20" aria-labelledby="home-faq">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mb-8 text-center sm:mb-12">
          <span className="faq-eyebrow">Antes de decidir</span>
          <h2 id="home-faq" className="faq-title font-display">Preguntas frecuentes</h2>
          <p className="faq-intro">Las dudas que más nos llegan por WhatsApp, respondidas sin rodeos.</p>
        </div>

        <div className="faq-list">
          {FAQS.map((item) => (
            <details key={item.question} className="faq-item">
              <summary>
                <span>{item.question}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function TestimoniosFaq() {
  return (
    <>
      <Testimonios />
      <PreguntasFrecuentes />
    </>
  );
}
