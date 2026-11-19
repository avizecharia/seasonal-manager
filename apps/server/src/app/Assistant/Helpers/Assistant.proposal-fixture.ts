import { ProposalCatalog } from "./Assistant.order-proposal";
/** Fictional records only. IDs never refer to business catalog rows. */
export const proposalFixture = (ownerId: number): ProposalCatalog => ({
  seasons: [{ id: 1, ownerId, name: "עונת דמה 2026" }],
  customers: [{ id: 1, ownerId, name: "לקוח דמה" }],
  packs: [
    {
      id: 1,
      ownerId,
      seasonId: 1,
      productId: 1,
      product: "ענב דמה",
      supplier: "ספק דמה",
      grade: "רגיל",
      unitsPerCarton: 10,
      unitPrice: 9,
      availableCartons: 5,
    },
    {
      id: 2,
      ownerId,
      seasonId: 1,
      productId: 2,
      product: "תפוח דמה",
      supplier: "ספק דמה",
      grade: "מובחר",
      unitsPerCarton: 12,
      unitPrice: 2.55,
      availableCartons: 3,
    },
  ],
});
export const PROPOSAL_CATALOG_VERSION = 1;
export const PROPOSAL_INTRO =
  "הצעה מדומה בלבד, לא נשמרת כהזמנה ולא משוריין מלאי. הלקוחות, המוצרים, המחירים והזמינות כאן בדיוניים.\nניסוחים להתחלה:\nעונה עונת דמה 2026\nלקוח לקוח דמה\nהוסף 2 קרטונים של ענב דמה\nעדכן 3 קרטונים של ענב דמה\nבטל הצעה";
