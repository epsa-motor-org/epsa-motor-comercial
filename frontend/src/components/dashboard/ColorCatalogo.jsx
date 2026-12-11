import * as H from "../../lib/hu017";
import { Campo } from "../ui";

// HU-017 · Color solicitado: desplegable con los colores del catálogo del modelo elegido más «Por definir».
// Los pedidos antiguos con color escrito a mano se siguen mostrando tal cual.
export function SelectorColor({ id, form, codmod, valor, onCambio, historico = "" }) {
  const colores = H.coloresDe(form, codmod);
  return (
    <Campo etiqueta="Color solicitado" ayuda={!codmod ? "Elige primero el modelo." : colores.length ? "Colores del catálogo de este modelo." : "Este modelo no tiene colores activos en el catálogo: queda por definir."}>
      <select id={id} className="field-input" value={valor} disabled={!codmod} onChange={(e) => onCambio(e.target.value)} data-colores={colores.length}>
        {historico && <option value="" disabled>{`${historico} (anterior, elige uno del catálogo)`}</option>}
        <option value={H.VALOR_POR_DEFINIR}>{H.POR_DEFINIR}</option>
        {colores.map((c) => <option key={c.codcmo} value={String(c.codcmo)}>{c.nombre}</option>)}
      </select>
    </Campo>
  );
}
