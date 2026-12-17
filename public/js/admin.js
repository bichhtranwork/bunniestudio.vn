// Trang quản trị: xử lý ảnh trên trình duyệt (thu nhỏ, watermark, WebP) rồi tải lên từng ảnh.
(() => {
  'use strict';
  const form = document.querySelector('[data-add-form]');
  if (!form) return;
  const btn = form.querySelector('[data-add-submit]'), msg = form.querySelector('[data-add-msg]');
  const say = (t, err) => { msg.hidden = false; msg.textContent = t; msg.classList.toggle('is-err', !!err); };

  const loadImage = (file) => new Promise((ok, bad) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); bad(new Error(`Không đọc được ảnh "${file.name}".`)); };
    img.src = url;
  });
  const toWebp = (canvas, q) => new Promise((ok) => canvas.toBlob(ok, 'image/webp', q));
  const b64 = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(blob); });

  function draw(img, max, mark) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
    if (mark) {
      const fs = Math.max(14, Math.round(Math.min(w, h) * 0.028)), pad = fs * 1.1;
      g.font = `700 ${fs}px Helvetica, Arial, sans-serif`; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillText('© Bunnie Studio', w - pad + 1, h - pad + 1);
      g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText('© Bunnie Studio', w - pad, h - pad);
    }
    return c;
  }
  async function processImage(file) {
    const img = await loadImage(file);
    const full = draw(img, 1600, true);
    let q = 0.82, blob = await toWebp(full, q);
    while (blob && blob.size > 2.4 * 1024 * 1024 && q > 0.45) { q -= 0.12; blob = await toWebp(full, q); }
    if (!blob || blob.type !== 'image/webp') throw new Error('Trình duyệt này chưa hỗ trợ WebP. Bạn dùng Chrome, Edge hoặc Safari bản mới nhé.');
    const thumbCanvas = document.createElement('canvas');
    const s = Math.min(1, 720 / Math.max(full.width, full.height));
    thumbCanvas.width = Math.round(full.width * s); thumbCanvas.height = Math.round(full.height * s);
    thumbCanvas.getContext('2d').drawImage(full, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumb = await toWebp(thumbCanvas, 0.76);
    return { full: await b64(blob), thumb: await b64(thumb), w: full.width, h: full.height };
  }
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    const d = await r.json().catch(() => ({ ok: false, error: 'Máy chủ không phản hồi đúng.' }));
    if (!d.ok) throw new Error(d.error || 'Có lỗi khi tải lên.');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const base = { category: f.get('category'), title: f.get('title'), hideName: !!f.get('hideName') };
    const files = form.querySelector('[name=files]').files, cover = form.querySelector('[name=cover]').files[0];
    const link = String(f.get('videoUrl') || '').trim();
    if (!base.category) return say('Bạn chưa chọn nhóm sample.', true);
    if (!files.length && !link) return say('Bạn chưa chọn ảnh hoặc dán link video.', true);
    btn.disabled = true;
    let done = 0;
    try {
      for (const file of files) {
        btn.textContent = `Đang xử lý ảnh ${done + 1}/${files.length}…`;
        await post('/admin/upload-image', { ...base, image: await processImage(file) });
        done++;
      }
      if (link) {
        btn.textContent = 'Đang thêm video…';
        await post('/admin/add-video', { ...base, videoUrl: link, cover: cover ? await processImage(cover) : null });
        done++;
      }
      location.href = `/admin?msg=${encodeURIComponent(`Đã thêm ${done} sample.`)}#nhom-${base.category}`;
    } catch (err) {
      say(`${done ? `Đã thêm ${done} sample. ` : ''}${err.message}`, true);
      btn.disabled = false; btn.textContent = 'Thêm sample';
    }
  });

  // Xác nhận trước khi xóa (thay cho hộp thoại confirm mặc định)
  document.querySelectorAll('form[data-confirm]').forEach((fm) => {
    fm.addEventListener('submit', (e) => {
      const b = fm.querySelector('button');
      if (b.dataset.armed) return;
      e.preventDefault(); b.dataset.armed = '1'; b.textContent = 'Bấm lần nữa để xóa';
      setTimeout(() => { delete b.dataset.armed; b.textContent = 'Xóa'; }, 4000);
    });
  });
})();
