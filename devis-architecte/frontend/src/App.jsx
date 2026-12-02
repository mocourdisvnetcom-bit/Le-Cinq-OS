import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Cabinet from './pages/Cabinet.jsx';

function Protege({ children }) {
  const { user, chargement } = useAuth();
  if (chargement) return <p className="muted center pad">Chargement…</p>;
  return user ? children : <Navigate to="/connexion" replace />;
}

function Public({ children }) {
  const { user, chargement } = useAuth();
  if (chargement) return null;
  return user ? <Navigate to={user.nouveau ? '/cabinet' : '/projets'} replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<Public><Login /></Public>} />
      <Route path="/inscription" element={<Public><Register /></Public>} />
      <Route element={<Protege><Layout /></Protege>}>
        <Route path="/cabinet" element={<Cabinet />} />
        <Route path="/projets" element={<p className="muted">Projets — étape 4</p>} />
        <Route path="/clients" element={<p className="muted">Clients — étape 4</p>} />
      </Route>
      <Route path="*" element={<Navigate to="/projets" replace />} />
    </Routes>
  );
}
