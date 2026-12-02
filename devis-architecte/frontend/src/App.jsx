import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Cabinet from './pages/Cabinet.jsx';
import Clients from './pages/Clients.jsx';
import Projets from './pages/Projets.jsx';
import ProjetDetail from './pages/ProjetDetail.jsx';
import { DevisDetail, DevisListePage } from './pages/Devis.jsx';
import Materiaux from './pages/Materiaux.jsx';
import Abonnement from './pages/Abonnement.jsx';
import Equipe from './pages/Equipe.jsx';
import Invitation from './pages/Invitation.jsx';
import Accueil from './pages/Accueil.jsx';
import { FactureDetail, FacturesPage } from './pages/Factures.jsx';

function Protege({ children }) {
  const { user, chargement } = useAuth();
  if (chargement) return <p className="muted center pad">Chargement…</p>;
  return user ? children : <Navigate to="/connexion" replace />;
}

function Public({ children }) {
  const { user, chargement } = useAuth();
  if (chargement) return null;
  return user ? <Navigate to={user.nouveau ? '/cabinet' : '/accueil'} replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<Public><Login /></Public>} />
      <Route path="/inscription" element={<Public><Register /></Public>} />
      <Route path="/invitation/:token" element={<Public><Invitation /></Public>} />
      <Route element={<Protege><Layout /></Protege>}>
        <Route path="/accueil" element={<Accueil />} />
        <Route path="/cabinet" element={<Cabinet />} />
        <Route path="/projets" element={<Projets />} />
        <Route path="/projets/:id" element={<ProjetDetail />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/devis" element={<DevisListePage />} />
        <Route path="/devis/:id" element={<DevisDetail />} />
        <Route path="/materiaux" element={<Materiaux />} />
        <Route path="/abonnement" element={<Abonnement />} />
        <Route path="/equipe" element={<Equipe />} />
        <Route path="/factures" element={<FacturesPage />} />
        <Route path="/factures/:id" element={<FactureDetail />} />
      </Route>
      <Route path="*" element={<Navigate to="/accueil" replace />} />
    </Routes>
  );
}
