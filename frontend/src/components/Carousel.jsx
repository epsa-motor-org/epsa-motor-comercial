// Carrusel de modelos (inicio)
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ModeloImg from "./ModeloImg";
import VideoFondo from "./VideoFondo";
import { formatoSoles } from "../data/mockData";

export default function Carousel({ slides, onCotizar }) {
  const [i, setI] = useState(0);
  const [visible, setVisible] = useState(0);
  const [pausa, setPausa] = useState(false);
  const n = slides.length;
  const toque = useRef(null);
  const reanudar = useRef(null);
  const reducido = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Avance automático
  useEffect(() => {
    if (pausa || reducido || n < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [pausa, reducido, n]);
  useEffect(() => { const t = setTimeout(() => setVisible(i), 450); return () => clearTimeout(t); }, [i]);
  useEffect(() => () => clearTimeout(reanudar.current), []);

  const ir = (k) => { setI((k + n) % n); setVisible((k + n) % n); };
  const pausarPorToque = () => { setPausa(true); clearTimeout(reanudar.current); reanudar.current = setTimeout(() => setPausa(false), 10000); };

  return (
    <section aria-roledescription="carrusel" aria-label="Modelos destacados" className="relative overflow-hidden bg-marino text-white"
      onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)} onFocus={() => setPausa(true)} onBlur={() => setPausa(false)}
      onTouchStart={(e) => { pausarPorToque(); toque.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (toque.current == null) return; const d = e.changedTouches[0].clientX - toque.current; if (Math.abs(d) > 50) ir(i + (d < 0 ? 1 : -1)); toque.current = null; }}>
      <VideoFondo opacidad="opacity-60" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-marino via-marino/80 to-marino/10" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-marino to-transparent" aria-hidden="true" />

      <div className="relative grid lg:min-h-[580px]">
        {/* Diapositivas */}
        {slides.map((s, idx) => {
          const m = s.modelo;
          if (!m) return null;
          const activo = idx === i;
          const clicable = activo && idx === visible;
          return (
            <div key={s.modeloId} aria-hidden={!activo} data-modelo={m.id} className={`col-start-1 row-start-1 transition-opacity duration-500 ${activo ? "opacity-100" : "opacity-0"} ${clicable ? "" : "pointer-events-none"}`}>
              <div className="wrap grid h-full items-center gap-3 pb-14 pt-4 sm:gap-6 sm:px-20 sm:pb-20 sm:pt-10 lg:grid-cols-[1fr_1.1fr] lg:px-24 lg:pb-16">
                <div className={`order-2 min-w-0 lg:order-1 ${activo ? "animate-[subir_.7s_ease_both]" : ""}`}>
                  <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.13em] text-white/85 ring-1 ring-white/15 backdrop-blur-sm sm:text-[12.5px]">
                    <span className="h-1.5 w-1.5 rounded-full bg-acento" />{s.etiqueta || m.familia} · Rinde más, gasta menos
                  </p>
                  {activo ? (
                    <h1 className="mt-2.5 font-display text-[2.3rem] font-bold uppercase leading-[0.9] tracking-tight min-[380px]:text-[2.7rem] sm:mt-3 sm:text-[4.3rem] lg:text-[5.2rem]">{m.nombre}</h1>
                  ) : (
                    <h2 className="mt-2.5 font-display text-[2.3rem] font-bold uppercase leading-[0.9] tracking-tight min-[380px]:text-[2.7rem] sm:mt-3 sm:text-[4.3rem] lg:text-[5.2rem]">{m.nombre}</h2>
                  )}
                  <p className="mt-2 max-w-md text-[14.5px] leading-snug text-white/80 sm:mt-4 sm:text-[17px] sm:leading-relaxed">{s.texto}</p>
                  <div className="mt-3.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:mt-6">
                    <span className="text-[13px] text-white/65">Desde</span>
                    <span className="cifra font-display text-[2rem] font-bold leading-none sm:text-[2.5rem]">{formatoSoles(m.precioDesde)}</span>
                    <span className="text-[12px] text-white/55">sin techo · Crédito directo con DNI</span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2.5 sm:mt-7 sm:gap-3">
                    <button type="button" tabIndex={clicable ? 0 : -1} onClick={() => { setPausa(true); onCotizar?.(m.id); }} className="btn btn-acento flex-1 shadow-lg shadow-acento/30 sm:flex-none">Cotizar ahora</button>
                    <Link to={`/modelos/${m.id}`} tabIndex={clicable ? 0 : -1} className="btn flex-1 bg-white text-marino hover:bg-white/90 sm:flex-none">Ver modelo</Link>
                  </div>
                </div>
                <div className="order-1 flex items-end justify-center lg:order-2">
                  <div className={`relative w-full max-w-[640px] ${activo ? "animate-[entrar_.8s_cubic-bezier(.2,.8,.2,1)_both]" : ""}`}>
                    <div className="absolute inset-x-[12%] bottom-[5%] h-[12%] rounded-[50%] bg-black/45 blur-2xl" />
                    <ModeloImg modelo={m} className="relative mx-auto max-h-[190px] w-full object-contain drop-shadow-[0_30px_40px_rgba(0,0,0,.35)] min-[380px]:max-h-[220px] sm:max-h-[330px] lg:max-h-[430px]" />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Flechas a los costados */}
      {n > 1 && <>
        <button onClick={() => ir(i - 1)} aria-label="Modelo anterior" className="absolute left-2 top-[8.5rem] z-10 grid h-11 w-11 sm:top-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25 sm:left-4 sm:h-14 sm:w-14 lg:left-6" data-carrusel-anterior>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <button onClick={() => ir(i + 1)} aria-label="Modelo siguiente" className="absolute right-2 top-[8.5rem] z-10 grid h-11 w-11 sm:top-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25 sm:right-4 sm:h-14 sm:w-14 lg:right-6" data-carrusel-siguiente>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
        </button>
      </>}

      {/* Avance de cada diapositiva */}
      <div className="absolute inset-x-0 bottom-5 sm:bottom-6">
        <div className="wrap flex items-center justify-center gap-2 lg:justify-start">
          {slides.map((s, idx) => (
            <button key={s.modeloId} onClick={() => ir(idx)} aria-label={`Ver ${s.modelo?.nombre}`} aria-current={idx === i}
              className={`relative h-1.5 overflow-hidden rounded-full transition-all ${idx === i ? "w-12 bg-white/30" : "w-5 bg-white/30 hover:bg-white/60"}`}>
              {idx === i && <span key={`${i}-${pausa}`} className={`absolute inset-y-0 left-0 rounded-full bg-white ${pausa || reducido ? "w-full" : "animate-[progreso_6s_linear_both]"}`} />}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
