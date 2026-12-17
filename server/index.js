import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isProd = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';

const { APP_USER, APP_PASSWORD } = process.env;
if (!APP_USER || !APP_PASSWORD) {
  console.error('Defina APP_USER e APP_PASSWORD no arquivo .env (veja .env.example).');
  process.exit(1);
}
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('SESSION_SECRET não definido: sessões serão invalidadas a cada reinício.');
}
const PORT = Number(process.env.PORT) || 3000;
const JOGOS_FILE = path.resolve(ROOT, process.env.JOGOS_FILE || 'data/jogos.json');
const COOKIE = 'megasena_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h

// ---------- sessão (token assinado com HMAC, sem estado no servidor) ----------
const sign = (data) => crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');

function createToken(user) {
  const payload = Buffer.from(JSON.stringify({ u: user, exp: Date.now() + SESSION_TTL_MS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function safeEqual(a, b) {
  // compara hashes para ter tamanho fixo e evitar timing attacks
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function requireAuth(req, res, next) {
  const session = verifyToken(readCookie(req, COOKIE));
  if (!session) return res.status(401).json({ error: 'Não autenticado' });
  req.user = session.u;
  next();
}

// ---------- limitação simples de tentativas de login ----------
const attempts = new Map(); // ip -> { count, until }
const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;

function isLocked(ip) {
  const a = attempts.get(ip);
  if (a && a.until > Date.now()) return true;
  if (a && a.until && a.until <= Date.now()) attempts.delete(ip);
  return false;
}

function registerFailure(ip) {
  const a = attempts.get(ip) || { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= MAX_ATTEMPTS) a.until = Date.now() + LOCK_MS;
  attempts.set(ip, a);
}

// ---------- leitura e validação dos jogos ----------
async function loadJogos() {
  let raw;
  try {
    raw = await fs.readFile(JOGOS_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(`Arquivo de jogos não encontrado: ${path.relative(ROOT, JOGOS_FILE)}. Copie data/jogos.example.json.`);
    }
    throw err;
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`JSON inválido em ${path.relative(ROOT, JOGOS_FILE)}: ${err.message}`);
  }
  // Formato principal: { boloes: [ { nome, jogos: [...] } ] }
  // Também aceita o formato simples { jogos: [...] } ou um array de jogos (vira um único grupo).
  let grupos;
  if (Array.isArray(data?.boloes)) grupos = data.boloes;
  else if (Array.isArray(data?.jogos)) grupos = [{ nome: 'Meus jogos', jogos: data.jogos }];
  else if (Array.isArray(data)) grupos = [{ nome: 'Meus jogos', jogos: data }];
  else throw new Error('O arquivo deve conter uma lista "boloes" (veja data/jogos.example.json).');

  return grupos.map((grupo, g) => {
    const nomeGrupo = String(grupo?.nome || `Bolão ${g + 1}`);
    if (!Array.isArray(grupo?.jogos)) throw new Error(`${nomeGrupo}: campo "jogos" ausente.`);
    return {
      id: g + 1,
      nome: nomeGrupo,
      jogos: grupo.jogos.map((item, i) => validarJogo(item, i, nomeGrupo)),
    };
  });
}

// cada jogo pode ser [n, n, ...] ou { nome, numeros }
function validarJogo(item, i, nomeGrupo) {
  const numeros = Array.isArray(item) ? item : item?.numeros;
  const nome = String((!Array.isArray(item) && item?.nome) || `Jogo ${i + 1}`);
  const ref = `${nomeGrupo} › ${nome}`;
  if (!Array.isArray(numeros)) throw new Error(`${ref}: campo "numeros" ausente.`);
  const nums = numeros.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 60)) {
    throw new Error(`${ref}: números devem ser inteiros entre 1 e 60.`);
  }
  if (new Set(nums).size !== nums.length) throw new Error(`${ref}: números repetidos.`);
  if (nums.length < 6 || nums.length > 20) throw new Error(`${ref}: um jogo deve ter de 6 a 20 números.`);
  return { id: i + 1, nome, numeros: nums.sort((a, b) => a - b) };
}

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
// Atrás de um proxy reverso com HTTPS (nginx, Caddy...), defina TRUST_PROXY=1 no .env
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(express.json({ limit: '10kb' }));

app.post('/api/login', (req, res) => {
  const ip = req.ip;
  if (isLocked(ip)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });

  const { usuario, senha } = req.body || {};
  // avalia os dois sempre, para não vazar qual campo está errado pelo tempo de resposta
  const okUser = safeEqual(usuario ?? '', APP_USER);
  const okPass = safeEqual(senha ?? '', APP_PASSWORD);
  if (!(okUser && okPass)) {
    registerFailure(ip);
    return res.status(401).json({ error: 'Usuário ou senha inválidos' });
  }
  attempts.delete(ip);
  res.cookie(COOKIE, createToken(APP_USER), {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure, // só exige HTTPS quando a requisição veio por HTTPS
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
  res.json({ usuario: APP_USER });
});

app.post('/api/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/me', requireAuth, (req, res) => res.json({ usuario: req.user }));

app.get('/api/jogos', requireAuth, async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ boloes: await loadJogos() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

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
