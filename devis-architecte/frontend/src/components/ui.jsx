export function Champ({ label, children, aide }) {
  return (
    <label className="champ">
      <span>{label}</span>
      {children}
      {aide && <small>{aide}</small>}
    </label>
  );
}

export function Alerte({ type = 'erreur', children }) {
  if (!children) return null;
  return <div className={`alerte ${type}`} role={type === 'erreur' ? 'alert' : 'status'}>{children}</div>;
}

export function Modale({ titre, onClose, children }) {
  return (
    <div className="modale-fond" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modale" role="dialog" aria-modal="true" aria-label={titre}>
        <div className="modale-tete">
          <h2>{titre}</h2>
          <button className="btn ghost small" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
