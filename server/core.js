// Lógica compartilhada entre o servidor Express (local) e as funções da Vercel (api/).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COOKIE = 'megasena_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h

const env = () => ({
  user: process.env.APP_USER,
  password: process.env.APP_PASSWORD,
  secret: process.env.SESSION_SECRET || fallbackSecret,
});
// sem SESSION_SECRET as sessões valem só enquanto o processo viver (ok local; na Vercel defina sempre)
const fallbackSecret = crypto.randomBytes(32).toString('hex');

export function configError() {
  const { user, password } = env();
  if (!user || !password) return 'Defina APP_USER e APP_PASSWORD (arquivo .env ou variáveis de ambiente).';
  // na Vercel há várias instâncias: sem um segredo fixo, cada uma assinaria sessões com uma chave diferente
  if (process.env.VERCEL && !process.env.SESSION_SECRET) return 'Defina SESSION_SECRET nas variáveis de ambiente da Vercel.';
  return null;
}

// ---------- sessão (token assinado com HMAC, sem estado no servidor) ----------
const sign = (data) => crypto.createHmac('sha256', env().secret).update(data).digest('base64url');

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

function readCookie(header, name) {
  for (const part of (header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function sessionCookie(value, maxAgeMs, secure) {
  const attrs = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

// ---------- limitação de tentativas de login ----------
// Em memória: funciona bem no servidor local; na Vercel cada instância tem a sua, então é só um freio parcial.
const attempts = new Map(); // ip -> { count, until }
const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;

function isLocked(ip) {
  const a = attempts.get(ip);
  if (a?.until > Date.now()) return true;
  if (a?.until) attempts.delete(ip);
  return false;
}

function registerFailure(ip) {
  const a = attempts.get(ip) || { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= MAX_ATTEMPTS) a.until = Date.now() + LOCK_MS;
  attempts.set(ip, a);
}

// ---------- jogos ----------
// Fonte: variável de ambiente JOGOS_JSON (usada na Vercel) ou o arquivo JOGOS_FILE / data/jogos.json (local).
async function readJogosSource() {
  if (process.env.JOGOS_JSON) return { raw: process.env.JOGOS_JSON, origem: 'variável JOGOS_JSON' };
  const file = path.resolve(ROOT, process.env.JOGOS_FILE || 'data/jogos.json');
  const origem = path.relative(ROOT, file);
  try {
    return { raw: await fs.readFile(file, 'utf8'), origem };
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(`Jogos não encontrados: crie ${origem} (veja data/jogos.example.json) ou defina JOGOS_JSON.`);
    }
    throw err;
  }
}

export async function loadBoloes() {
  const { raw, origem } = await readJogosSource();
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`JSON inválido em ${origem}: ${err.message}`);
  }
  // Formato principal: { boloes: [ { nome, jogos: [...] } ] }
  // Também aceita o formato simples { jogos: [...] } ou um array de jogos (vira um único grupo).
  let grupos;
  if (Array.isArray(data?.boloes)) grupos = data.boloes;
  else if (Array.isArray(data?.jogos)) grupos = [{ nome: 'Meus jogos', jogos: data.jogos }];
  else if (Array.isArray(data)) grupos = [{ nome: 'Meus jogos', jogos: data }];
  else throw new Error('Os jogos devem conter uma lista "boloes" (veja data/jogos.example.json).');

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
  return { id: i + 1, nome, numeros: nums.toSorted((a, b) => a - b) };
}

// ---------- rotas ----------
// Cada rota recebe { method, body, cookie, ip, secure } e devolve { status, json, setCookie? }.
const fail = (status, error) => ({ status, json: { error } });
const authed = (req) => verifyToken(readCookie(req.cookie, COOKIE));

export const routes = {
  login(req) {
    if (req.method !== 'POST') return fail(405, 'Método não permitido');
    const cfg = configError();
    if (cfg) return fail(500, cfg);
    if (isLocked(req.ip)) return fail(429, 'Muitas tentativas. Aguarde alguns minutos.');

    const { user, password } = env();
    const { usuario, senha } = req.body || {};
    // avalia os dois sempre, para não vazar qual campo está errado pelo tempo de resposta
    const okUser = safeEqual(usuario ?? '', user);
    const okPass = safeEqual(senha ?? '', password);
    if (!(okUser && okPass)) {
      registerFailure(req.ip);
      return fail(401, 'Usuário ou senha inválidos');
    }
    attempts.delete(req.ip);
    return {
      status: 200,
      json: { usuario: user },
      setCookie: sessionCookie(createToken(user), SESSION_TTL_MS, req.secure),
    };
  },

  logout(req) {
    if (req.method !== 'POST') return fail(405, 'Método não permitido');
    return { status: 200, json: { ok: true }, setCookie: sessionCookie('', 0, req.secure) };
  },

  me(req) {
    const session = authed(req);
    return session ? { status: 200, json: { usuario: session.u } } : fail(401, 'Não autenticado');
  },

  async jogos(req) {
    if (!authed(req)) return fail(401, 'Não autenticado');
    try {
      return { status: 200, json: { boloes: await loadBoloes() } };
    } catch (err) {
      return fail(500, err.message);
    }
  },
};

// Envia o resultado de uma rota numa resposta Node (http.ServerResponse) — serve para Express e Vercel.
export function send(res, result) {
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (result.setCookie) res.setHeader('Set-Cookie', result.setCookie);
  res.end(JSON.stringify(result.json));
}
