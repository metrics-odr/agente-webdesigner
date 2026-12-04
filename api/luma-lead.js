// Repassa o lead do formulário ao webhook do Luma sem expor a URL (que leva o token) no navegador.
// A URL fica na variável de ambiente LUMA_LEAD_WEBHOOK_URL (Vercel). Nunca commitar o valor.
const ALLOWED_ORIGINS = new Set([
  'https://metodo-odr.vercel.app',
  'https://meus-sites-omega.vercel.app',
  'https://meus-sites-metrics-odr.vercel.app',
]);
const MAX_BYTES = 32 * 1024;

export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (origin && !ALLOWED_ORIGINS.has(origin)) return res.status(403).json({ ok: false });

  const target = process.env.LUMA_LEAD_WEBHOOK_URL;
  if (!target) return res.status(500).json({ ok: false, erro: 'destino não configurado' });

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ ok: false });
  if (JSON.stringify(body).length > MAX_BYTES) return res.status(413).json({ ok: false });

  // IP e user agent vêm do servidor (o navegador não vê o IP). Usados na API de Conversões.
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const payload = {
    ...body,
    ip: fwd || req.socket?.remoteAddress || null,
    user_agent: req.headers['user-agent'] || body.user_agent || null,
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!r.ok) return res.status(502).json({ ok: false, status: r.status });
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(502).json({ ok: false });
  } finally {
    clearTimeout(timer);
  }
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}
