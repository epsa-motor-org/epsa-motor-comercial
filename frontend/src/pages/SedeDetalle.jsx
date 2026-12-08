import { Link, useParams } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { enlaceGoogleMaps } from "../data/mockData";
import { WHATSAPP_NUMERO } from "../lib/config";
import { rutaSede } from "../seo/paginas";
import WhatsAppButton from "../components/WhatsAppButton.HU-013";
import { NotFound } from "./Errores";

export default function SedeDetalle() {
  const { id } = useParams();
  const { sedes, publicos, catalogo } = useApp();
  const sede = sedes.find((item) => item.direccion && rutaSede(item) === `/sedes/${id}`);

  if (!sede && catalogo.estado === "cargando") return <p className="wrap py-16" role="status">Cargando sede…</p>;
  if (!sede) return <NotFound />;

  const telefono = sede.telefono?.replace(/\D/g, "").slice(-9);
  return (
    <div className="wrap max-w-5xl py-12 lg:py-16">
      <nav aria-label="Ruta de navegación" className="mb-7 text-sm">
        <Link to="/sedes" className="underline underline-offset-4">Todas las sedes</Link>
        <span aria-hidden="true"> / </span><span aria-current="page">{sede.nombre}</span>
      </nav>
      <h1 className="titulo">Mototaxis Bajaj Torito en {sede.nombre}</h1>
      <p className="mt-4 max-w-2xl text-slate-600 dark:text-slate-300">
        Visita nuestra sede de {sede.nombre} para comparar modelos Bajaj Torito, consultar disponibilidad y recibir orientación sobre cotización y crédito directo.
      </p>
      <section className="mt-8 rounded-2xl border border-slate-200 p-6 dark:border-white/15" aria-labelledby="datos-sede">
        <h2 id="datos-sede" className="titulo-sm">Dirección y atención</h2>
        <address className="mt-3 space-y-2 not-italic">
          {sede.direccion && <p>{sede.direccion}</p>}
          {sede.horario && <p>{sede.horario}</p>}
          {sede.horarioNota && <p>{sede.horarioNota}</p>}
          <a className="underline underline-offset-4" href={`tel:+51${telefono || WHATSAPP_NUMERO.slice(2)}`}>
            {telefono ? `Llamar a la sede: ${telefono}` : "Llamar a EPSA Motor"}
          </a>
        </address>
        <div className="mt-5 flex flex-wrap gap-3">
          {sede.direccion && <a className="btn btn-primary" href={enlaceGoogleMaps(sede.direccion)} target="_blank" rel="noopener noreferrer">Cómo llegar a {sede.nombre}</a>}
          <WhatsAppButton mensaje={`Hola, me gustaría cotizar un Bajaj Torito en la sede de ${sede.nombre}.`} />
        </div>
      </section>
      <section className="mt-10" aria-labelledby="catalogo-sede">
        <h2 id="catalogo-sede" className="titulo-sm">Modelos para cotizar</h2>
        <p className="mt-3">Consulta existencias y colores con un asesor antes de tu visita.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {publicos.map((m) => <li key={m.id}><Link className="underline underline-offset-4" to={`/modelos/${m.id}`}>{m.nombre}</Link></li>)}
        </ul>
        <Link className="btn btn-secondary mt-5" to="/modelos">Comparar modelos Bajaj Torito</Link>
      </section>
    </div>
  );
}
