// EMT-185 · Menú principal replicado exactamente de epsamotor.com.pe (transparente sobre hero, #071e3d al scrollear, Contáctanos → formulario)
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { IconSun, IconMoon, IconMenu, IconClose } from "./Icons";
import { useTheme } from "../ThemeContext";
import { useCotizar } from "./CotizarModal";
import "./Navbar.css";

const NAV_ITEMS = [
  { label: "Inicio", section: "hero-section" },
  { label: "Modelos y recomendador", to: "/modelos" },
  { label: "Crédito directo", to: "/credito-directo" },
  { label: "Guías y comparativas", to: "/guias" },
  { label: "Comparar", section: "comparer-section" },
  { label: "Rentabilidad", section: "calculator-section" },
  { label: "Clientes", section: "testimonials-section" },
  { label: "Nosotros", to: "/nosotros" },
  { label: "Sedes", to: "/sedes" },
  { label: "Pre-evaluar crédito", section: "booking-section" },
  { label: "Preguntas", section: "faq-section" },
];

const DESKTOP_NAV_ITEMS = [
  { label: "Modelos", to: "/modelos" },
  { label: "Crédito", to: "/credito-directo" },
  { label: "Guías", to: "/guias" },
  { label: "Comparar", section: "comparer-section" },
  { label: "Rentabilidad", section: "calculator-section" },
  { label: "Contáctanos", section: "booking-section" },
];

export default function Navbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("hero-section");
  const [isAtPageTop, setIsAtPageTop] = useState(true);
  const { dark, toggle } = useTheme();
  const cotizar = useCotizar();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const esInicio = pathname === "/";

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!esInicio) {
      setActiveSection(pathname.startsWith("/modelos") ? "models-section" : "");
      setIsAtPageTop(false);
      return undefined;
    }

    const sections = NAV_ITEMS
      .map((item) => (item.section ? document.getElementById(item.section) : null))
      .filter(Boolean);

    const sectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top);
        if (visible.length > 0) setActiveSection(visible[0].target.id);
      },
      { rootMargin: "-18% 0px -70% 0px", threshold: 0 },
    );
    sections.forEach((section) => sectionObserver.observe(section));

    let frame = 0;
    const updateHeader = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setIsAtPageTop(window.scrollY < 24));
    };
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });

    return () => {
      window.cancelAnimationFrame(frame);
      sectionObserver.disconnect();
      window.removeEventListener("scroll", updateHeader);
    };
  }, [esInicio, pathname]);

  const scrollToSection = (id) => {
    setIsMobileMenuOpen(false);
    setActiveSection(id);

    if (!esInicio) {
      navigate("/", { state: { scrollTo: id } });
      return;
    }

    if (id === "hero-section") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const handleNavClick = (item) => {
    setIsMobileMenuOpen(false);
    if (item.to) {
      navigate(item.to);
      return;
    }
    scrollToSection(item.section);
  };

  const isNavItemActive = (item) => {
    if (item.to) return pathname.startsWith(item.to);
    return esInicio && activeSection === item.section;
  };

  return (
    <header
      className={`legacy-site-header fixed top-0 left-0 right-0 z-40 px-4 py-3 sm:px-6${
        isAtPageTop && esInicio
          ? " legacy-site-header--transparent"
          : " border-b border-[#21466f] bg-[#071e3d] backdrop-blur-md"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 min-[1920px]:max-w-[96rem]">
        <button
          type="button"
          onClick={() => scrollToSection("hero-section")}
          aria-label="Ir al inicio"
          className="legacy-brand-lockup"
        >
          <img
            src="/images/brand/epsa-motor-logo-claro.webp"
            alt="EPSA Motor"
            width={148}
            height={40}
            className="h-9 w-[126px] object-contain drop-shadow-[0_5px_12px_rgba(0,0,0,0.3)] sm:h-10 sm:w-[148px]"
          />
          <span className="legacy-brand-divider hidden sm:block" aria-hidden="true" />
          <span className="legacy-partner-logos">
            <img src="/images/brand/RE_torito.png" alt="Torito Bajaj" width={246} height={130} decoding="async" />
            <img src="/images/brand/bajaj_favorita.png" alt="Bajaj" width={68} height={74} decoding="async" />
            <img src="/images/brand/bajaj-favorita-en-100-paises.png" alt="Bajaj, favorita en 100 países" width={73} height={53} decoding="async" />
          </span>
        </button>

        <nav className="legacy-desktop-nav hidden xl:flex" aria-label="Navegación principal">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const activo = isNavItemActive(item);
            if (item.to) {
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={activo ? "is-active" : ""}
                  aria-current={activo ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            }
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNavClick(item)}
                className={activo ? "is-active" : ""}
                aria-current={activo ? "page" : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggle}
            aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            className="theme-toggle"
          >
            {dark ? <IconSun /> : <IconMoon />}
          </button>

          <button
            type="button"
            onClick={() => cotizar({ tipo: "consulta" })}
            className="epsa-nav-accent hidden px-4 py-2.5 sm:inline-flex xl:hidden"
            id="btn-nav-chat"
          >
            Asesoría de crédito
          </button>

          <button
            type="button"
            onClick={() => cotizar()}
            className="epsa-nav-accent hidden px-4 py-2.5 xl:inline-flex"
            id="btn-nav-quote"
          >
            Cotiza tu Torito
          </button>

          <button
            type="button"
            className="mobile-menu-toggle xl:hidden"
            onClick={() => setIsMobileMenuOpen((current) => !current)}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={isMobileMenuOpen ? "Cerrar menú" : "Abrir menú"}
          >
            {isMobileMenuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </div>

      {isMobileMenuOpen && (
        <nav
          id="mobile-navigation"
          className="mobile-nav-panel absolute left-0 right-0 top-full border-t border-b px-3 py-3 xl:hidden"
          aria-label="Menú móvil"
        >
          <div className="mobile-nav-header mx-auto max-w-7xl">
            <span>Navegación</span>
            <small>Distribuidor autorizado Bajaj</small>
          </div>
          <div className="mobile-nav-grid mx-auto grid max-w-7xl sm:grid-cols-2">
            {NAV_ITEMS.map((item) => {
              const activo = isNavItemActive(item);
              if (item.to) {
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={`mobile-nav-link${activo ? " is-active" : ""}`}
                    aria-current={activo ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                );
              }
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  className={`mobile-nav-link${activo ? " is-active" : ""}`}
                  aria-current={activo ? "page" : undefined}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              className="mobile-nav-link cursor-pointer sm:hidden"
              onClick={() => {
                setIsMobileMenuOpen(false);
                cotizar({ tipo: "consulta" });
              }}
            >
              Evaluar mi crédito
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
