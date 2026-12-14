import { Link } from "react-router-dom";
import { EMPRESA } from "../lib/empresa";

const privacidad = [
  ["Quién trata tus datos", <>La responsable es {EMPRESA.razon}, RUC {EMPRESA.ruc}. Puedes escribirnos a <Correo /> o acercarte a {EMPRESA.direccion}. Esta política explica cómo usamos la información que recibimos en el sitio web de EPSA Motor y durante la atención comercial.</>],
  ["Consultas, cotizaciones y citas", "Usamos tu nombre, celular y los datos que compartas sobre la moto, la sede o la visita para atender tu solicitud. Con tu autorización, un asesor podrá contactarte por teléfono o WhatsApp. Registramos la solicitud, la aceptación del aviso y el seguimiento en nuestro registro de interesados. La sede que elijas puede determinar qué vendedor recibe tu consulta. Esta autorización no incluye campañas publicitarias."],
  ["Compras y atención posventa", "Si decides separar o comprar una moto, tratamos los datos de identidad, contacto, operación y pagos necesarios para gestionar el pedido, verificar abonos, coordinar la entrega, emitir comprobantes y atender garantías. Para completar datos de identificación podemos consultar el documento mediante APIS Perú. Solo solicitamos los datos que correspondan a cada gestión."],
  ["Libro de Reclamaciones", "Registramos la identificación, domicilio, contacto, descripción y pedido del consumidor, y los datos de su representante cuando corresponde. Usamos esta información para tramitar la hoja, entregar una copia, responder y cumplir nuestras obligaciones de atención al consumidor. El reclamo no genera una oportunidad de venta."],
  ["Información necesaria y opcional", "Puedes navegar por el catálogo sin identificarte. Los campos obligatorios permiten gestionar el trámite que solicitas. Si faltan, es posible que no podamos registrarlo o responderte. Puedes dejar vacíos los campos opcionales. Evita incluir claves, datos de tarjetas o información sensible en los mensajes."],
  ["Acceso, proveedores y transferencias", "Accede el personal autorizado según sus funciones. Utilizamos proveedores de alojamiento, base de datos y correo para operar el servicio. La base de datos de Supabase está alojada en São Paulo, Brasil. Cuando resulte necesario para la operación o por obligación legal, podemos comunicar datos a entidades financieras que elijas, proveedores de facturación o autoridades competentes. No vendemos tus datos. Al abrir WhatsApp, mapas o redes sociales, también se aplican las políticas de esas plataformas."],
  ["Navegación y conservación", "Usamos almacenamiento del navegador para recordar preferencias como el tema visual. La infraestructura puede registrar datos técnicos de conexión y rendimiento. Conservamos tus consultas mientras dure su atención y seguimiento. Para operaciones comerciales aplicamos los plazos legales de conservación y atención de responsabilidades. Conservamos las hojas de reclamación y sus respuestas al menos dos años. Al terminar la finalidad y los plazos aplicables, corresponde eliminar o anonimizar los datos."],
  ["Cómo ejercer tus derechos", <>Puedes solicitar información, acceso, rectificación, cancelación u oposición y revocar tu consentimiento. Escribe a <Correo /> o presenta tu solicitud en nuestra dirección de atención. Indica tu nombre, un medio para responderte y qué necesitas. Verificaremos tu identidad de forma proporcional. Si necesitas tutela de tus derechos, puedes acudir a la <a href="https://www.gob.pe/anpd" className="underline">Autoridad Nacional de Protección de Datos Personales</a>. Aplican la Ley N.º 29733 y su reglamento aprobado por el D. S. N.º 016-2024-JUS.</>],
];
const terminos = [
  ["Quién te atiende", <>{EMPRESA.razon}, RUC {EMPRESA.ruc}, administra este sitio y atiende en {EMPRESA.direccion}. Aquí puedes explorar modelos Bajaj Torito, comparar opciones, solicitar una cotización y coordinar visitas. Si tienes dudas, escribe a <Correo />.</>],
  ["Catálogo y precios", "Consulta la ficha de cada modelo para identificar la versión, el combustible y el equipamiento incluidos. El precio base de la moto se expresa en soles. Si eliges un techo u otros accesorios con costo adicional, la cotización debe indicarlos por separado. Los descuentos sobre la moto se aplican a su precio base. Antes de pagar, verifica el detalle, el precio final, los cargos y la disponibilidad. Respetamos las ofertas y condiciones publicadas durante su vigencia."],
  ["Cotizaciones y visitas", "Enviar el formulario permite que un asesor atienda tu consulta. La solicitud por sí sola no reserva una unidad ni genera un cobro. Para una cita, coordina con el asesor la fecha, la sede y el horario. Las imágenes pueden mostrar colores o accesorios opcionales. Confirma la configuración que necesitas en la cotización."],
  ["Separación, pagos y entrega", "Antes de separar, revisa el modelo, la identificación de la unidad si ya fue asignada, el techo, el adelanto, el saldo, la sede, el plazo de entrega y las condiciones de cancelación. Verifica los medios de pago con EPSA Motor y conserva tu constancia. Al recibir un abono confirmado lo aplicamos al saldo de tu operación. Los trabajos de instalación o traslado se coordinan según lo pactado. El resumen comercial no sustituye la boleta o factura electrónica."],
  ["Financiamiento y simulaciones", "Si solicitas crédito, la entidad financiera evalúa tu solicitud y comunica sus condiciones. Solicitar una cotización no garantiza la aprobación. Revisa las cuotas y el costo total antes de contratar. Los cálculos de rentabilidad dependen de los datos ingresados, las rutas, el consumo y otros gastos. Tus resultados pueden variar."],
  ["Garantías y atención", <>Si tienes un inconveniente con la unidad, el equipamiento o la atención, comunícate con nosotros o acude a una de las <Link className="underline" to="/sedes">sedes</Link>. Puedes presentar un reclamo o una queja directamente en el <Link className="underline" to="/libro-de-reclamaciones">Libro de Reclamaciones</Link>. Se mantienen tus garantías y derechos conforme al Código de Protección y Defensa del Consumidor.</>],
  ["Uso del sitio y cambios", <>Utiliza información veraz y evita proporcionar datos de terceros sin autorización. Las marcas, imágenes y materiales pertenecen a sus respectivos titulares. Consulta la <Link className="underline" to="/politica-de-privacidad">Política de privacidad</Link> para conocer cómo tratamos tus datos. Publicaremos aquí las actualizaciones de estas condiciones. Los cambios no alteran los acuerdos ya celebrados.</>],
];

function Correo() {
  return <a href={"mailto:" + EMPRESA.correo} className="break-all font-semibold underline underline-offset-4">{EMPRESA.correo}</a>;
}

export function CabeceraLegal({ titulo, children }) {
  return <header className="bg-marino text-white">
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-10 sm:py-14">
      <div className="mb-5 flex items-center gap-3 text-[12px] font-semibold uppercase tracking-widest text-white/80"><span className="h-0.5 w-8 bg-acento"/>EPSA Motor Perú</div>
      <h1 className="font-display text-[2.55rem] font-bold uppercase leading-none tracking-tight sm:text-6xl">{titulo}</h1>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/85">{children}</p>
    </div>
  </header>;
}

export default function Legal({ privada = false }) {
  const temas = privada ? privacidad : terminos;
  return <>
    <CabeceraLegal titulo={privada ? "Política de privacidad" : "Términos y condiciones"}>
      {privada ? "Conoce qué datos nos proporcionas, para qué los usamos y cómo ejercer tus derechos." : "Información para cotizar, separar y comprar tu mototaxi en EPSA Motor."}
    </CabeceraLegal>
    <div className="mx-auto grid max-w-6xl items-start gap-8 px-5 py-10 sm:px-10 lg:grid-cols-[17rem_1fr] lg:gap-16">
      <nav aria-label="Contenido de esta página" className="rounded-xl bg-slate-50 p-5 text-sm lg:sticky lg:top-24 dark:bg-white/5">
        <h2 className="mb-3 font-bold">En esta página</h2>
        {temas.map(([titulo],i) => <a key={titulo} className="flex gap-3 py-2 hover:underline" href={"#tema-"+i}><span className="text-acento dark:text-red-300">{String(i+1).padStart(2,"0")}</span>{titulo}</a>)}
      </nav>
      <article className="min-w-0 divide-y divide-slate-200 dark:divide-white/15">
        <p className="pb-5 text-sm text-slate-500 dark:text-slate-300">Última actualización · 13 de diciembre de 2026</p>
        {temas.map(([titulo,contenido],i) => <section data-no-reveal="true" key={titulo} id={"tema-"+i} className="scroll-mt-24 py-7">
          <h2 className="mb-3 text-xl font-bold">{titulo}</h2><p className="leading-7 text-slate-700 dark:text-slate-200">{contenido}</p>
        </section>)}
      </article>
    </div>
  </>;
}
