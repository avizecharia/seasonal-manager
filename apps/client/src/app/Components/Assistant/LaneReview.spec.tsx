import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
  observe() {}
  disconnect() {}
  unobserve() {}
};
import { GoodsType, type PurchaseProposalPreview } from "@seasonal-manager/shared-types";
import { PurchaseProposalReview } from "./PurchaseProposalReview";
import { SupplierProposalReview } from "./SupplierProposalReview";
import { formatAgorot } from "./LaneReview";
import type { SupplierProposalPreview } from "@seasonal-manager/shared-types";

afterEach(cleanup);

const purchasePreview: PurchaseProposalPreview = {
  revision: 2,
  season: "קיץ 2026",
  supplier: "משה כהן",
  newSupplierName: null,
  type: GoodsType.Regular,
  consignmentPercent: null,
  lines: [
    {
      product: "עגבניה",
      boxCount: 100,
      itemsPerBox: 20,
      items: 2000,
      boxPriceCents: 9742,
      unitCost: null,
      amountCents: 974200,
    },
    {
      product: "מלפפון",
      boxCount: 3,
      itemsPerBox: 97,
      items: 291,
      boxPriceCents: 10000,
      unitCost: null,
      amountCents: 30000,
    },
  ],
  totalCents: 1004200,
  readyForReview: true,
  saved: false,
  issues: [],
  question: null,
  cancelled: false,
};

describe("PurchaseProposalReview", () => {
  it("מציג שורות עם מחיר לארגז מדויק וסכום כולל מדויק באגורות", () => {
    render(
      <PurchaseProposalReview
        preview={purchasePreview}
        messages={[]}
        onSend={async () => {}}
        enabled={true}
      />,
    );
    expect(screen.getByTestId("purchase-season").textContent).toBe("קיץ 2026");
    expect(screen.getByTestId("purchase-supplier").textContent).toBe("משה כהן");
    expect(screen.getByTestId("line-amount-עגבניה").textContent).toBe("₪9742.00");
    expect(screen.getByTestId("line-amount-מלפפון").textContent).toBe("₪300.00");
    expect(screen.getByTestId("purchase-total").textContent).toContain("₪10042.00");
    expect(screen.getByRole("status").textContent).toBe("מוכנה לבדיקה בלבד");
    expect(screen.getAllByText(/97\.42|₪97\.42/).length).toBeGreaterThan(0);
  });

  it("מציג ספק חדש מצורף, שאלה מכוונת ובעיות", () => {
    render(
      <PurchaseProposalReview
        preview={{
          ...purchasePreview,
          supplier: null,
          newSupplierName: "דוד לוי",
          readyForReview: false,
          lines: [],
          totalCents: null,
          issues: ["חובה להוסיף לפחות שורה אחת"],
          question: "מה השורות ברכישה? (מוצר, קרטונים, יחידות בקרטון, מחיר)",
        }}
        messages={[]}
        onSend={async () => {}}
        enabled={true}
      />,
    );
    expect(screen.getByTestId("purchase-supplier").textContent).toContain("דוד לוי");
    expect(screen.getByTestId("purchase-supplier").textContent).toContain("ספק חדש");
    expect(screen.getByRole("alert").textContent).toContain("מה השורות ברכישה?");
    expect(screen.getByText("חובה להוסיף לפחות שורה אחת")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("נדרשת השלמה או תיקון");
  });

  it("שולח תיקון עם הגרסה הנוכחית ומציג שגיאה בלי לאבד את הטקסט", async () => {
    const sent: { text: string; revision: number }[] = [];
    const fail = { current: true };
    render(
      <PurchaseProposalReview
        preview={purchasePreview}
        messages={[]}
        onSend={async (text, revision) => {
          if (fail.current) throw new Error("boom");
          sent.push({ text, revision });
        }}
        enabled={true}
      />,
    );
    const box = screen.getByLabelText("תיקון ההצעה");
    fireEvent.change(box, { target: { value: "ספק: ירקות האחים" } });
    fireEvent.click(screen.getByText("שלח תיקון"));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("התיקון לא הושלם"),
    );
    expect((box as HTMLTextAreaElement).value).toBe("ספק: ירקות האחים");
    fail.current = false;
    fireEvent.click(screen.getByText("שלח תיקון"));
    await waitFor(() => expect(sent).toEqual([{ text: "ספק: ירקות האחים", revision: 2 }]));
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe(""));
  });

  it("כבוי: אי אפשר לשלוח תיקונים", () => {
    render(
      <PurchaseProposalReview
        preview={purchasePreview}
        messages={[]}
        onSend={async () => {}}
        enabled={false}
      />,
    );
    expect(screen.getByText("המסלול כבוי. אפשר לקרוא טיוטה קיימת, אך לא לשלוח תיקונים.")).toBeTruthy();
    expect((screen.getByLabelText("תיקון ההצעה") as HTMLTextAreaElement).disabled).toBe(true);
  });
  it("נשמר: המצב נגזר מהקבלה, בלי ״לא נשמרה״ ובלי אזהרת מסלול כבוי", () => {
    render(
      <PurchaseProposalReview
        preview={{ ...purchasePreview, saved: true }}
        messages={[]}
        onSend={async () => {}}
        enabled={false}
        saved={{
          eyebrow: "רכישה פעילה · נשמרה באישור הסופי",
          status: "נשמרה רכישה פעילה מספר 2",
          note: "הרכישה נשמרה באישור הסופי. ההצעה והשיחה נשארות לקריאה בלבד.",
        }}
      />,
    );
    expect(screen.getByText("רכישה פעילה · נשמרה באישור הסופי")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("נשמרה רכישה פעילה מספר 2");
    expect(screen.queryByText(/לא נשמרה רכישה/)).toBeNull();
    expect(screen.queryByText(/המסלול כבוי/)).toBeNull();
    expect(screen.queryByText(/שום דבר לא נשמר מהצ׳אט/)).toBeNull();
    expect(screen.queryByLabelText("דוגמאות")).toBeNull();
    expect(screen.getByLabelText("תיקון ההצעה")).toHaveProperty("disabled", true);
  });
});

const supplierPreview: SupplierProposalPreview = {
  revision: 1,
  fields: { name: "ספק דמה חדש", phone: "050-0000000" },
  readyForReview: true,
  saved: false,
  saveAvailable: false,
  issues: [],
  question: null,
};

describe("SupplierProposalReview", () => {
  it("מציג פרטי ספק ומוכן לבדיקה בלבד", () => {
    render(
      <SupplierProposalReview
        preview={supplierPreview}
        messages={[]}
        onSend={async () => {}}
        enabled={true}
      />,
    );
    expect(screen.getByTestId("supplier-name").textContent).toBe("ספק דמה חדש");
    expect(screen.getByTestId("supplier-phone").textContent).toBe("050-0000000");
    expect(screen.getByTestId("supplier-email").textContent).toBe("לא נמסר");
    expect(screen.getByRole("status").textContent).toBe("מוכנה לבדיקה בלבד");
  });

  it("מציג שאלת שם חסר ומצב בוטל", () => {
    render(
      <SupplierProposalReview
        preview={{
          ...supplierPreview,
          fields: {},
          readyForReview: false,
          issues: ["missing_name"],
          question: "מה שם הספק החדש?",
        }}
        messages={[]}
        onSend={async () => {}}
        enabled={true}
      />,
    );
    expect(screen.getByTestId("supplier-name").textContent).toBe("טרם נמסר");
    expect(screen.getByRole("alert").textContent).toBe("מה שם הספק החדש?");
    cleanup();
    render(
      <SupplierProposalReview
        preview={{ ...supplierPreview, readyForReview: false, issues: ["cancelled"] }}
        messages={[]}
        onSend={async () => {}}
        enabled={true}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe("ההצעה בוטלה");
  });
});

describe("formatAgorot", () => {
  it("מפרמט אגורות שלמות לשקלים עם שתי ספרות בדיוק", () => {
    expect(formatAgorot(9742)).toBe("₪97.42");
    expect(formatAgorot(10000)).toBe("₪100.00");
    expect(formatAgorot(974200)).toBe("₪9742.00");
    expect(formatAgorot(5)).toBe("₪0.05");
    expect(formatAgorot(0)).toBe("₪0.00");
  });
});
