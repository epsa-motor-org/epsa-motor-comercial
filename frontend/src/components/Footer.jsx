// Pie de página minimalista de la web (sin bloque "Tu Torito te espera" ni video de fondo)
import { Link } from "react-router-dom";
import { IconPin, IconPhone, IconMail, IconFacebook, IconInstagram, IconSubir } from "./Icons";
import { useApp } from "../store/appStore.jsx";
import { WHATSAPP_NUMERO } from "../lib/config";
import { rutaSede } from "../seo/paginas";

const REDES = [
  { nombre: "Facebook", href: "https://www.facebook.com/epsamotorperu/", Icono: IconFacebook },
  { nombre: "Instagram", href: "https://www.instagram.com/toritobajajepsamotor/", Icono: IconInstagram },
];
const CORREO = "inversionesepsamotor@gmail.com";
const TELEFONO = `+${WHATSAPP_NUMERO.slice(0, 2)} ${WHATSAPP_NUMERO.slice(2).replace(/(\d{3})(?=\d)/g, "$1 ")}`;

export default function Footer() {
  const { sedes } = useApp();
  const horarios = [...new Set(sedes.map((s) => s.horario).filter(Boolean))];

  return (
    <footer id="footer-contact" className="relative scroll-mt-20 border-t border-[#21466f] bg-marino text-white/70">
      <div className="wrap grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.25fr_0.7fr_1.3fr_auto] lg:gap-12">
        <div className="min-w-0">
          <img src="/images/logo-epsa-marcas.svg" alt="EPSA Motor, Torito y Bajaj" className="h-auto w-full max-w-[360px]" />
          <p className="mt-5 max-w-xs text-[14px] leading-relaxed">Distribuidor autorizado de motocars Torito Bajaj, autorizado por Crosland Perú S.A.C.</p>
          <p className="mt-2 text-[12.5px] text-white/45">INVERSIONES EPSA MOTOR S.A.C., RUC 20555595469</p>
          <div className="mt-5 flex gap-2">
            {REDES.map(({ nombre, href, Icono }) => (
              <a key={nombre} href={href} target="_blank" rel="noopener noreferrer" aria-label={nombre} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white/80 ring-1 ring-white/10 transition hover:bg-white/20 hover:text-white"><Icono /></a>
            ))}
          </div>
        </div>

        {/* Navegación */}
        <nav aria-label="Pie de página">
          <h3 className="text-[15px] font-semibold text-white">Navegación</h3>
          <ul className="mt-4 space-y-2.5 text-[14.5px]">
            <li><Link to="/" className="transition hover:text-white">Inicio</Link></li>
            <li><Link to="/modelos" className="transition hover:text-white">Modelos</Link></li>
            <li><Link to="/nosotros" className="transition hover:text-white">Quiénes somos</Link></li>
            <li><Link to="/sedes" className="transition hover:text-white">Sedes y sucursales</Link></li>
          </ul>
        </nav>

        {/* Sedes */}
        {sedes.length > 0 && (
          <div>
            <h3 className="text-[15px] font-semibold text-white">Sedes</h3>
            <ul className="mt-4 space-y-3 text-[14px]">
              {sedes.map((s) => (
                <li key={s.id} className="flex gap-2">
                  <IconPin className="mt-0.5 h-4 w-4 shrink-0 text-acento" />
                  <span>
                    {s.direccion
                      ? <Link to={rutaSede(s)} className="text-white/90 underline-offset-4 hover:underline">{s.nombre}</Link>
                      : <span className="text-white/90">{s.nombre}</span>}
                    {s.direccion && <span className="block text-[12.5px] text-white/50">{s.direccion}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <Link to="/sedes" className="mt-3 inline-block text-[13.5px] font-medium text-white/85 underline-offset-4 hover:underline">Cómo llegar a cada sede</Link>
          </div>
        )}

        {/* Contacto */}
        <div>
          <h3 className="text-[15px] font-semibold text-white">Contacto</h3>
          <ul className="mt-4 space-y-2.5 text-[14px]">
            <li className="flex items-center gap-2"><IconPhone className="h-4 w-4 shrink-0 text-acento" /><span className="select-all">{TELEFONO}</span></li>
            <li className="flex items-center gap-2"><IconMail className="h-4 w-4 shrink-0 text-acento" /><span className="select-all break-all lg:whitespace-nowrap lg:break-normal">{CORREO}</span></li>
          </ul>
          {horarios.length === 1 && <p className="mt-4 text-[13px] text-white/50">{horarios[0]}</p>}
        </div>
      </div>

      <nav aria-label="Información legal y atención al consumidor" className="wrap flex flex-wrap items-center gap-x-7 gap-y-4 pb-7 text-sm text-white">
        <Link to="/libro-de-reclamaciones" className="inline-flex items-center gap-3 rounded-lg border border-white/40 px-4 py-2.5 font-semibold hover:bg-white/10">
          <svg width="32" height="28" viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
            <path d="M16 7Q10 3 2 5v17q8-2 14 2 6-4 14-2V5Q22 3 16 7v17M6 10l6 1m-6 3 6 1m8-4 6-1m-6 5 6-1"/>
          </svg>
          <span>Libro de Reclamaciones<span className="block max-w-60 text-xs font-normal text-white/80">Puedes registrar aquí tu reclamo o queja.</span></span>
        </Link>
        <Link className="underline-offset-4 hover:underline" to="/terminos-y-condiciones">Términos y condiciones</Link>
        <Link className="underline-offset-4 hover:underline" to="/politica-de-privacidad">Política de privacidad</Link>
      </nav>
      {/* Derechos y botón para regresar al inicio */}
      <div className="border-t border-white/10">
        <div className="wrap flex flex-wrap items-center justify-between gap-4 py-5 pb-20 sm:pb-5 sm:pr-52 2xl:pr-0">
          <span className="text-[12.5px] text-white/45">© {new Date().getFullYear()} EPSA Motor.</span>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label="Volver al inicio de la página"
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-white transition hover:border-white/40 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <IconSubir className="h-4 w-4" />
            Volver al inicio
          </button>
        </div>
      </div>
    </footer>
  );
}
