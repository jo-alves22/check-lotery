import { useEffect, useState } from 'react';
import { api } from './api.js';
import Login from './Login.jsx';
import Apuracao from './Apuracao.jsx';

export default function App() {
  const [usuario, setUsuario] = useState(undefined); // undefined = verificando sessão

  useEffect(() => {
    api.me().then((r) => setUsuario(r.usuario)).catch(() => setUsuario(null));
  }, []);

  async function sair() {
    await api.logout().catch(() => {});
    setUsuario(null);
  }

  if (usuario === undefined) return <div className="center muted">Carregando…</div>;
  if (!usuario) return <Login onLogin={setUsuario} />;
  return <Apuracao usuario={usuario} onLogout={sair} onUnauthorized={() => setUsuario(null)} />;
}
