'use strict';
// Trang quản trị /admin: đăng nhập bằng mật khẩu, thêm/sắp xếp/ẩn/xóa sample.
// Ảnh được thu nhỏ, đóng watermark và đổi sang WebP ngay trên trình duyệt (public/js/admin.js),
// máy chủ chỉ kiểm tra rồi lưu vào lớp lưu trữ (Netlify Blobs hoặc thư mục máy).
const crypto = require('crypto');
const express = require('express');

const COOKIE = 'bs_admin';
const SESSION_HOURS = 12;
const MAX_IMAGE_BYTES = 2.6 * 1024 * 1024; // giữ request dưới giới hạn 6MB của Netlify Functions

module.exports = function adminRouter({ store, storage, categories, isProd }) {
  const router = express.Router();
  const PASSWORD = process.env.ADMIN_PASSWORD || '';
  // Trên Netlify mỗi lần gọi có thể chạy ở máy khác, nên SESSION_SECRET bắt buộc phải đặt cố định.
  const SECRET = process.env.SESSION_SECRET || (isProd ? '' : 'dev-only-secret');
  const locked = !PASSWORD || !SECRET;
  if (locked) console.warn('[admin] Chưa đặt ADMIN_PASSWORD hoặc SESSION_SECRET, trang /admin bị khóa.');

  /* ---------- Phiên đăng nhập (cookie ký HMAC) ---------- */
  const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('hex');
  const makeToken = () => { const exp = String(Date.now() + SESSION_HOURS * 36e5); return `${exp}.${sign(exp)}`; };
  const readCookie = (req) => {
    const m = (req.headers.cookie || '').match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
    return m ? decodeURIComponent(m[1]) : '';
  };
  const validToken = (t) => {
    if (locked) return false;
    const [exp, sig] = (t || '').split('.');
    if (!exp || !sig || Number(exp) < Date.now()) return false;
    const a = Buffer.from(sig), b = Buffer.from(sign(exp));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  const setCookie = (res, val, maxAge) => res.setHeader('Set-Cookie',
    `${COOKIE}=${encodeURIComponent(val)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isProd ? '; Secure' : ''}`);

  const isApi = (req) => req.is('application/json');
  const requireAuth = (req, res, next) => {
    if (validToken(readCookie(req))) return next();
    return isApi(req) ? res.status(401).json({ ok: false, error: 'Phiên đăng nhập đã hết, bạn đăng nhập lại nhé.' }) : res.redirect('/admin/login');
  };
  // Chặn gửi form từ trang khác (CSRF): POST phải đến từ cùng origin.
  const sameOrigin = (req, res, next) => {
    const o = req.get('origin');
    if (o && new URL(o).host !== req.get('host')) return res.status(403).send('Forbidden');
    next();
  };

  // Giới hạn đăng nhập sai: 5 lần / 15 phút / IP.
  const attempts = new Map();
  const tooMany = (ip) => { const a = attempts.get(ip); return a && a.n >= 5 && Date.now() - a.t < 15 * 6e4; };
  const fail = (ip) => { const a = attempts.get(ip); attempts.set(ip, a && Date.now() - a.t < 15 * 6e4 ? { n: a.n + 1, t: a.t } : { n: 1, t: Date.now() }); };

  router.use((req, res, next) => { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(express.urlencoded({ extended: false, limit: '20kb' }));
  router.use(express.json({ limit: '6mb' }));

  router.get('/login', (req, res) => res.render('admin/login', { error: null, locked }));
  router.post('/login', sameOrigin, (req, res) => {
    const ip = req.ip;
    if (locked) return res.render('admin/login', { error: null, locked: true });
    if (tooMany(ip)) return res.status(429).render('admin/login', { error: 'Sai quá nhiều lần. Bạn thử lại sau 15 phút nhé.', locked: false });
    const a = crypto.createHash('sha256').update(String(req.body.password || '')).digest();
    const b = crypto.createHash('sha256').update(PASSWORD).digest();
    if (!crypto.timingSafeEqual(a, b)) { fail(ip); return res.status(401).render('admin/login', { error: 'Mật khẩu chưa đúng.', locked: false }); }
    attempts.delete(ip);
    setCookie(res, makeToken(), SESSION_HOURS * 3600);
    res.redirect('/admin');
  });
  router.post('/logout', sameOrigin, (req, res) => { setCookie(res, '', 0); res.redirect('/admin/login'); });

  /* ---------- Danh sách ---------- */
  router.get('/', requireAuth, async (req, res, next) => {
    try { res.render('admin/index', { items: await store.all(), categories, msg: req.query.msg || '' }); } catch (e) { next(e); }
  });

  /* ---------- Thêm sample ---------- */
  const catOk = (c) => categories.some((k) => k.id === c);
  const meta = (b) => ({ category: b.category, title: String(b.title || '').slice(0, 120), hideName: !!b.hideName, hidden: false });

  // Nhận ảnh WebP (base64) đã xử lý trên trình duyệt, kiểm tra đúng là WebP rồi lưu.
  async function saveImage(img, base) {
    if (!img || typeof img.full !== 'string' || typeof img.thumb !== 'string') throw new Error('Thiếu dữ liệu ảnh.');
    const full = Buffer.from(img.full, 'base64'), thumb = Buffer.from(img.thumb, 'base64');
    const isWebp = (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
    if (!isWebp(full) || !isWebp(thumb)) throw new Error('File ảnh không hợp lệ.');
    if (full.length > MAX_IMAGE_BYTES) throw new Error('Ảnh quá nặng sau khi nén. Bạn thử ảnh nhỏ hơn nhé.');
    await storage.setFile(`samples/${base}.webp`, full, 'image/webp');
    await storage.setFile(`samples/${base}-sm.webp`, thumb, 'image/webp');
    const w = Math.max(1, Math.min(4000, Number(img.w) || 1)), h = Math.max(1, Math.min(4000, Number(img.h) || 1));
    return { w, h, src: `/uploads/samples/${base}.webp`, thumb: `/uploads/samples/${base}-sm.webp` };
  }
  const newBase = (cat) => `${cat}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  router.post('/upload-image', requireAuth, sameOrigin, async (req, res) => {
    try {
      const b = req.body || {};
      if (!catOk(b.category)) throw new Error('Bạn chưa chọn nhóm sample.');
      const img = await saveImage(b.image, newBase(b.category));
      await store.add({ ...meta(b), type: 'image', ...img });
      res.json({ ok: true });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
  });

  // Nhận link Google Drive / YouTube → link nhúng.
  function embedFrom(url) {
    try {
      const u = new URL(url);
      const drive = u.hostname.endsWith('drive.google.com') && ((u.pathname.match(/\/file\/d\/([\w-]+)/) || [])[1] || u.searchParams.get('id'));
      if (drive) return { embed: `https://drive.google.com/file/d/${drive}/preview` };
      const yt = /youtu\.be$/.test(u.hostname) ? u.pathname.slice(1) : u.hostname.endsWith('youtube.com') ? (u.searchParams.get('v') || (u.pathname.match(/\/(?:shorts|embed)\/([\w-]+)/) || [])[1]) : null;
      if (yt && /^[\w-]{6,20}$/.test(yt)) return { embed: `https://www.youtube-nocookie.com/embed/${yt}`, ytThumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
    } catch { /* bỏ qua */ }
    return null;
  }

  router.post('/add-video', requireAuth, sameOrigin, async (req, res) => {
    try {
      const b = req.body || {};
      if (!catOk(b.category)) throw new Error('Bạn chưa chọn nhóm sample.');
      const e = embedFrom(String(b.videoUrl || '').trim());
      if (!e) throw new Error('Link video chưa đúng. Hãy dán link Google Drive hoặc YouTube.');
      const item = { ...meta(b), type: 'embed', embed: e.embed, w: 16, h: 9 };
      if (b.cover) { const c = await saveImage(b.cover, newBase(b.category) + '-cover'); Object.assign(item, { poster: c.thumb, w: c.w, h: c.h }); }
      else if (e.ytThumb) item.poster = e.ytThumb;
      await store.add(item);
      res.json({ ok: true });
    } catch (err) { res.status(400).json({ ok: false, error: err.message }); }
  });

  /* ---------- Thao tác từng sample ---------- */
  router.post('/item/:id/:action', requireAuth, sameOrigin, async (req, res, next) => {
    try {
      const { id, action } = req.params;
      const it = (await store.all()).find((s) => s.id === id);
      if (!it) return res.redirect('/admin');
      if (action === 'up') await store.move(id, -1);
      else if (action === 'down') await store.move(id, 1);
      else if (action === 'hide') await store.update(id, { hidden: !it.hidden });
      else if (action === 'delete') await store.remove(id);
      else if (action === 'edit') await store.update(id, { title: String(req.body.title || '').slice(0, 120), hideName: req.body.hideName === 'on' });
      res.redirect(`/admin#nhom-${it.category}`);
    } catch (e) { next(e); }
  });

  return router;
};
