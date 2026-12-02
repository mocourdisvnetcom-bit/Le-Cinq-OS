import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import BanniereAbonnement from './BanniereAbonnement.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/accueil" className="brand" style={{ textDecoration: 'none', color: 'inherit' }}>Devis<span>Archi</span></Link>
        <nav>
          <NavLink to="/accueil">Accueil</NavLink>
          <NavLink to="/projets">Projets</NavLink>
          <NavLink to="/devis">Devis</NavLink>
          <NavLink to="/factures">Factures</NavLink>
          <NavLink to="/clients">Clients</NavLink>
          <NavLink to="/materiaux">Matériaux</NavLink>
          <NavLink to="/cabinet">Mon cabinet</NavLink>
          <NavLink to="/equipe">Équipe</NavLink>
          <NavLink to="/abonnement">Abonnement</NavLink>
        </nav>
        <div className="who">
          <span title={user.email}>{user.cabinet_nom}</span>
          <button className="btn ghost small" onClick={logout}>Déconnexion</button>
        </div>
      </header>
      <BanniereAbonnement />
      <main className="content"><Outlet /></main>
    </div>
  );
}
