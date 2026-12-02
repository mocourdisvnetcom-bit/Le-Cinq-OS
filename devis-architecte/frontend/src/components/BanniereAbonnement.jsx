import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';

/** Bandeau d'alerte : abonnement expiré ou quota d'analyses presque épuisé. */
export default function BanniereAbonnement() {
  const { pathname } = useLocation();
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/abonnement').then(setS).catch(() => setS(null)); }, [pathname]);
  if (!s || pathname === '/abonnement') return null;
  let texte = null;
  if (s.expire) texte = 'Votre abonnement a expiré : l’analyse des plans et la création de devis sont bloquées.';
  else if (s.restantes === 0) texte = 'Vous avez utilisé toutes vos analyses de plans pour cette période.';
  else if (s.restantes != null && s.restantes <= 2) texte = `Plus que ${s.restantes} analyse(s) de plan disponible(s).`;
  if (!texte) return null;
  return (
    <div className="banniere">
      {texte} <Link to="/abonnement">Voir les formules</Link>
    </div>
  );
}
