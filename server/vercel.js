// Adaptador das rotas para as funções serverless da Vercel (pasta api/).
import { routes, send } from './core.js';

export function vercelHandler(name) {
  return async function handler(req, res) {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress;
    const result = await routes[name]({
      method: req.method,
      body: req.body, // a Vercel já faz o parse do JSON
      cookie: req.headers.cookie,
      ip,
      secure: true, // a Vercel sempre serve por HTTPS
    });
    send(res, result);
  };
}
