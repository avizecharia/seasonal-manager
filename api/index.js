// נקודת כניסה ל-Vercel: מעביר את הבקשות ל-NestJS (נבנה ל-dist/apps/server/main.js).
const m = require('../dist/apps/server/main.js');
module.exports = m.default || m;
