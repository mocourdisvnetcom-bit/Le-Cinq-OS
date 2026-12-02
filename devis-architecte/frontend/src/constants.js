export const VILLES = ['Casablanca', 'Rabat', 'Tanger', 'Marrakech', 'Agadir', 'Fès', 'Meknès', 'Oujda', 'Kénitra', 'Tétouan'];

export const TYPES_CONSTRUCTION = {
  villa: 'Villa',
  immeuble: 'Immeuble',
  local_commercial: 'Local commercial',
};

export const formatDH = (n) =>
  `${Number(n || 0).toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DH`;
