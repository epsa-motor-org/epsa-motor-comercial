// EMT-185 · Calculadora de Rentabilidad replicada exactamente de EarningCalculator.tsx de epsamotor.com.pe
import { useState } from "react";
import { IconCheck, IconFlecha } from "./Icons";
import "./EpsaSecciones.css";

const FUEL_OPTIONS = [
  {
    value: "Gasolina",
    label: "Gasolina",
    saving: "Costo base",
    image: "/images/epsa/finder-combustible-gasolina.webp?v=2",
    alt: "Abastecimiento con gasolina",
  },
  {
    value: "GLP",
    label: "GLP",
    saving: "Ahorra ~40%",
    image: "/images/epsa/finder-combustible-glp-v2.webp?v=2",
    alt: "Abastecimiento con GLP",
  },
  {
    value: "GNV",
    label: "GNV",
    saving: "Ahorra ~60%",
    image: "/images/epsa/finder-combustible-gnv.webp?v=2",
    alt: "Abastecimiento con GNV",
  },
];

const formatMoney = (value) =>
  Math.round(value).toLocaleString("es-PE", { maximumFractionDigits: 0 });

export default function CalculadoraRentabilidad() {
  const [dailyRides, setDailyRides] = useState(30);
  const [averageFare, setAverageFare] = useState(5);
  const [fuelType, setFuelType] = useState("GNV");

  const ridesFactor = dailyRides / 30;
  const gasolineDailyCost = 40 * ridesFactor;
  const fuelMultiplier = fuelType === "GLP" ? 0.6 : fuelType === "GNV" ? 0.4 : 1;
  const fuelDailyCost = gasolineDailyCost * fuelMultiplier;
  const savingsPercentage = fuelType === "GLP" ? 40 : fuelType === "GNV" ? 60 : 0;
  const daysWorkedPerMonth = 26;
  const maintenanceCost = 150;
  const estimatedCreditInstallment = 520;
  const grossMonthlyIncome = dailyRides * averageFare * daysWorkedPerMonth;
  const monthlyFuelCost = fuelDailyCost * daysWorkedPerMonth;
  const benchmarkGasolineCost = gasolineDailyCost * daysWorkedPerMonth;
  const monthlySavings = Math.max(0, benchmarkGasolineCost - monthlyFuelCost);
  const netMonthlyProfit = Math.max(0, grossMonthlyIncome - monthlyFuelCost - maintenanceCost);
  const remainingProfitAfterCredit = netMonthlyProfit - estimatedCreditInstallment;

  return (
    <section id="calculator-section" className="earnings-section scroll-mt-20" aria-labelledby="titulo-rentabilidad">
      <div className="earnings-shell">
        <header className="earnings-heading">
          <div>
            <span>Planifica tu negocio</span>
            <h2 id="titulo-rentabilidad">Calcula lo que puede dejarte tu Torito</h2>
          </div>
        </header>

        <div className="earnings-layout">
          <div className="earnings-controls">
            <figure className="earnings-journey earnings-journey--photo">
              <img
                src="/images/epsa/calculator/ganancia-diaria.webp?v=2"
                alt="Conductor peruano con chaleco EPSA Motor junto a su mototaxi Bajaj Torito 4V en jornada diaria"
                width={1280}
                height={640}
                decoding="async"
                loading="lazy"
              />
              <figcaption>
                <small>Tu jornada</small>
                <strong>{dailyRides} carreras al día</strong>
              </figcaption>
            </figure>

            <div className="earnings-controls__body">
              <div className="earnings-slider">
                <label htmlFor="daily-rides">
                  <span>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="6" cy="19" r="3" />
                      <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
                      <circle cx="18" cy="5" r="3" />
                    </svg>
                    Carreras diarias
                  </span>
                  <output htmlFor="daily-rides">{dailyRides}</output>
                </label>
                <input
                  id="daily-rides"
                  type="range"
                  min="10"
                  max="60"
                  step="1"
                  value={dailyRides}
                  onChange={(event) => setDailyRides(Number(event.target.value))}
                />
                <div>
                  <span>10</span>
                  <span>60</span>
                </div>
              </div>

              <div className="earnings-slider">
                <label htmlFor="average-fare">
                  <span>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect width="20" height="12" x="2" y="6" rx="2" />
                      <circle cx="12" cy="12" r="2" />
                      <path d="M6 12h.01M18 12h.01" />
                    </svg>
                    Tarifa promedio
                  </span>
                  <output htmlFor="average-fare">S/ {averageFare.toFixed(2)}</output>
                </label>
                <input
                  id="average-fare"
                  type="range"
                  min="3"
                  max="12"
                  step="0.5"
                  value={averageFare}
                  onChange={(event) => setAverageFare(Number(event.target.value))}
                />
                <div>
                  <span>S/ 3</span>
                  <span>S/ 12</span>
                </div>
              </div>

              <fieldset className="earnings-fuels">
                <legend>Elige tu combustible</legend>
                <div>
                  {FUEL_OPTIONS.map((option) => {
                    const isActive = fuelType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={isActive ? "earnings-fuel is-active" : "earnings-fuel"}
                        aria-pressed={isActive}
                        onClick={() => setFuelType(option.value)}
                      >
                        <span className="earnings-fuel__image">
                          <img src={option.image} alt={option.alt} decoding="async" loading="lazy" />
                          {isActive && (
                            <span className="earnings-fuel__check">
                              <IconCheck />
                            </span>
                          )}
                        </span>
                        <span className="earnings-fuel__label">
                          <strong>{option.label}</strong>
                          <small>{option.saving}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </div>

          <div className="earnings-result" aria-live="polite">
            <figure className="earnings-result__visual earnings-result__visual--photo">
              <img
                src="/images/epsa/calculator/ahorro-gnv.webp?v=2"
                alt="Mototaxi Bajaj Torito 4V abasteciendo GNV por la compuerta posterior derecha en estación de Lima"
                width={1280}
                height={720}
                decoding="async"
                loading="lazy"
              />
              <div className="earnings-result__shade" />
              <figcaption>
                <small>Ganancia neta estimada</small>
                <strong>
                  <span>S/</span>
                  {formatMoney(netMonthlyProfit)}
                </strong>
                <p>al mes</p>
              </figcaption>
              {savingsPercentage > 0 && (
                <span className="earnings-result__saving">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="3" x2="15" y1="22" y2="22" />
                    <line x1="4" x2="14" y1="9" y2="9" />
                    <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />
                    <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5" />
                  </svg>
                  Ahorras {savingsPercentage}% en combustible
                </span>
              )}
            </figure>

            <div className="earnings-result__body">
              <div className="earnings-metrics">
                <article>
                  <small>Ingreso bruto</small>
                  <strong>S/ {formatMoney(grossMonthlyIncome)}</strong>
                </article>
                <article>
                  <small>Gasto en {fuelType}</small>
                  <strong>S/ {formatMoney(monthlyFuelCost)}</strong>
                </article>
                <article className="is-highlighted">
                  <small>Ahorro vs. gasolina</small>
                  <strong>S/ {formatMoney(monthlySavings)}</strong>
                </article>
              </div>

              <div className="earnings-credit">
                <span className="earnings-credit__icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2" />
                    <path d="M3 11h3c.8 0 1.6.3 2.1.9l1.1.9c1.6 1.6 4.1 1.6 5.7 0l1.1-.9c.5-.5 1.3-.9 2.1-.9H21" />
                  </svg>
                </span>
                <div>
                  <small>Luego de una cuota referencial de S/ {estimatedCreditInstallment}</small>
                  <strong>
                    {remainingProfitAfterCredit >= 0
                      ? `Te quedarían S/ ${formatMoney(remainingProfitAfterCredit)} libres`
                      : "Ajusta tus carreras o tarifa"}
                  </strong>
                </div>
                <a href="#booking-section">
                  Evaluar mi crédito
                  <IconFlecha />
                </a>
              </div>

              <p className="earnings-disclaimer">
                Estimación con 26 días de trabajo y S/ 150 de mantenimiento mensual. Los resultados pueden variar.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
