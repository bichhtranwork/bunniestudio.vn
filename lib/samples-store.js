'use strict';
// Danh sách sample: lưu ở key "samples/list.json" trong lớp lưu trữ (Netlify Blobs hoặc thư mục máy).
// Lần đầu: khởi tạo từ content/samples-seed.json (các mẫu có sẵn trong public/samples).
const fs = require('fs');
const crypto = require('crypto');

const LIST = 'samples/list.json';
const newId = () => crypto.randomBytes(6).toString('hex');

module.exports = function createSamplesStore({ storage, seedFile }) {
  async function load() {
    let items = await storage.getJSON(LIST);
    if (!items) {
      items = JSON.parse(fs.readFileSync(seedFile, 'utf8')).map((s) => ({ id: newId(), hidden: false, title: '', hideName: false, ...s }));
      await storage.setJSON(LIST, items);
    }
    return items;
  }
  const save = (items) => storage.setJSON(LIST, items);

  return {
    all: load,
    async visible() { return (await load()).filter((s) => !s.hidden); },
    async add(item) { const items = await load(); item.id = item.id || newId(); items.unshift(item); await save(items); return item; },
    async update(id, patch) { const items = await load(); const it = items.find((s) => s.id === id); if (it) { Object.assign(it, patch); await save(items); } return it; },
    async remove(id) {
      const items = await load(); const it = items.find((s) => s.id === id); if (!it) return;
      await save(items.filter((s) => s.id !== id));
      // Chỉ xóa file đã upload (đường dẫn /uploads/...), không đụng mẫu có sẵn trong repo.
      for (const k of ['src', 'thumb', 'poster']) {
        if (it[k] && it[k].startsWith('/uploads/')) await storage.remove(it[k].slice('/uploads/'.length)).catch(() => {});
      }
    },
    // Đổi chỗ với mẫu gần nhất cùng nhóm theo hướng dir (-1 lên, +1 xuống).
    async move(id, dir) {
      const items = await load(); const i = items.findIndex((s) => s.id === id); if (i < 0) return;
      let j = i + dir;
      while (j >= 0 && j < items.length && items[j].category !== items[i].category) j += dir;
      if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]]; await save(items);
    },
  };
};
