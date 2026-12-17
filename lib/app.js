'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const compression = require('compression');
const { marked } = require('marked');
const crypto = require('crypto');
const createSamplesStore = require('./samples-store');
const adminRouter = require('./admin');
const { createStorage, onNetlify } = require('./storage');

// Tìm thư mục gốc dự án (chạy trên máy: thư mục repo; trên Netlify Function: nơi chứa views/ và content/).
const HERE = typeof __dirname === 'string' ? __dirname : process.cwd();
const ROOT = [process.env.LAMBDA_TASK_ROOT, path.resolve(HERE, '..'), process.cwd(), path.resolve(HERE, '../..')]
  .filter(Boolean).find((d) => fs.existsSync(path.join(d, 'views')) && fs.existsSync(path.join(d, 'content')));
if (!ROOT) throw new Error('Không tìm thấy thư mục views/ và content/');
const CONTENT = path.join(ROOT, 'content');
const SITE_URL = process.env.SITE_URL || 'https://bunniestudio.vn';
const storage = createStorage({ dataDir: path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data')) });
const store = createSamplesStore({ storage, seedFile: path.join(CONTENT, 'samples-seed.json') });

const readJSON = (f) => JSON.parse(fs.readFileSync(path.join(CONTENT, f), 'utf8'));

// Nội dung đọc lại mỗi request khi dev để sửa JSON thấy ngay; production đọc 1 lần.
const isProd = process.env.NODE_ENV === 'production' || onNetlify();
let cache = null;
function content() {
  if (cache && isProd) return cache;
  const pricing = readJSON('pricing.json');
  const blogIndex = readJSON('blog/index.json');
  cache = {
    pricing,
    booking: readJSON('booking.json'),
    form: readJSON('brief-form.json'),
    faq: readJSON('faq.json'),
    contact: readJSON('contact.json'),
    site: readJSON('site.json'),
    samples: readJSON('samples.json'),
    rules: parseRules(fs.readFileSync(path.join(CONTENT, 'rules-source.md'), 'utf8')),
    blogIndex,
  };
  return cache;
}

// Tách file Rules thành: quy trình (6 bước) và điều khoản (7 nhóm).
function parseRules(md) {
  const [processPart, termsPart] = md.split(/^# \*\*2\./m);
  const steps = [];
  const stepRe = /\*\*BƯỚC (\d+): ([^*]+)\*\*\n([\s\S]*?)(?=\n\*\*BƯỚC|\n# |$)/g;
  let m;
  while ((m = stepRe.exec(processPart))) {
    steps.push({ n: Number(m[1]), title: m[2].trim(), html: marked.parse(m[3].replace(/^> ?/gm, '').trim()) });
  }
  const terms = [];
  const termRe = /### \*\*(\d+)\. ([^*]+)\*\*\n([\s\S]*?)(?=\n### |$)/g;
  while ((m = termRe.exec(termsPart || ''))) {
    terms.push({ n: Number(m[1]), title: m[2].trim(), html: marked.parse(m[3].replace(/^> ?/gm, '').trim()) });
  }
  return { steps, terms };
}

function readBlogPost(slug) {
  const file = path.join(CONTENT, 'blog', `${slug}.md`);
  if (!/^[a-z0-9-]+$/.test(slug) || !fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, 'utf8');
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  if (fm) fm[1].split('\n').forEach((l) => { const i = l.indexOf(':'); meta[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^"|"$/g, ''); });
  const body = raw.slice(fm ? fm[0].length : 0).replace(/\\([-.^>_])/g, '$1');
  return { ...meta, html: marked.parse(body) };
}

const app = express();
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(ROOT, 'views'));
app.set('trust proxy', 1);
app.use(compression());
app.use('/api', express.json({ limit: '50kb' }));

// Chặn bot huấn luyện AI ở tầng HTTP cho ảnh/video sample.
const AI_BOTS = /(GPTBot|ChatGPT-User|CCBot|ClaudeBot|Claude-Web|anthropic-ai|Google-Extended|PerplexityBot|Bytespider|Amazonbot|Applebot-Extended|FacebookBot|meta-externalagent|Diffbot|Omgilibot|ImagesiftBot|cohere-ai|YouBot)/i;
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', req.path.startsWith('/samples/') ? 'noai, noimageai, noimageindex' : 'noai, noimageai');
  if (AI_BOTS.test(req.get('user-agent') || '')) return res.status(403).send('Forbidden');
  next();
});

// Trên Netlify, file tĩnh trong public/ do CDN phục vụ; dòng này dùng khi chạy trên máy.
app.use(express.static(path.join(ROOT, 'public'), { maxAge: isProd ? '7d' : 0, extensions: ['html'] }));
// Ảnh upload từ /admin (lưu trong Netlify Blobs hoặc thư mục data/).
app.get('/uploads/*', async (req, res, next) => {
  const key = req.params[0];
  if (!/^samples\/[\w.-]+$/.test(key)) return next();
  const f = await storage.getFile(key).catch(() => null);
  if (!f) return next();
  res.set({ 'Content-Type': f.contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Robots-Tag': 'noai, noimageai, noimageindex' });
  res.send(f.data);
});
app.use('/admin', adminRouter({ store, storage, categories: readJSON('samples.json').categories.filter((k) => k.id !== 'edit-video'), isProd }));

const fmt = (n) => (n >= 1000000 ? `${(n / 1000000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}tr` : `${Math.round(n / 1000)}k`);
app.locals.money = (min, max) => (min === max ? fmt(min) : `${fmt(min)} – ${fmt(max)}`);
app.locals.SITE_URL = SITE_URL;

app.get('/', async (req, res, next) => {
  try { res.render('index', { c: { ...content(), sampleItems: await store.visible() }, page: 'home' }); } catch (e) { next(e); }
});

app.get('/blog', (req, res) => res.render('blog-index', { c: content(), page: 'blog' }));
app.get('/blog/:slug', (req, res, next) => {
  const post = readBlogPost(req.params.slug);
  if (!post) return next();
  res.render('blog-post', { c: content(), page: 'blog', post });
});

app.get('/robots.txt', (req, res) => {
  const bots = ['GPTBot', 'ChatGPT-User', 'CCBot', 'ClaudeBot', 'Claude-Web', 'anthropic-ai', 'Google-Extended', 'PerplexityBot', 'Bytespider', 'Amazonbot', 'Applebot-Extended', 'FacebookBot', 'meta-externalagent', 'Diffbot', 'ImagesiftBot', 'cohere-ai'];
  res.type('text/plain').send(
    bots.map((b) => `User-agent: ${b}\nDisallow: /`).join('\n\n') +
      `\n\nUser-agent: Googlebot-Image\nDisallow: /samples/\n\nUser-agent: *\nDisallow: /admin\nDisallow: /samples/\nDisallow: /uploads/\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const urls = ['/', '/blog', ...content().blogIndex.map((p) => `/blog/${p.slug}`)];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${SITE_URL}${u}</loc></url>`).join('')}</urlset>`);
});

// Giới hạn tần suất gọi API công khai (chống spam): 20 lượt / 10 phút / IP.
const hits = new Map();
function rateLimit(req, res, next) {
  const k = req.ip, now = Date.now(), h = (hits.get(k) || []).filter((t) => now - t < 10 * 6e4);
  if (h.length >= 20) return res.status(429).json({ ok: false, error: 'rate' });
  h.push(now); hits.set(k, h); next();
}

// ---- Lịch trống: đọc Google Sheet (CSV công khai). Cache 5 phút.
let availCache = { at: 0, data: null };
app.get('/api/availability', async (req, res) => {
  const url = process.env.AVAILABILITY_CSV_URL;
  if (!url) return res.json({ configured: false, days: {} });
  if (availCache.data && Date.now() - availCache.at < 5 * 60 * 1000) return res.json(availCache.data);
  try {
    const r = await fetch(url, { redirect: 'follow' });
    const csv = await r.text();
    const days = {};
    const map = { 'trống': 'open', 'còn ít': 'limited', 'kín': 'full' };
    csv.split(/\r?\n/).slice(1).forEach((line) => {
      const [d, s] = line.split(',').map((x) => (x || '').replace(/^"|"$/g, '').trim());
      const st = map[(s || '').toLowerCase()];
      const a = d && d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // 15/11/2026
      const b = d && d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);     // 2026-11-15
      const k = a ? `${a[3]}-${a[2].padStart(2, '0')}-${a[1].padStart(2, '0')}` : b ? `${b[1]}-${b[2].padStart(2, '0')}-${b[3].padStart(2, '0')}` : null;
      if (k && st) days[k] = st;
    });
    availCache = { at: Date.now(), data: { configured: true, days } };
    res.json(availCache.data);
  } catch (e) {
    res.json({ configured: false, days: {}, error: 'fetch_failed' });
  }
});

// ---- Kiểm tra link brief đã mở quyền "Bất kỳ ai có đường liên kết" chưa.
app.post('/api/check-link', rateLimit, async (req, res) => {
  let u;
  try { u = new URL(String(req.body.url || '')); } catch { return res.json({ ok: false, reason: 'invalid' }); }
  if (!/^https?:$/.test(u.protocol)) return res.json({ ok: false, reason: 'invalid' });
  const isGoogle = /(^|\.)google\.com$/.test(u.hostname);
  if (!isGoogle) return res.json({ ok: true, reason: 'not_google' });
  try {
    const sheet = u.pathname.match(/\/spreadsheets\/d\/([\w-]+)/);
    const doc = u.pathname.match(/\/document\/d\/([\w-]+)/);
    const target = sheet ? `https://docs.google.com/spreadsheets/d/${sheet[1]}/export?format=csv`
      : doc ? `https://docs.google.com/document/d/${doc[1]}/export?format=txt` : u.toString();
    const r = await fetch(target, { redirect: 'manual' });
    const loc = r.headers.get('location') || '';
    const isPrivate = /accounts\.google\.com|ServiceLogin/.test(loc) || r.status === 401 || r.status === 403 || r.status === 404;
    res.json({ ok: !isPrivate, reason: isPrivate ? 'private' : 'public' });
  } catch {
    res.json({ ok: true, reason: 'unchecked' });
  }
});

// ---- Nhận thông tin khách: chuyển tới Google Apps Script (ghi Sheet + gửi email).
app.post('/api/contact', rateLimit, async (req, res) => {
  const b = req.body || {};
  const phone = String(b.phone || '').replace(/[^\d+]/g, '');
  if (!/^\+?\d{9,12}$/.test(phone)) return res.status(400).json({ ok: false, error: 'phone' });
  const entry = {
    at: new Date().toISOString(),
    phone,
    briefUrl: String(b.briefUrl || '').slice(0, 500),
    summary: String(b.summary || '').slice(0, 2000),
  };
  const hook = process.env.APPS_SCRIPT_URL;
  // Luôn lưu bản dự phòng trên máy chủ, phòng khi Google Sheet lỗi.
  try {
    await storage.setJSON(`briefs/${entry.at.replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}.json`, entry);
  } catch (e) { console.error('[contact] backup failed', e.message); }
  if (!hook) return res.json({ ok: true });
  try {
    const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...entry, token: process.env.APPS_SCRIPT_TOKEN || '' }), redirect: 'follow' });
    const out = await r.json().catch(() => ({}));
    if (!out.ok) throw new Error(out.error || 'apps_script');
  } catch (e) {
    console.error('[contact] Apps Script lỗi, brief vẫn được lưu dự phòng:', e.message);
  }
  res.json({ ok: true });
});

app.use((req, res) => res.status(404).render('404', { c: content(), page: '404' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).send('Có lỗi xảy ra, bạn thử lại sau nhé.'); });

module.exports = app;
