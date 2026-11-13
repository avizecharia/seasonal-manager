# ניהול עסק - ארבעת המינים, מצות ועוד

מערכת ניהול לעסק סיטונאי של ארבעת המינים, מצות ומוצרי חג נוספים. ממשק בעברית (RTL), עובד בטלפון ובמחשב.

**שלב נוכחי (2):** PostgreSQL אמיתי עם מיגרציות ו-seed, מסך מלאי מחובר למסד, וטופס קבלת סחורה (רגילה / קונסיגנציה עם אחוז לכל קבלה) שיוצר קרטונים.

## מבנה
- `apps/client` - React + TypeScript (Vite)
- `apps/server` - NestJS + TypeScript
- ארכיטקטורה ושכבות (Route → Controller → Service → DAL → Helpers): [docs/architecture.md](docs/architecture.md)
- `libs/shared-types` - מודל הנתונים המשותף
- `docs/` - בריף, תוכנית, יומן פרומפטים, רשימת סקירה (עבודה לפי מתודולוגיית הקורס)

## מודל הנתונים
קטגוריית מוצרים, עונה (קטגוריה + שנה, למשל "מצות 2026"), ספק, מוצר (שייך לקטגוריה; בארבעת המינים: מין + דרגה), קרטון, קבלת סחורה (רגילה או קונסיגנציה עם אחוז), לקוח, מכירה (במקום / הזמנה מראש / באשראי, עם דריסת מחיר), תשלום (לקוחות וספקים עד 90 יום). מלאי ומכירות שייכים לעונה; לקוחות, ספקים ויתרות חוצים עונות. הטיפוסים ב-`libs/shared-types`, ישויות TypeORM ב-`apps/server/src/app/entities`.

## מסד נתונים
צריך PostgreSQL. שלוש דרכים, כולן חינמיות:
1. **Docker:** `docker compose up -d` (משתמש ב-`docker-compose.yml`).
2. **בלי Docker:** `npm run db:embedded` (PostgreSQL מקומי לפיתוח, משאיר חלון פתוח).
3. **ענן, Neon (שכבה חינמית):** נרשמים ב-neon.tech, יוצרים פרויקט, מעתיקים את ה-connection string.

מגדירים משתנה סביבה `DATABASE_URL` (דוגמאות ב-`.env.example`). בהפעלה הראשונה השרת מריץ את המיגרציות לבד וטוען נתוני דמה למסד ריק (כבוי עם `SEED_DEMO=false`). אין סיסמאות בקוד: בלי הגדרה השרת נעצר עם הודעה ברורה.

## הרצה
דרישות: Node 20+ ו-npm.

```bash
npm install
export DATABASE_URL=postgres://seasonal:seasonal_dev_only@localhost:5432/seasonal
npx nx serve server    # http://localhost:3000/api/inventory
npx nx serve client    # http://localhost:4200 (מעביר /api ל-3000)
```
פותחים את `http://localhost:4200` בדפדפן, או מהטלפון באותה רשת.

## בנייה ובדיקות
```bash
npx nx run-many -t build,test
```
בדיקות האינטגרציה מול PostgreSQL רצות רק כש-`DATABASE_URL` מוגדר (כל אחת בסכמה זמנית משלה שנמחקת בסוף). בלי המשתנה הן מדולגות.

## API
- `GET /api/seasons`, `GET /api/suppliers`, `GET /api/products?seasonId=`
- `GET /api/inventory?seasonId=`
- `POST /api/goods-receipts` - יוצר קבלה וקרטונים בטרנזקציה. הוולידציה משותפת לשרת ולטופס (`libs/shared-types`).


<!-- redeploy trigger: ship main after PR #43 -->


<!-- redeploy trigger: ship main after PR #47 -->


<!-- redeploy trigger 2: ship main after PR #47 -->
<!-- redeploy trigger 3: ship main after PR #51 -->
