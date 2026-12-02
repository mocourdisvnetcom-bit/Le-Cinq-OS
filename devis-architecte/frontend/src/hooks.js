import { useEffect, useState } from 'react';
import { api } from './api.js';

/** Charge un fichier protégé (logo, plan) avec le jeton et renvoie une URL locale (blob:). */
export function useFichierProtege(path, version) {
  const [etat, setEtat] = useState({ url: null, type: null, erreur: null });
  useEffect(() => {
    if (!path) { setEtat({ url: null, type: null, erreur: null }); return undefined; }
    let url; let annule = false;
    api.blob(path)
      .then((b) => { if (!annule) { url = URL.createObjectURL(b); setEtat({ url, type: b.type, erreur: null }); } })
      .catch((e) => { if (!annule) setEtat({ url: null, type: null, erreur: e.message }); });
    return () => { annule = true; if (url) URL.revokeObjectURL(url); };
  }, [path, version]);
  return etat;
}

export function useDebounce(valeur, delai = 300) {
  const [v, setV] = useState(valeur);
  useEffect(() => { const t = setTimeout(() => setV(valeur), delai); return () => clearTimeout(t); }, [valeur, delai]);
  return v;
}
