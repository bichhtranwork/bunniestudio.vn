// Netlify Function (dạng mới): chạy phần động của website (trang HTML, /admin, /api, /uploads).
// File tĩnh trong public/ được ưu tiên phục vụ trực tiếp (preferStatic).
import { createRequire } from 'node:module';

// Nạp code CommonJS trong lib/ nguyên trạng (lib/** được đưa kèm function qua included_files trong netlify.toml).
const require = createRequire(import.meta.url);
const serverless = require('serverless-http');
const app = require('../../lib/app.js');

const handler = serverless(app, { binary: ['image/*', 'application/octet-stream'] });

export default async (req, context) => {
  const url = new URL(req.url);
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const buf = hasBody ? Buffer.from(await req.arrayBuffer()) : null;
  const headers = Object.fromEntries(req.headers);
  if (context && context.ip) headers['x-forwarded-for'] = context.ip;
  const multi = {};
  for (const [k, v] of url.searchParams) (multi[k] ||= []).push(v);

  const r = await handler({
    httpMethod: req.method,
    path: url.pathname,
    headers,
    queryStringParameters: Object.fromEntries(url.searchParams),
    multiValueQueryStringParameters: multi,
    body: buf && buf.length ? buf.toString('base64') : null,
    isBase64Encoded: !!(buf && buf.length),
  }, {});

  const out = new Headers();
  for (const [k, v] of Object.entries(r.headers || {})) if (v != null) out.set(k, String(v));
  for (const [k, vs] of Object.entries(r.multiValueHeaders || {})) for (const v of [].concat(vs)) out.append(k, String(v));
  const body = [204, 304].includes(r.statusCode) || req.method === 'HEAD' ? null
    : r.isBase64Encoded ? Buffer.from(r.body || '', 'base64') : r.body;
  return new Response(body, { status: r.statusCode, headers: out });
};

export const config = { path: '/*', preferStatic: true };
