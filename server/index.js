// Servidor local (desenvolvimento e produção fora da Vercel).
import express from 'express';
import path from 'node:path';
import { ROOT, configError, routes, send } from './core.js';

const isProd = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

const cfg = configError();
if (cfg) {
  console.error(cfg);
  process.exit(1);
}
if (!process.env.SESSION_SECRET) {
  console.warn('SESSION_SECRET não definido: sessões serão invalidadas a cada reinício.');
}

const app = express();
app.disable('x-powered-by');
// Atrás de um proxy reverso com HTTPS (nginx, Caddy...), defina TRUST_PROXY=1 no .env
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(express.json({ limit: '10kb' }));

for (const [name, handler] of Object.entries(routes)) {
  app.all(`/api/${name}`, async (req, res) => {
    const result = await handler({
      method: req.method,
      body: req.body,
      cookie: req.headers.cookie,
      ip: req.ip,
      secure: req.secure, // só exige HTTPS no cookie quando a requisição veio por HTTPS
    });
    send(res, result);
  });
}
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

// ---------- frontend ----------
if (isProd) {
  const dist = path.join(ROOT, 'dist');
  app.use(express.static(dist));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(PORT, () => {
  console.log(`Apuração Mega-Sena rodando em http://localhost:${PORT} (${isProd ? 'produção' : 'desenvolvimento'})`);
});
