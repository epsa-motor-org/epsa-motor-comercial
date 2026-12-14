// Agrupación y limpieza visual de eventos de bitácora para reducir ruido repetitivo
// sin ocultar ni alterar ningún registro real de auditoría.

const PRIORIDAD_ACCION = {
  Creó: 5,
  Trasladó: 5,
  Subió: 4,
  Canceló: 4,
  Eliminó: 4,
  "Cambió estado": 3,
  Modificó: 1,
};

export function formatearValorBitacora(val) {
  if (val === null || val === undefined || val === "") return "—";
  const txt = String(val).trim();
  if (!txt) return "—";

  // Arreglos JSON simples (ej. equipamiento) -> lista separada por comas
  if (txt.startsWith("[") && txt.endsWith("]")) {
    try {
      const parsed = JSON.parse(txt);
      if (Array.isArray(parsed)) {
        const limpios = parsed
          .map((x) => (typeof x === "string" ? x.trim() : x?.nombre || x?.label || String(x || "")))
          .filter(Boolean);
        return limpios.length > 0 ? limpios.join(", ") : "Sin equipamiento";
      }
    } catch {
      // continuar con texto plano
    }
  }

  // Fechas ISO YYYY-MM-DDTHH:mm...
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(txt)) {
    try {
      return new Intl.DateTimeFormat("es-PE", {
        timeZone: "America/Lima",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(txt));
    } catch {
      return txt;
    }
  }

  if (txt.length > 110) return `${txt.slice(0, 107)}…`;
  return txt;
}

export function formatearHoraCortaLima(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      timeZone: "America/Lima",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function etiquetaActorBitacora(item) {
  const nom = String(item?.nomusu || "Sistema").trim();
  const rol = String(item?.rolusu || "Sistema").trim();
  if (nom === "Sistema" && item?.modulo === "Leads") {
    return { nombre: "Web pública", rol: "Automático", inicial: "W", clave: "sys-web" };
  }
  if (nom === "Sistema") {
    return { nombre: "Sistema", rol: "Automático", inicial: "S", clave: "sys-core" };
  }
  return {
    nombre: nom,
    rol: rol || "Usuario",
    inicial: nom.charAt(0).toUpperCase() || "U",
    clave: item?.codusu ? String(item.codusu) : `u-${nom}`,
  };
}

function quitarCodigoMotor(txt) {
  return String(txt || "")
    .replace(/\s*\([A-Z0-9#_-]{5,}\)/g, "")
    .replace(/\s*\(#\d+\)/g, "")
    .trim();
}

function extraerNombreLead(item) {
  const r = String(item?.resumen || "");
  const m1 = r.match(/«([^»]+)»/);
  if (m1) return m1[1].trim();
  const m2 = r.match(/Registró lead:\s*([^(]+?)(?:\s*\(|$)/i);
  if (m2) return m2[1].trim();
  const m3 = r.match(/Registró seguimiento\s*\([^)]+\)\s*a\s*(.+)$/i);
  if (m3) return m3[1].trim();
  return "";
}

export function construirTituloCorto(item, cambiosUnificados = []) {
  const r = String(item?.resumen || "").trim();
  const cambios = cambiosUnificados.length > 0 ? cambiosUnificados : Array.isArray(item?.cambios) ? item.cambios : [];

  if (item?.modulo === "Leads") {
    const lead = extraerNombreLead(item);
    if (/Registró seguimiento/i.test(r)) {
      const tipo = r.match(/\(([^)]+)\)/)?.[1] || "Contacto";
      return lead ? `Seguimiento (${tipo}) · ${lead}` : `Seguimiento (${tipo})`;
    }
    if (/Registró lead:/i.test(r)) {
      return lead ? `Nuevo lead web · ${lead}` : "Nuevo lead web";
    }
    const asig = cambios.find((c) => /Vendedor asignado/i.test(String(c?.campo || "")));
    if (asig && lead) {
      return `Asignó lead ${lead} → ${formatearValorBitacora(asig.despues)}`;
    }
    const etapa = cambios.find((c) => /^Etapa$/i.test(String(c?.campo || "")));
    if (etapa && lead) {
      return `Lead ${lead} · Etapa: ${formatearValorBitacora(etapa.despues)}`;
    }
    if (lead) return `Actualizó lead · ${lead}`;
  }

  if (item?.modulo === "Inventario") {
    // "Cambió Techo de Pendiente a Instalado · Torito 250 GLP · Negro (AZX...)"
    const mPrep = r.match(/^Cambió\s+([^·]+?)\s+de\s+(.+?)\s+a\s+([^·]+?)\s*·\s*(.+)$/i);
    if (mPrep) {
      return `${mPrep[1].trim()}: ${mPrep[2].trim()} → ${mPrep[3].trim()} · ${quitarCodigoMotor(mPrep[4])}`;
    }
    // "Editó Torito ... (Campo1, Campo2)" -> quitar lista redundante de paréntesis al final
    const mEdit = r.match(/^Editó\s+(.+?)\s*\([^)]+\)\s*$/i);
    if (mEdit) {
      const unidad = quitarCodigoMotor(mEdit[1]);
      const tieneTecho = cambios.some((c) => /techo/i.test(String(c?.campo || "")));
      return tieneTecho ? `Preparación y techo · ${unidad}` : `Editó unidad · ${unidad}`;
    }
    return quitarCodigoMotor(r);
  }

  if (item?.modulo === "Ventas") {
    const mSep = r.match(/^Separó\s+(.+?)\s+para\s+(.+?)\s*\(([^)]+)\)/i);
    if (mSep) return `Separó ${quitarCodigoMotor(mSep[1])} · ${mSep[2].trim()}`;
    return quitarCodigoMotor(r);
  }

  return quitarCodigoMotor(r) || item?.accion || "Actividad";
}

function firmaOperacionSimultanea(item) {
  const actor = etiquetaActorBitacora(item).clave;
  if (item.coduni) return `${actor}|uni:${item.coduni}|${item.modulo}`;
  if (item.modulo === "Leads") {
    const lead = extraerNombreLead(item).toLowerCase();
    if (lead) return `${actor}|lead:${lead}`;
    if (item.registro_id) return `${actor}|leadid:${item.registro_id}`;
  }
  return `${actor}|${item.tabla}|${item.registro_id || item.codbit}`;
}

function firmaLoteRepetitivo(ev) {
  if (ev.modulo !== "Inventario" && ev.modulo !== "Entregas") return "";
  const mPrep = String(ev.titulo || "").match(/^([^·]+?)\s*·\s*/);
  if (mPrep) return `${ev.actor.clave}|${ev.modulo}|${mPrep[1].trim()}`;
  return "";
}

function fusionarCambios(listaItems) {
  const vistos = new Map();
  for (const it of listaItems) {
    const arr = Array.isArray(it.cambios) ? it.cambios : [];
    for (const c of arr) {
      const campo = String(c?.campo || "Detalle").trim();
      const despues = formatearValorBitacora(c?.despues);
      const antes = c?.antes !== null && c?.antes !== undefined && String(c.antes).trim() !== ""
        ? formatearValorBitacora(c.antes)
        : null;
      const key = `${campo.toLowerCase()}|${despues}`;
      if (!vistos.has(key)) {
        vistos.set(key, { campo, antes, despues });
      }
    }
  }
  return [...vistos.values()];
}

function msFecha(iso) {
  const n = new Date(iso || 0).getTime();
  return Number.isFinite(n) ? n : 0;
}

/**
 * Consolida eventos crudos de `bitacora_actividad` en una vista limpia:
 * 1) Fusiona múltiples triggers disparados por una misma acción (≤ 5 s, mismo actor y entidad).
 * 2) Agrupa actualizaciones en lote idénticas y consecutivas del mismo usuario (≤ 3 min, ej. 14 techos).
 */
export function consolidarBitacora(itemsCrudos = []) {
  if (!Array.isArray(itemsCrudos) || itemsCrudos.length === 0) return [];

  // Paso 1: fusionar triggers simultáneos de la misma operación
  const operaciones = [];
  for (const raw of itemsCrudos) {
    const firma = firmaOperacionSimultanea(raw);
    const tMs = msFecha(raw.fecbit);
    const prev = operaciones[operaciones.length - 1];

    if (prev && prev.firma === firma && Math.abs(prev.tMs - tMs) <= 5000) {
      prev.raws.push(raw);
      continue;
    }
    operaciones.push({ firma, tMs, raws: [raw] });
  }

  const eventos = operaciones.map((op) => {
    // Elegir el registro más representativo como cabecera del grupo
    const ordenado = [...op.raws].sort((a, b) => {
      const pa = PRIORIDAD_ACCION[a.accion] || 0;
      const pb = PRIORIDAD_ACCION[b.accion] || 0;
      if (pb !== pa) return pb - pa;
      // En Leads, preferir seguimiento sobre actualización genérica
      const sa = a.tabla === "seguimientolead" ? 1 : 0;
      const sb = b.tabla === "seguimientolead" ? 1 : 0;
      if (sb !== sa) return sb - sa;
      return b.codbit - a.codbit;
    });
    const principal = ordenado[0];
    const cambios = fusionarCambios(ordenado);
    const actor = etiquetaActorBitacora(principal);
    return {
      id: `op-${principal.codbit}`,
      fecbit: principal.fecbit,
      tMs: op.tMs,
      codusu: principal.codusu,
      actor,
      modulo: principal.modulo,
      accion: principal.accion,
      titulo: construirTituloCorto(principal, cambios),
      ruta_app: principal.ruta_app || op.raws.find((x) => x.ruta_app)?.ruta_app || null,
      cambios,
      subitems: [],
      conteoCrudo: op.raws.length,
    };
  });

  // Paso 2: colapsar lotes repetitivos consecutivos (ej. 14 techos marcados seguidos)
  const resultado = [];
  for (const ev of eventos) {
    const fLote = firmaLoteRepetitivo(ev);
    const prev = resultado[resultado.length - 1];

    if (
      fLote &&
      prev &&
      prev.firmaLote === fLote &&
      Math.abs(prev.ultimoMs - ev.tMs) <= 180000
    ) {
      prev.subitems.push(ev);
      prev.ultimoMs = ev.tMs;
      prev.conteoCrudo += ev.conteoCrudo;
      continue;
    }

    resultado.push({
      ...ev,
      firmaLote: fLote,
      ultimoMs: ev.tMs,
      subitems: [ev],
    });
  }

  return resultado.map((grupo) => {
    if (grupo.subitems.length <= 1) {
      return { ...grupo, esLote: false, subitems: [] };
    }
    const prefijo = String(grupo.titulo).split(" · ")[0] || grupo.accion;
    return {
      ...grupo,
      id: `lote-${grupo.id}`,
      esLote: true,
      titulo: `${prefijo} · ${grupo.subitems.length} unidades`,
      ruta_app: null,
      cambios: [],
    };
  });
}
