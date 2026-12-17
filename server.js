'use strict';
// Chạy website trên máy: npm start → http://localhost:3000
const app = require('./lib/app');
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bunnie Studio đang chạy tại http://localhost:${PORT}`));
