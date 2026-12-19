// Fuente única de verdad para contenido SEO/GEO y marcado estructurado (FAQPage, MotorcycleDealer, Article).
// Mantener el HTML visible y el JSON-LD sincronizados garantiza cumplimiento con las políticas de Google y citabilidad en motores de IA.

export const EMPRESA_INFO = {
  nombre: "EPSA Motor",
  razonSocial: "Inversiones EPSA Motor S.A.C.",
  ruc: "20555595469",
  autorizacion: "Distribuidor oficial autorizado de motocars Bajaj Torito a través de Crosland Perú S.A.C.",
  experiencia: "+12 años en el mercado",
  telefono: "+51907721481",
  telefonoVisible: "+51 907 721 481",
  correo: "inversionesepsamotor@gmail.com",
  horarioDefault: "Lunes a Sábado de 9:00 AM a 5:00 PM",
  redes: [
    "https://www.facebook.com/epsamotorperu/",
    "https://www.instagram.com/toritobajajepsamotor/",
  ],
  areaCobertura: [
    "Comas",
    "Puente Piedra",
    "Ventanilla",
    "Carabayllo",
    "Los Olivos",
    "Independencia",
    "San Martín de Porres",
    "Ancón",
    "Santa Rosa",
    "Mi Perú",
    "Callao",
  ],
};

// Preguntas frecuentes principales (Home + JSON-LD FAQPage)
export const FAQS_INICIO = [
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

// Preguntas frecuentes de la página /sedes (HTML + JSON-LD FAQPage)
export const FAQS_SEDES = [
  {
    question: "¿Qué opciones de crédito tienen?",
    answer: "Crédito directo EPSA Motor (6 a 24 meses, sin revisar Infocorp; requiere casa propia o aval con título/partida, DNI, recibo de luz o agua y visita de verificación) y financiamiento con Lima Bike (desde 24 meses, aplica en casa propia o alquilada para mototaxistas afiliados).",
  },
  {
    question: "¿Puedo avisar antes de ir?",
    answer: "Sí. Escríbenos por WhatsApp y un asesor te espera con el modelo que te interesa.",
  },
  {
    question: "¿Cuánto demora la entrega?",
    answer: "Depende del modelo, del color y del techo elegido. Tu asesor te confirma la fecha al cerrar la compra.",
  },
  {
    question: "¿Me ayudan con la placa y la tarjeta de propiedad?",
    answer: "Sí. Gestionamos ante Sunarp la placa y la tarjeta de propiedad con la compra de tu Torito nuevo.",
  },
];

// Preguntas frecuentes de /credito-directo (HTML + JSON-LD FAQPage)
export const FAQS_CREDITO = [
  {
    question: "¿EPSA Motor revisa Infocorp para el crédito directo?",
    answer: "No. El crédito directo EPSA Motor (de 6 a 24 meses) se evalúa directamente con tus documentos de respaldo (DNI vigente, recibo de servicios y casa propia o aval con casa propia) y verificación domiciliaria, sin depender de historial en Infocorp.",
  },
  {
    question: "¿Puedo financiar mi Torito Bajaj si vivo en casa alquilada?",
    answer: "Sí. Tienes dos alternativas: presentar un aval con casa propia para acceder al crédito directo EPSA Motor, o postular al financiamiento con nuestra financiera aliada Lima Bike (desde 24 meses con inicial baja), disponible para mototaxistas afiliados incluso en vivienda alquilada.",
  },
  {
    question: "¿Qué documentos necesito llevar a la sede para evaluar mi crédito?",
    answer: "Para crédito directo EPSA Motor necesitas tu DNI vigente, un recibo de luz o agua reciente y el título o partida registral de tu casa propia (o la de tu aval). Para Lima Bike, DNI vigente, recibo de servicios y constancia de mototaxista afiliado.",
  },
  {
    question: "¿En cuántos meses se puede pagar un mototaxi Torito a crédito?",
    answer: "Con el crédito directo EPSA Motor puedes elegir plazos entre 6 y 24 meses. Con la financiera aliada Lima Bike los plazos van desde 24 meses en adelante según evaluación.",
  },
  {
    question: "¿El financiamiento incluye el techo y el trámite de placa SUNARP?",
    answer: "El trámite de placa y tarjeta de propiedad ante SUNARP viene incluido gratis con tu unidad nueva. El techo (lona, fibra clásico, equipado o deportivo) se elige al cotizar y puede sumarse a la inversión total de tu unidad.",
  },
  {
    question: "¿En qué sedes puedo solicitar la evaluación de crédito?",
    answer: "Puedes iniciar tu pre-evaluación por WhatsApp o en la web y completarla presencialmente en cualquiera de nuestras 3 sedes autorizadas: Comas (Av. 22 de Agosto 852), Puente Piedra (Asoc. de Viv. Los Rosales Mz. C, Lote 9) o Ventanilla (Av. José Olaya Balandra Mz. Z, Lote 9).",
  },
];

// Enriquecimiento hiperlocal para /sedes/comas, /sedes/puente-piedra y /sedes/ventanilla
export const DETALLE_SEDES = {
  comas: {
    etiqueta: "Sede Principal · Lima Norte",
    mapsQuery: "TORITO BAJAJ EPSA MOTOR - SEDE COMAS",
    region: "Lima",
    codigoPostal: "15312",
    foto: "/images/epsa/branches/sede-comas.webp",
    fotoOg: "/images/epsa/branches/sede-comas-og.jpg",
    fotoAlt: "Fachada de la sede principal EPSA Motor Bajaj en Av. 22 de Agosto 852, Comas, Lima",
    fotoAncho: 1344,
    fotoAlto: 756,
    distritosAtendidos: ["Comas", "Carabayllo", "Independencia", "Los Olivos", "San Martín de Porres"],
    resumenLocal: "Nuestra sede principal en Comas, ubicada en Av. 22 de Agosto 852, atiende a conductores y emprendedores de todo Lima Norte. Aquí puedes ver en persona la línea Bajaj Torito 4V, 2T y Crom Plus, comparar opciones de techo y evaluar tu crédito directo en una sola visita.",
    comoLlegar: "Ubicada sobre la Av. 22 de Agosto en Comas, con acceso rápido desde la Av. Universitaria y la Av. Túpac Amaru. Ideal si vienes desde Carabayllo, Independencia, Los Olivos o San Martín de Porres.",
    servicios: [
      "Exhibición y comparación de modelos Bajaj Torito 4V, 250, Maxima, 2T UG y Crom Plus",
      "Evaluación presencial de Crédito Directo EPSA Motor (6 a 24 meses, sin Infocorp) y financiamiento Lima Bike",
      "Elección de color y configuración de techo (lona, fibra clásico, equipado o fibra deportivo)",
      "Gestión gratuita de placa y tarjeta de propiedad ante SUNARP con tu unidad nueva",
    ],
    faqs: [
      {
        question: "¿Dónde está ubicada la sede EPSA Motor en Comas y cuál es el horario?",
        answer: "La sede Comas está en Av. 22 de Agosto 852, Comas, Lima. Atendemos de lunes a sábado de 9:00 AM a 5:00 PM.",
      },
      {
        question: "¿Puedo evaluar mi crédito directo el mismo día en la sede Comas?",
        answer: "Sí. Lleva tu DNI vigente, recibo de luz o agua y partida o título de propiedad de tu vivienda (o de tu aval) para iniciar la evaluación directa con un asesor en tienda.",
      },
      {
        question: "¿Atienden a clientes de Carabayllo, Los Olivos o Independencia en Comas?",
        answer: "Sí. La sede Comas es nuestro punto principal para conductores de Comas, Carabayllo, Independencia, Los Olivos y San Martín de Porres.",
      },
    ],
  },
  "puente-piedra": {
    etiqueta: "Sede Lima Norte · Panamericana Norte",
    mapsQuery: "TORITO BAJAJ EPSA MOTOR - SEDE PUENTE PIEDRA",
    region: "Lima",
    codigoPostal: "15118",
    foto: "/images/epsa/branches/sede-puente-piedra-referencial.webp?v=2",
    fotoAlt: "Showroom referencial de EPSA Motor Sede Puente Piedra con mototaxis Bajaj Torito",
    fotoAncho: 1344,
    fotoAlto: 756,
    distritosAtendidos: ["Puente Piedra", "Ancón", "Santa Rosa", "Carabayllo", "Ventanilla Norte"],
    resumenLocal: "Nuestra sede en Puente Piedra (Asoc. de Viv. Los Rosales, Mz. C, Lote 9) acerca el catálogo oficial Bajaj Torito a conductores de Puente Piedra, Ancón, Santa Rosa y Carabayllo. Recibe cotización transparente al contado o en cuotas y revisa las versiones a GLP, GNV y gasolina ideales para rutas exigentes.",
    comoLlegar: "Fácil acceso por el eje de la Panamericana Norte en Puente Piedra, a pocos minutos de los principales paraderos de transporte del distrito y de rutas hacia Ancón, Santa Rosa y Carabayllo.",
    servicios: [
      "Asesoría personalizada para elegir entre modelos 4V GLP/GNV, Torito 250 con aro 10 y línea 2T",
      "Simulación y trámite de Crédito Directo EPSA Motor (sin revisar Infocorp) y alternativa Lima Bike",
      "Instalación de techo a medida antes de la entrega de tu mototaxi nuevo",
      "Trámite de placa y tarjeta de propiedad SUNARP incluido gratis con tu compra",
    ],
    faqs: [
      {
        question: "¿Cuál es la dirección de EPSA Motor en Puente Piedra?",
        answer: "Estamos en Asoc. de Viv. Los Rosales, Mz. C, Lote 9, Puente Piedra, Lima, atendiendo de lunes a sábado de 9:00 AM a 5:00 PM.",
      },
      {
        question: "¿Qué modelos Torito recomiendan para las rutas con pendientes en Puente Piedra y Ancón?",
        answer: "Para rutas con pendientes o jornadas largas recomendamos el Torito 4V GLP (10.33 HP y 18 Nm de torque), el Torito 250 4V GLP con llantas aro 10 y doble suspensión delantera, o el Torito 4V GSL (20 Nm).",
      },
      {
        question: "¿Puedo reservar una visita en la sede Puente Piedra por WhatsApp?",
        answer: "Sí. Escríbenos al +51 907 721 481 indicando el modelo que deseas ver para confirmarte stock y colores disponibles antes de ir.",
      },
    ],
  },
  ventanilla: {
    etiqueta: "Sede Callao · Ventanilla y Mi Perú",
    mapsQuery: "TORITO BAJAJ EPSA MOTOR - SEDE VENTANILLA",
    region: "Callao",
    codigoPostal: "07066",
    foto: "/images/epsa/branches/sede-ventanilla-referencial.webp?v=2",
    fotoAlt: "Showroom referencial de EPSA Motor Sede Ventanilla en Callao con mototaxis Bajaj Torito",
    fotoAncho: 1344,
    fotoAlto: 756,
    distritosAtendidos: ["Ventanilla", "Mi Perú", "Callao", "Pachacútec", "Oquendo"],
    resumenLocal: "Nuestra sede de Ventanilla, en Av. José Olaya Balandra Mz. Z, Lote 9, atiende directamente a mototaxistas y emprendedores de Ventanilla, Mi Perú, Pachacútec y todo el Callao. Ven a conocer las unidades Bajaj Torito nuevas con garantía oficial de Crosland Perú y trámite SUNARP gratuito.",
    comoLlegar: "Ubicada en Av. José Olaya Balandra Mz. Z, Lote 9, Ventanilla (Callao), con acceso directo desde la Av. Néstor Gambetta y rutas internas de Ventanilla, Mi Perú y Pachacútec.",
    servicios: [
      "Venta de motocars Bajaj Torito nuevos (GLP, GNV y Gasolina) con garantía oficial de fábrica",
      "Evaluación directa de crédito de 6 a 24 meses (sin Infocorp) y financiamiento Lima Bike para afiliados",
      "Comparación en vivo de precios con techo de lona, fibra clásico, equipado o deportivo",
      "Gestión gratuita de placa y tarjeta de propiedad SUNARP con la compra de tu unidad",
    ],
    faqs: [
      {
        question: "¿Dónde queda la tienda EPSA Motor en Ventanilla y en qué horario atienden?",
        answer: "Nuestra sede Ventanilla está en Av. José Olaya Balandra Mz. Z, Lote 9, Ventanilla 07066 (Callao). El horario de atención es de lunes a sábado de 9:00 AM a 5:00 PM.",
      },
      {
        question: "¿Puedo comprar una mototaxi Torito a crédito si trabajo en Mi Perú o Pachacútec?",
        answer: "Sí. Atendemos a conductores de Ventanilla, Mi Perú, Pachacútec y todo el Callao tanto con Crédito Directo EPSA Motor como con financiamiento aliado Lima Bike.",
      },
      {
        question: "¿Entregan la mototaxi con placa y tarjeta de propiedad en Ventanilla?",
        answer: "Sí. Toda compra de unidad nueva en EPSA Motor incluye gratis el trámite de inscripción de placa y tarjeta de propiedad ante SUNARP.",
      },
    ],
  },
};

// Contexto propio de EPSA Motor para diferenciar cada ficha de producto frente al texto del fabricante (torito.pe)
export function contextoLocalModelo(modelo) {
  const combustible = (modelo?.combustible || "Gasolina").toUpperCase();
  const es4v = /4v|250|maxima/i.test(modelo?.nombre || "") || /4 válvulas/i.test(modelo?.familia || "");
  const es2t = /2t/i.test(modelo?.nombre || "") || /2 tiempos/i.test(modelo?.familia || "");
  const esAro10 = /250|maxima/i.test(modelo?.nombre || "");

  const perfilRuta = esAro10
    ? "Rutas con pistas irregulares, pendientes exigentes o jornadas intensivas con carga y pasajeros en Comas, Puente Piedra, Ancón, Ventanilla y Mi Perú."
    : es4v
      ? "Jornadas completas de trabajo diario (8 a 12 horas) en Lima Norte y Callao donde buscas más respuesta en subidas, menor vibración y tecnología 4 válvulas."
      : es2t
        ? "Emprendedores que buscan la menor inversión inicial, agilidad en trayectos urbanos cortos y mantenimiento mecánico muy económico."
        : "Trabajo continuo de pasajeros en zonas urbanas de Comas, Los Olivos, Puente Piedra y Ventanilla buscando equilibrio entre precio y rendimiento.";

  const notaCombustible = combustible === "GNV"
    ? "El gas natural (GNV) ofrece el mayor ahorro por kilómetro (~60% frente a gasolina), ideal si recorres más de 100 km diarios y tienes estación GNV en tu ruta."
    : combustible === "GLP"
      ? "El sistema GLP ahorra aproximadamente 40% diario frente a la gasolina, con excelente autonomía y amplia disponibilidad de grifos en todo Lima Norte y Callao."
      : "La versión a gasolina mantiene el precio de entrada más competitivo y la máxima respuesta de torque, práctica en zonas donde el abastecimiento de gas queda más lejos.";

  return {
    perfilRuta,
    notaCombustible,
    garantia: "Unidad 100% nueva distribuida por Inversiones EPSA Motor S.A.C. (RUC 20555595469), distribuidor autorizado por Crosland Perú S.A.C., con garantía oficial Bajaj.",
    tramites: "Incluye trámite gratuito de placa y tarjeta de propiedad ante SUNARP y opciones de Crédito Directo (6 a 24 meses, sin Infocorp) o financiamiento Lima Bike.",
  };
}

// Guías prácticas y comparativas diseñadas para posicionar en Google y ser citadas por IAs (GEO)
export const GUIAS_SEO = [
  {
    slug: "torito-4v-glp-vs-gnv-vs-gasolina",
    categoria: "Comparativa de combustible",
    imagen: "/images/epsa/finder-combustible-glp-v2.webp?v=2",
    imagenAlt: "Mototaxi Bajaj Torito 4V cargando combustible GLP en estación de Lima",
    titulo: "Torito 4V GLP vs GNV vs Gasolina: ¿cuál conviene más en Lima en 2026?",
    metaTitle: "Torito 4V GLP vs GNV vs Gasolina en Lima: comparativa | EPSA Motor",
    metaDescription: "Compara potencia, torque, tanques y ahorro diario del Bajaj Torito 4V GLP, GNV y Gasolina. Descubre cuál rinde más en Lima Norte y Callao.",
    fechaActualizacion: "2026-12-15",
    tiempoLectura: "5 min",
    respuestaRapida: "Si recorres más de 100 km diarios y tienes grifo GNV cerca de tu paradero, el Torito 4V GNV genera el mayor ahorro (~60% menos en combustible). Si prefieres máxima autonomía y recarga en cualquier punto de Lima Norte o Callao, el Torito 4V GLP (~40% de ahorro y 18 Nm de torque) es el más equilibrado. El Torito 4V GSL entrega el mayor torque (20 Nm) y potencia (10.73 HP) para pendientes fuertes.",
    tabla: {
      titulo: "Comparativa técnica de la línea Bajaj Torito 4V (236.2 cc)",
      columnas: ["Especificación", "Torito 4V GLP", "Torito 4V GNV", "Torito 4V GSL"],
      filas: [
        ["Motor y cilindrada", "4T, 4 válvulas · 236.2 cc", "4T, 4 válvulas · 236.2 cc", "4T, 4 válvulas · 236.2 cc"],
        ["Potencia máxima", "10.33 HP", "9.79 HP", "10.73 HP"],
        ["Torque máximo", "18 Nm", "16.5 Nm", "20 Nm"],
        ["Tanque de combustible", "20.6 L GLP + 3 L gasolina", "Cilindro GNV + 3 L gasolina", "8 L gasolina"],
        ["Ahorro estimado vs gasolina", "~40% diario", "~60% diario", "Base de referencia"],
        ["Tecnología 4V", "Encendido ISG, retroceso en manubrio, triple filtrado", "Encendido ISG, retroceso en manubrio, triple filtrado", "Encendido ISG, retroceso en manubrio, triple filtrado"],
        ["Ideal para", "Equilibrio fuerza + ahorro en todo Lima Norte/Callao", "Jornadas largas (+100 km/día) con grifo GNV cercano", "Rutas con pendientes fuertes o sin grifo de gas cerca"],
      ],
    },
    secciones: [
      {
        titulo: "1. Cuándo elegir el Torito 4V GLP",
        imagen: "/images/epsa/finder-combustible-glp-v2.webp?v=2",
        imagenAlt: "Abastecimiento de GLP en un mototaxi Bajaj Torito 4V en Lima",
        modeloId: "torito-4v-glp",
        parrafos: [
          "El Torito 4V GLP es el modelo más solicitado en nuestras sedes de Comas, Puente Piedra y Ventanilla porque combina 10.33 HP y 18 Nm de torque con un ahorro cercano al 40% diario en combustible.",
          "Su sistema dual (tanque de 20.6 L de GLP más respaldo de 3 L de gasolina) te da tranquilidad en cualquier distrito sin depender de pocos puntos de abastecimiento.",
        ],
      },
      {
        titulo: "2. Cuándo elegir el Torito 4V GNV",
        imagen: "/images/epsa/finder-combustible-gnv.webp?v=2",
        imagenAlt: "Mototaxi Bajaj Torito 4V abasteciendo gas natural vehicular GNV",
        modeloId: "torito-4v-gnv",
        parrafos: [
          "El gas natural vehicular (GNV) ofrece el costo por kilómetro más bajo del mercado peruano (aproximadamente 60% de ahorro frente a gasolina). Para conductores que superan los 100 a 140 km por jornada, esa diferencia ayuda a cubrir gran parte de la cuota mensual.",
          "Antes de decidirte por GNV, verifica que exista un grifo GNV en tu ruta diaria en Comas, Los Olivos, Puente Piedra o Callao para no perder tiempo en recargas.",
        ],
      },
      {
        titulo: "3. Cuándo elegir el Torito 4V a Gasolina (GSL)",
        imagen: "/images/epsa/finder-combustible-gasolina.webp?v=2",
        imagenAlt: "Mototaxi Bajaj Torito 4V a gasolina listo para rutas con pendientes",
        modeloId: "torito-4v-gsl",
        parrafos: [
          "Con 10.73 HP y 20 Nm de torque, el Torito 4V GSL ofrece la respuesta más contundente al arrancar con pasajeros en subidas pronunciadas.",
          "Es la alternativa práctica si trabajas en zonas con cerros o rutas donde el abastecimiento de GLP/GNV queda alejado de tu paradero.",
        ],
      },
    ],
    modelosRelacionados: ["torito-4v-glp", "torito-4v-gnv", "torito-4v-gsl"],
    faqs: [
      {
        question: "¿Cuánto ahorra al mes un Torito 4V GLP o GNV frente a gasolina?",
        answer: "En una jornada promedio de 120 km diarios (26 días al mes), el GLP ahorra alrededor de 40% en combustible y el GNV hasta 60%, dependiendo del precio vigente por litro o metro cúbico en tu zona.",
      },
      {
        question: "¿El Torito 4V GLP y GNV pierden mucha fuerza en subidas?",
        answer: "Gracias al motor de 4 válvulas de 236.2 cc, el Torito 4V GLP mantiene 18 Nm de torque y el GNV 16.5 Nm, ofreciendo muy buena respuesta en pendientes urbanas frente a motores de generaciones anteriores.",
      },
    ],
  },
  {
    slug: "torito-4v-vs-2t-vs-crom-plus",
    categoria: "Guía de compra",
    imagen: "/images/epsa/guia-familias-torito.webp?v=2",
    imagenAlt: "Comparativa visual de las familias Bajaj Torito 4V, Crom Plus y 2T en exhibición EPSA Motor",
    titulo: "Torito 4V vs Torito 2T vs Crom Plus: diferencias y cuál elegir",
    metaTitle: "Torito 4V vs Torito 2T vs Crom Plus: diferencias | EPSA Motor",
    metaDescription: "Compara las 3 familias Bajaj Torito disponibles en Perú: 4 Válvulas (236.2 cc), Crom Plus (198.88 cc) y 2 Tiempos (145.45 cc).",
    fechaActualizacion: "2026-12-15",
    tiempoLectura: "5 min",
    respuestaRapida: "El Torito 2T (145.45 cc) es el de menor inversión inicial y mantenimiento más sencillo para empezar a trabajar. El Crom Plus (198.88 cc, 4 tiempos) ofrece un punto medio probado en GLP, GNV y gasolina. La nueva línea Torito 4V (236.2 cc) y Torito 250/Maxima ofrece la mayor potencia (hasta 11.06 HP), torque (hasta 20 Nm), menor vibración y tecnología moderna (encendido ISG y retroceso en manubrio).",
    tabla: {
      titulo: "Diferencias clave entre las familias Bajaj Torito",
      columnas: ["Característica", "Línea 2 Tiempos (2T UG)", "Línea Crom Plus (4T)", "Línea 4 Válvulas (4V / 250 / Maxima)"],
      filas: [
        ["Cilindrada", "145.45 cc", "198.88 cc", "236.2 cc"],
        ["Potencia", "8.44 – 8.58 HP", "8.78 – 10.19 HP", "9.79 – 11.06 HP"],
        ["Torque", "15 – 17 Nm", "14.5 – 17.1 Nm", "16.5 – 20 Nm"],
        ["Combustibles", "Gasolina y GLP", "Gasolina, GLP y GNV", "Gasolina, GLP y GNV"],
        ["Llantas disponibles", "Aro 8\"", "Aro 8\"", "Aro 8\" (4V) y Aro 10\" (250 / Maxima)"],
        ["Perfil ideal", "Menor inversión inicial y tramos cortos", "Trabajo diario equilibrado", "Jornadas largas, subidas, confort y mayor valor de reventa"],
      ],
    },
    secciones: [
      {
        titulo: "1. Línea 2 Tiempos (Torito 2T UG GSL y GLP)",
        imagen: "/images/epsa/finder-prioridad-inversion.webp",
        imagenAlt: "Mototaxi Bajaj Torito 2 tiempos económico para iniciar negocio",
        modeloId: "torito-2t-ug-glp",
        parrafos: [
          "Si buscas arrancar tu propio negocio de mototaxi con la inversión más accesible del catálogo oficial Bajaj, los modelos 2T UG son ligeros (325 a 340 kg), ágiles en calles angostas y muy fáciles de mantener.",
        ],
      },
      {
        titulo: "2. Línea Crom Plus (4 Tiempos · 198.88 cc)",
        imagen: "/images/epsa/finder-pasajeros.webp",
        imagenAlt: "Mototaxi Bajaj Torito Crom Plus 4 tiempos trabajando en transporte de pasajeros",
        modeloId: "torito-crom-plus-glp",
        parrafos: [
          "La serie Crom Plus sigue siendo una alternativa sólida de 4 tiempos con refrigeración forzada por aire y aceite, disponible en Gasolina, GLP y GNV, ideal para quienes buscan un precio intermedio con economía diaria comprobada.",
        ],
      },
      {
        titulo: "3. Nueva generación 4 Válvulas (Torito 4V, Torito 250 4V y Maxima 4V)",
        imagen: "/images/epsa/finder-prioridad-potencia.webp",
        imagenAlt: "Mototaxi Bajaj Torito 4V de 236.2 cc con mayor potencia y torque para subidas",
        modeloId: "torito-250-4v-glp",
        parrafos: [
          "Incorpora motor de 236.2 cc de 4 válvulas, encendido instantáneo ISG, retroceso directo en el manubrio y triple filtrado de aceite. Además, el Torito 250 4V GLP suma llantas aro 10 y doble suspensión delantera para pistas exigentes, y el Torito Maxima 4V GLP entrega 11.06 HP para mayor exigencia de carga y pasajeros.",
        ],
      },
    ],
    modelosRelacionados: ["torito-4v-glp", "torito-250-4v-glp", "torito-crom-plus-glp", "torito-2t-ug-glp"],
    faqs: [
      {
        question: "¿Qué ventaja tiene el Torito 250 4V frente al Torito 4V estándar?",
        answer: "El Torito 250 4V GLP mantiene el motor 4 válvulas de 236.2 cc (10.33 HP y 18 Nm), pero agrega llantas aro 10 sin cámara, doble suspensión delantera y transmisión CV-Shaft para mayor estabilidad en pistas con baches o pendientes.",
      },
      {
        question: "¿Conviene invertir un poco más en un 4V frente a un 2T?",
        answer: "Si trabajas turnos largos todos los días o llevas pasajeros en zonas con pendientes, el menor consumo y desgaste del motor 4T de 4 válvulas compensa rápidamente la diferencia inicial.",
      },
    ],
  },
  {
    slug: "precio-mototaxi-bajaj-torito-peru",
    categoria: "Precios y presupuesto",
    imagen: "/images/epsa/guia-precios-techos.webp?v=2",
    imagenAlt: "Comparativa de Bajaj Torito con techo clásico de fibra y techo deportivo con escotilla abierta",
    mostrarGaleriaTechos: true,
    titulo: "¿Cuánto cuesta un mototaxi Bajaj Torito en Perú? Precios, techos y cuotas",
    metaTitle: "Precio de mototaxi Bajaj Torito en Perú 2026: modelos y techos | EPSA Motor",
    metaDescription: "Conoce el precio referencial de los mototaxis Bajaj Torito 2T, Crom Plus, 4V y 250 en Lima Norte y Callao, cuánto suma el techo y qué trámites vienen gratis.",
    fechaActualizacion: "2026-12-15",
    tiempoLectura: "4 min",
    respuestaRapida: "En EPSA Motor (Lima Norte y Callao), el precio referencial de un mototaxi Bajaj Torito nuevo sin techo parte desde la línea 2T UG a gasolina (alrededor de S/ 11,699) hasta los modelos 4V, 250 y Maxima a GLP/GNV (entre S/ 17,199 y S/ 18,335 según versión). A ese valor se suma únicamente el techo que elijas (lona o fibra), porque el trámite de placa y tarjeta de propiedad SUNARP viene incluido gratis.",
    tabla: {
      titulo: "Estructura real del presupuesto al comprar tu Torito nuevo",
      columnas: ["Concepto", "Cómo funciona en EPSA Motor"],
      filas: [
        ["Precio base de la unidad", "Varía según familia (2T UG, Crom Plus, 4V, 250 o Maxima) y combustible (GSL, GLP o GNV). Consulta el monto vigente en vivo en cada ficha."],
        ["Techo adicional", "Eliges libremente entre sin techo, lona, fibra clásico, fibra equipado o fibra deportivo; se instala antes de la entrega."],
        ["Placa y tarjeta de propiedad SUNARP", "S/ 0 — Incluido gratis con la compra de tu unidad nueva en EPSA Motor."],
        ["Modalidades de pago", "Al contado, Crédito Directo EPSA Motor (6 a 24 meses, sin Infocorp) o Financiera aliada Lima Bike (desde 24 meses)."],
      ],
    },
    secciones: [
      {
        titulo: "1. ¿Por qué el precio se publica sin techo?",
        imagen: "/images/epsa/guia-precios-techos.webp?v=2",
        imagenAlt: "Bajaj Torito rojo con techo clásico de fibra frente a Bajaj Torito azul con techo deportivo",
        parrafos: [
          "Cada asociación y ruta tiene preferencias distintas de carrocería y techo. Al publicar el precio base transparente de la moto sin techo, puedes elegir en vivo entre lona, fibra clásica, equipada o deportiva y ver el total exacto antes de cotizar.",
        ],
      },
      {
        titulo: "2. ¿Qué debes verificar para evitar cobros ocultos?",
        imagen: "/images/epsa/benefit-tramite-placa-modelo-real-v2.webp",
        imagenAlt: "Placa y tarjeta de propiedad SUNARP incluidas gratis con tu Bajaj Torito en EPSA Motor",
        parrafos: [
          "Al comparar concesionarios en Lima Norte o Callao, confirma siempre tres puntos: que sea distribuidor autorizado por Crosland Perú S.A.C. (garantía oficial de fábrica), si el trámite de placa y tarjeta SUNARP está incluido sin costo adicional, y el detalle real de las cuotas y requisitos de financiamiento.",
        ],
      },
    ],
    modelosRelacionados: ["torito-2t-ug-gsl", "torito-crom-plus-glp", "torito-4v-glp", "torito-250-4v-glp"],
    faqs: [
      {
        question: "¿Cuánto cuesta el trámite de placa y tarjeta SUNARP en EPSA Motor?",
        answer: "Es completamente gratuito con la compra de cualquier mototaxi Bajaj Torito nuevo en nuestras sedes de Comas, Puente Piedra o Ventanilla.",
      },
      {
        question: "¿Dónde puedo simular mi cuota mensual con el techo incluido?",
        answer: "Dentro de cada ficha de modelo en epsamotor.com.pe puedes elegir el tipo de techo, porcentaje de cuota inicial y plazo en meses para ver el cálculo referencial al instante.",
      },
    ],
  },
  {
    slug: "tramite-placa-tarjeta-propiedad-sunarp-mototaxi",
    categoria: "Trámites y documentos",
    imagen: "/images/epsa/benefit-tramite-placa-modelo-real-v2.webp",
    imagenAlt: "Placa vehicular y tarjeta de propiedad SUNARP junto a un Bajaj Torito nuevo en EPSA Motor",
    titulo: "Trámite de placa y tarjeta de propiedad SUNARP para mototaxi nuevo en Lima y Callao",
    metaTitle: "Placa y tarjeta de propiedad SUNARP para mototaxi nuevo | EPSA Motor",
    metaDescription: "Todo sobre la inscripción de placa y tarjeta de propiedad SUNARP al comprar un mototaxi Bajaj Torito nuevo en Lima Norte y Callao. En EPSA Motor es gratis.",
    fechaActualizacion: "2026-12-15",
    tiempoLectura: "4 min",
    respuestaRapida: "Al comprar un mototaxi Bajaj Torito nuevo en un distribuidor autorizado como EPSA Motor, el trámite de inmatriculación, tarjeta de identificación vehicular (tarjeta de propiedad) ante SUNARP y placa oficial viene incluido gratis. Solo debes presentar tu DNI vigente al momento de cerrar la compra y coordinar la entrega con tu asesor.",
    tabla: {
      titulo: "Resumen del trámite vehicular al comprar en EPSA Motor",
      columnas: ["Etapa", "Detalle"],
      filas: [
        ["Costo del trámite SUNARP", "Gratis (incluido con la compra de tu unidad nueva en EPSA Motor)."],
        ["Documentos del comprador", "DNI vigente del titular (y documentos de financiamiento si compras a crédito)."],
        ["Respaldo de origen", "Facturación formal de Inversiones EPSA Motor S.A.C. (RUC 20555595469), unidad importada oficialmente por Crosland Perú S.A.C."],
        ["Acompañamiento", "Seguimiento desde la preparación e instalación del techo hasta la entrega con documentación en regla."],
      ],
    },
    secciones: [
      {
        titulo: "1. Por qué importa comprar en un distribuidor autorizado",
        imagen: "/images/epsa/nosotros-respaldo-comercial.webp",
        imagenAlt: "Respaldo comercial oficial de EPSA Motor autorizado por Crosland Perú",
        parrafos: [
          "La inscripción de un vehículo menor nuevo ante SUNARP exige documentación aduanera y de importación en regla (DUA/DAM y carta de características emitida por el representante oficial). Al comprar en EPSA Motor, concesionario autorizado por Crosland Perú S.A.C., todo el expediente sale validado desde el primer día.",
        ],
      },
      {
        titulo: "2. Qué revisas el día de la entrega en sede",
        imagen: "/images/epsa/credito-directo-hero.webp",
        imagenAlt: "Entrega de llaves de mototaxi Bajaj Torito nuevo en sede EPSA Motor",
        parrafos: [
          "Antes de retirar tu Torito en Comas, Puente Piedra o Ventanilla, verificas junto a tu asesor el número de serie/motor, el color, el techo instalado, los accesorios de fábrica, el manual de garantía oficial Bajaj y el estado de tu trámite de placa y tarjeta de propiedad.",
        ],
      },
    ],
    modelosRelacionados: ["torito-4v-glp", "torito-4v-gnv", "torito-maxima-4v-glp"],
    faqs: [
      {
        question: "¿Tengo que ir personalmente a SUNARP para inscribir mi mototaxi nuevo?",
        answer: "No. En EPSA Motor gestionamos el trámite de placa y tarjeta de propiedad ante SUNARP por ti sin costo adicional con la compra de tu Bajaj Torito nuevo.",
      },
      {
        question: "¿El trámite gratis aplica también si compro a crédito directo?",
        answer: "Sí. Aplica tanto para compras al contado como para unidades adquiridas con Crédito Directo EPSA Motor o financiamiento aliado.",
      },
    ],
  },
];

export const guiaPorSlug = (slug) => GUIAS_SEO.find((g) => g.slug === slug) || null;
