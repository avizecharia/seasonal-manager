# תהליך עבודה עם Git

לא דוחפים ישירות ל-`main`. כל שינוי עובר דרך ענף ו-Pull Request.

1. פותחים ענף מ-`main` עם שם שמתאר את השינוי: `feature/customers`, `docs/git-workflow`, `fix/receipt-validation`.
2. עובדים ומריצים `npx nx run-many -t build,test` עד שהכול ירוק.
3. דוחפים את הענף ופותחים Pull Request עם כותרת ותיאור קצר: מה השתנה ואיך נבדק.
4. סוקרים את ה-PR מול [review-checklist.md](review-checklist.md) (שכבות, Joi, אבטחה).
5. ממזגים ל-`main`. המיזוג מפעיל פריסה אוטומטית ב-Vercel.
6. בודקים את האתר החי ומוחקים את הענף.

כל PR משלים שלב אחד בתוכנית ([plan.md](plan.md)) ומתועד ב-[prompt-log.md](prompt-log.md).
