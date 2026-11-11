# ארכיטקטורה: חמש שכבות, בשרת ובלקוח

בשני צדי המערכת אותו סדר שכבות. הקריאה זורמת רק כלפי מטה: **Route → Controller → Service → DAL → Helpers**. שם התיקייה זהה לשם השכבה כדי שיהיה קל להראות למורה.

| שכבה | תפקיד | שרת (`apps/server/src/app/`) | לקוח (`apps/client/src/app/`) |
|---|---|---|---|
| Route | מיפוי כתובת לדף/בקר | `routes/routes.ts` (כתובות ה-API) | `routes/paths.ts`, `routes/app-routes.tsx` (react-router) |
| Controller | מקבל קלט, מאמת, קורא ל-Service | `controllers/*.controller.ts` | `controllers/*.controller.ts` (hooks עם מצב הטופס והטעינה) |
| Service | חוקי העסק | `services/*.service.ts` (404/400, בדיקות שייכות) | `services/*.service.ts` (פעולות מול ה-API) |
| DAL | הגישה היחידה למסד / לרשת | `dal/*.dal.ts` (TypeORM, טרנזקציה) | `dal/http.ts` (getJson, postJson) |
| Helpers | פונקציות קטנות טהורות | `helpers/` (ממפים, חלוקה לחבילות, `JoiValidationPipe`) | `helpers/` (המרת טופס, אחסון מקומי) |

רכיבי תצוגה: `components/` (כולל `components/ui/` לרכיבים גנריים: `DataTable` (תיקייה: DataTable, TableHead, TableBody, use-sort), `ComboBox`) ו-`views/` (דפים שמחברים בקר לרכיבים). מודל נתונים: `entities/` ו-`database/` בשרת.

## כללי השכבות
- Controller לא מדבר עם TypeORM ולא מכיל חוקי עסק. Service לא יודע על HTTP.
- רק DAL נוגע במסד (שרת) או ב-`fetch` (לקוח).
- רכיב React מציג בלבד; הלוגיקה בבקר.

## Joi
סכמות Joi חיות ב-`libs/shared-types/src/lib/schemas.ts` ומשותפות: השרת מאמת בעזרת `JoiValidationPipe` (שדות עודפים נזרקים, כשל = 400 עם הודעות בעברית), והטופס בלקוח משתמש באותה סכמה דרך `validateGoodsReceiptInput`. ה-ID בשאילתה מאומת כמחרוזת ספרות בלבד.

## בדיקות לפי שכבה
- Helpers ו-Pipe: `apps/server/src/app/tests/helpers.spec.ts`.
- Controller + Service + DAL יחד על PostgreSQL אמיתי: `tests/goods-receipt.int.spec.ts`.
- לקוח: בדיקות רכיבים, ניתוב (`app.spec.tsx`) וטופס.
