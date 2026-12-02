import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [chargement, setChargement] = useState(Boolean(tokenStore.get()));

  const logout = useCallback(() => { tokenStore.clear(); setUser(null); }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) return;
    api.get('/auth/me').then((d) => setUser(d.user)).catch(logout).finally(() => setChargement(false));
  }, [logout]);

  const ouvrirSession = useCallback(({ token, user: u }) => { tokenStore.set(token); setUser(u); }, []);
  const login = useCallback(async (email, password) => ouvrirSession(await api.post('/auth/login', { email, password })), [ouvrirSession]);
  const register = useCallback(async (data) => {
    const r = await api.post('/auth/register', data);
    ouvrirSession({ ...r, user: { ...r.user, nouveau: true } }); // nouveau compte → page profil
  }, [ouvrirSession]);

  const value = useMemo(() => ({ user, setUser, chargement, login, register, logout, ouvrirSession }), [user, chargement, login, register, logout, ouvrirSession]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
