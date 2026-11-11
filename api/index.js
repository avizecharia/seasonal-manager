// נקודת כניסה ל-Vercel: מעביר את הבקשות ל-NestJS (נבנה ל-dist/apps/api/main.js).
const m = require('../dist/apps/api/main.js');
module.exports = m.default || m;
