import { useEffect, useRef, useState } from 'react';
import { formatDH } from '../constants.js';

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const nomMois = (m, long = false) => {
  const [a, i] = m.split('-').map(Number);
  return long ? new Date(Date.UTC(a, i - 1, 1)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : MOIS[i - 1];
};

/** Arrondit le maximum de l'axe à une valeur « ronde » (1, 2, 2,5, 5 × 10^n). */
function maxRond(v) {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v);
}
const court = (v) => (v >= 1e6 ? `${(v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M` : v >= 1000 ? `${Math.round(v / 1000)} k` : String(v));

/** Barres des encaissements sur 12 mois, une seule série, survol = détail du mois. */
export default function GraphiqueMois({ donnees }) {
  const [survol, setSurvol] = useState(null);
  const [tableau, setTableau] = useState(false);
  const zone = useRef(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = zone.current; if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = 220, G = 44, B = 24, T = 10;
  const etroit = W < 480;
  const max = maxRond(Math.max(...donnees.map((d) => d.encaisse)));
  const col = (W - G) / donnees.length;
  const larg = Math.min(28, col * 0.55);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const barre = (x, v) => {
    const top = y(v), bas = y(0), r = Math.min(4, (bas - top) / 2);
    return `M${x},${bas} V${top + r} Q${x},${top} ${x + r},${top} H${x + larg - r} Q${x + larg},${top} ${x + larg},${top + r} V${bas} Z`;
  };
  const d = survol != null ? donnees[survol] : null;

  return (
    <div className="graphique">
      <div className="graphique-zone" ref={zone}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Encaissements des 12 derniers mois" onMouseLeave={() => setSurvol(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={G} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? 'axe' : 'grille'} />
              <text x={G - 8} y={y(v) + 4} textAnchor="end" className="etiquette">{court(v)}</text>
            </g>
          ))}
          {donnees.map((m, i) => {
            const x = G + i * col + (col - larg) / 2;
            return (
              <g key={m.mois}>
                {m.encaisse > 0 && <path d={barre(x, m.encaisse)} className={`barre${survol === i ? ' active' : ''}${i === donnees.length - 1 ? ' courant' : ''}`} />}
                <text x={G + i * col + col / 2} y={H - 6} textAnchor="middle" className={`etiquette${i === donnees.length - 1 ? ' fort' : ''}`}>{etroit ? nomMois(m.mois).charAt(0).toUpperCase() : nomMois(m.mois)}</text>
                <rect x={G + i * col} y={T} width={col} height={H - T - B} fill="transparent"
                  onMouseEnter={() => setSurvol(i)} onFocus={() => setSurvol(i)} onBlur={() => setSurvol(null)} tabIndex={0}
                  aria-label={`${nomMois(m.mois, true)} : ${formatDH(m.encaisse)} encaissés`} />
              </g>
            );
          })}
        </svg>
        {d && (
          <div className="infobulle" style={{ left: Math.min(W - 80, Math.max(80, G + survol * col + col / 2)), top: y(d.encaisse) }}>
            <strong>{nomMois(d.mois, true)}</strong>
            <div>Encaissé : {formatDH(d.encaisse)}</div>
            <div className="muted">Facturé : {formatDH(d.facture)}</div>
          </div>
        )}
      </div>
      <button type="button" className="btn ghost small" onClick={() => setTableau(!tableau)}>{tableau ? 'Masquer le tableau' : 'Voir en tableau'}</button>
      {tableau && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Mois</th><th className="num">Facturé TTC</th><th className="num">Encaissé</th></tr></thead>
            <tbody>{donnees.map((m) => <tr key={m.mois}><td>{nomMois(m.mois, true)}</td><td className="num">{formatDH(m.facture)}</td><td className="num">{formatDH(m.encaisse)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
