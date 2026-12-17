'use strict';
// Lớp lưu trữ dùng chung cho sample upload và bản dự phòng brief.
// - Trên Netlify: Netlify Blobs (kho lưu trữ bền vững của Netlify).
// - Chạy trên máy: thư mục DATA_DIR (mặc định ./data).
const fs = require('fs');
const path = require('path');

function fsStorage(baseDir) {
  const full = (key) => {
    const p = path.resolve(baseDir, key);
    if (!p.startsWith(path.resolve(baseDir) + path.sep)) throw new Error('bad key');
    return p;
  };
  return {
    kind: 'fs',
    async getJSON(key) { try { return JSON.parse(fs.readFileSync(full(key), 'utf8')); } catch { return null; } },
    async setJSON(key, val) {
      const p = full(key); fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p + '.tmp', JSON.stringify(val)); fs.renameSync(p + '.tmp', p);
    },
    async getFile(key) {
      try {
        const p = full(key);
        const meta = JSON.parse(fs.readFileSync(p + '.meta', 'utf8'));
        return { data: fs.readFileSync(p), contentType: meta.contentType };
      } catch { return null; }
    },
    async setFile(key, buf, contentType) {
      const p = full(key); fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, buf); fs.writeFileSync(p + '.meta', JSON.stringify({ contentType }));
    },
    async remove(key) { const p = full(key); fs.rmSync(p, { force: true }); fs.rmSync(p + '.meta', { force: true }); },
  };
}

function blobsStorage(name) {
  const { getStore } = require('@netlify/blobs');
  const store = () => getStore({ name, consistency: 'strong' });
  return {
    kind: 'blobs',
    async getJSON(key) { return (await store().get(key, { type: 'json' })) ?? null; },
    async setJSON(key, val) { await store().setJSON(key, val); },
    async getFile(key) {
      const r = await store().getWithMetadata(key, { type: 'arrayBuffer' });
      return r ? { data: Buffer.from(r.data), contentType: (r.metadata && r.metadata.contentType) || 'application/octet-stream' } : null;
    },
    async setFile(key, buf, contentType) { await store().set(key, buf, { metadata: { contentType } }); },
    async remove(key) { await store().delete(key); },
  };
}

// Netlify Functions (dạng mới) có sẵn biến NETLIFY_BLOBS_CONTEXT; chạy trên máy thì dùng thư mục data/.
const onNetlify = () => !!(process.env.NETLIFY_BLOBS_CONTEXT || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
function createStorage({ dataDir }) {
  return onNetlify() ? blobsStorage('bunnie') : fsStorage(dataDir);
}

module.exports = { createStorage, onNetlify };
