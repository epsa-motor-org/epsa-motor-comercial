// Selector en cascada Departamento -> Provincia -> Distrito para todo el Perú (INEI: 25 dep, 196 prov, 1,874 dist)
import { useMemo } from "react";
import UBIGEO_PERU from "../../data/ubigeoPeru.json";

const DEPARTAMENTOS = Object.keys(UBIGEO_PERU);

export function formatoUbigeo(c) {
  if (!c) return "";
  return [c.distrito, c.provincia, c.departamento].filter(Boolean).join(", ");
}

export default function SelectorUbigeoPeru({
  departamento = "",
  provincia = "",
  distrito = "",
  onChange,
  obligatorio = false,
  errores = {},
  onBlurCampo,
  disabled = false,
  idPrefijo = "ubigeo",
}) {
  const provincias = useMemo(() => {
    if (!departamento || !UBIGEO_PERU[departamento]) return [];
    return Object.keys(UBIGEO_PERU[departamento]);
  }, [departamento]);

  const distritos = useMemo(() => {
    if (!departamento || !provincia || !UBIGEO_PERU[departamento]?.[provincia]) return [];
    return UBIGEO_PERU[departamento][provincia];
  }, [departamento, provincia]);

  const depsOpciones = useMemo(
    () => (departamento && !DEPARTAMENTOS.includes(departamento) ? [departamento, ...DEPARTAMENTOS] : DEPARTAMENTOS),
    [departamento]
  );
  const provsOpciones = useMemo(
    () => (provincia && !provincias.includes(provincia) ? [provincia, ...provincias] : provincias),
    [provincia, provincias]
  );
  const distsOpciones = useMemo(
    () => (distrito && !distritos.includes(distrito) ? [distrito, ...distritos] : distritos),
    [distrito, distritos]
  );

  function cambiarDep(dep) {
    if (!dep) {
      onChange?.({ departamento: "", provincia: "", distrito: "" });
      return;
    }
    const provs = UBIGEO_PERU[dep] ? Object.keys(UBIGEO_PERU[dep]) : [];
    // Si el departamento tiene una sola provincia (ej. Callao), la preseleccionamos automáticamente
    const provAuto = provs.length === 1 ? provs[0] : "";
    onChange?.({ departamento: dep, provincia: provAuto, distrito: "" });
  }

  function cambiarProv(prov) {
    if (!prov) {
      onChange?.({ departamento, provincia: "", distrito: "" });
      return;
    }
    const dists = UBIGEO_PERU[departamento]?.[prov] || [];
    const distAuto = dists.length === 1 ? dists[0] : "";
    onChange?.({ departamento, provincia: prov, distrito: distAuto });
  }

  function cambiarDist(dist) {
    onChange?.({ departamento, provincia, distrito: dist });
  }

  const req = obligatorio ? " *" : "";

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div>
        <label htmlFor={`${idPrefijo}-dep`} className="field-label">Departamento{req}</label>
        <select
          id={`${idPrefijo}-dep`}
          className={`field-input ${errores.departamento ? "!border-acento" : ""}`}
          disabled={disabled}
          value={departamento}
          onChange={(e) => cambiarDep(e.target.value)}
          onBlur={() => onBlurCampo?.("departamento")}
        >
          <option value="">Selecciona…</option>
          {depsOpciones.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        {errores.departamento && <p className="mt-1 text-[11.5px] font-medium text-acento">{errores.departamento}</p>}
      </div>

      <div>
        <label htmlFor={`${idPrefijo}-prov`} className="field-label">Provincia{req}</label>
        <select
          id={`${idPrefijo}-prov`}
          className={`field-input ${errores.provincia ? "!border-acento" : ""}`}
          disabled={disabled || !departamento}
          value={provincia}
          onChange={(e) => cambiarProv(e.target.value)}
          onBlur={() => onBlurCampo?.("provincia")}
        >
          <option value="">{departamento ? "Selecciona…" : "Elige departamento"}</option>
          {provsOpciones.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {errores.provincia && <p className="mt-1 text-[11.5px] font-medium text-acento">{errores.provincia}</p>}
      </div>

      <div>
        <label htmlFor={`${idPrefijo}-dist`} className="field-label">Distrito{req}</label>
        <select
          id={`${idPrefijo}-dist`}
          className={`field-input ${errores.distrito ? "!border-acento" : ""}`}
          disabled={disabled || !provincia}
          value={distrito}
          onChange={(e) => cambiarDist(e.target.value)}
          onBlur={() => onBlurCampo?.("distrito")}
        >
          <option value="">{provincia ? "Selecciona…" : "Elige provincia"}</option>
          {distsOpciones.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        {errores.distrito && <p className="mt-1 text-[11.5px] font-medium text-acento">{errores.distrito}</p>}
      </div>
    </div>
  );
}
