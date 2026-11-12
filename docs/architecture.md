# ארכיטקטורה: ישות לפי ישות, חמש שכבות בכל ישות

בשרת ובלקוח אותו מבנה. לכל ישות (Season, Supplier, Product, Inventory, GoodsReceipt, ובהמשך Customer, Sale) תיקייה משלה, ובתוכה חמש תיקיות שכבה. הקריאה זורמת רק כלפי מטה: **Route → Control → Service → Dal → Helpers**. כינויי הקבצים (`.route`, `.controll`, `.servise`, `.dal`, `.helpers`) לפי המוסכמה שנלמדה בקורס.

```
Customer/
  Route/Customer.route.ts
  Control/Customer.controll.ts
  Service/Customer.servise.ts
  Dal/Customer.dal.ts
  Helpers/Customer.helpers.ts
```

## שרת: `apps/server/src/app/`
```
Season/ Supplier/ Product/ Inventory/ GoodsReceipt/ Customer/ Sale/ Closing/ Summary/ Auth/ Category/   (כל אחת עם Route, Control, Service, Dal, Helpers)
Shared/Helpers/        JoiValidation.pipe.ts, SeasonQuery.helpers.ts (משותף לכל הישויות)
entities/ database/    מודל הנתונים (TypeORM), מיגרציה ו-seed
tests/                 בדיקות Helpers ובדיקות אינטגרציה על PostgreSQL אמיתי
```
| שכבה | תפקיד בשרת |
|---|---|
| Route | שם הנתיב של הישות (למשל `inventory`) |
| Control | מקבל בקשה, מאמת עם Joi, קורא ל-Service |
| Service | חוקי העסק (404/400, בדיקות שייכות) |
| Dal | גישה למסד (TypeORM, טרנזקציות) |
| Helpers | פונקציות קטנות טהורות (מיפוי, חלוקה לחבילות) |

## לקוח: `apps/client/src/app/`
```
Season/ Supplier/ Product/ Inventory/ GoodsReceipt/ Customer/ Sale/ Closing/ Summary/ Auth/ Category/    (Route, Control, Service, Dal, Helpers + View)
Shared/Dal/Http.ts            כל קריאות הרשת עוברות כאן
Shared/Helpers/UseAsync.ts    טעינה אסינכרונית משותפת
Shared/Components/ui/         רכיבים גנריים: DataTable (תיקייה), ComboBox
Shared/AppRoutes.tsx          חיבור כתובות לדפים (react-router)
```
| שכבה | תפקיד בלקוח |
|---|---|
| Route | כתובת המסך (למשל `/season/:id/inventory`) |
| Control | hook עם מצב המסך, הטעינה והשליחה |
| Service | פעולות עסקיות מול ה-API |
| Dal | `fetch` בפועל |
| Helpers | המרות, אחסון מקומי, תוויות |
| View | רכיבי תצוגה בלבד (נוסף על חמש השכבות) |

## כללי השכבות
- Control לא מדבר עם TypeORM ולא מכיל חוקי עסק. Service לא יודע על HTTP.
- רק Dal נוגע במסד (שרת) או ב-`fetch` (לקוח).
- רכיב View מציג בלבד; הלוגיקה בבקר.
- ישות שמשתמשת בישות אחרת קוראת ל-Service או ל-Dal שלה, לא לטבלאות שלה (למשל Product מול Season).

## Joi
סכמות Joi ב-`libs/shared-types/src/lib/schemas.ts` משותפות: השרת מאמת עם `JoiValidationPipe` (שדות עודפים נזרקים, כשל = 400 בעברית), והטופס בלקוח משתמש באותה סכמה דרך `validateGoodsReceiptInput`. מזהה בשאילתה מאומת כמחרוזת ספרות בלבד.

## בדיקות
- Helpers ו-Pipe: `tests/helpers.spec.ts`. אינטגרציה (Control+Service+Dal על PostgreSQL): `tests/goods-receipt.int.spec.ts`.
- לקוח: בדיקת ניתוב (`app.spec.tsx`), טבלה, בורר עונה, טופס, בהתאם לתיקיית הישות.

## כלל: מוצר שייך לספק אחד
לכל מוצר `supplierId` חובה. אותו פריט מספק אחר הוא מוצר נפרד עם מחיר משלו. השרת אוכף זאת בשלוש שכבות: עמודה NOT NULL במסד, בדיקה בקבלת סחורה שהמוצר שייך לספק הקבלה, ואימות Joi ביצירת מוצר. הלקוח מציג בטופס הקבלה רק את מוצרי הספק שנבחר.


- פירוט קונים ורכישות הם שאילתות קריאה בלבד על מכירות, ללא טבלאות חדשות. סוג לקוח ואמצעי תשלום הם עמודות בטבלאות קיימות.
