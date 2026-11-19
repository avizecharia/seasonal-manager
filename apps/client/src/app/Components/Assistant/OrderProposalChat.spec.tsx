import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { OrderProposalChat } from "./OrderProposalChat";
import type { OrderProposalPreview } from "@seasonal-manager/shared-types";
const preview: OrderProposalPreview = {
  revision: 4,
  season: "ארכיון 2026",
  customer: "לקוח דמה",
  cancelled: false,
  issues: [],
  total: 180,
  lines: [
    {
      product: "ענב דמה",
      supplier: "ספק א",
      grade: "רגיל",
      cartons: 2,
      unitsPerCarton: 10,
      units: 20,
      unitPrice: 9,
      total: 180,
      availableCartons: 5,
    },
  ],
};
afterEach(cleanup);
const setup = (
  onSend = vi.fn(async (): Promise<void> => undefined),
  p = preview,
) => {
  render(
    <OrderProposalChat
      preview={p}
      messages={[{ id: 1, role: "assistant", text: "הצעה בלבד" }]}
      onSend={onSend}
    />,
  );
  return onSend;
};
describe("OrderProposalChat, presentation only", () => {
  it("shows explicit no-save/no-stock notice, carton/unit distinction, price unit and total", () => {
    setup();
    expect(screen.getByRole("status").textContent).toContain("לא נשמרה כהזמנה");
    for (const label of [
      "קרטונים",
      "יחידות בקרטון",
      "סך יחידות",
      "מחיר ליחידה",
    ])
      expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText("20 יחידות ×", { exact: false })).toBeTruthy();
    expect(screen.getAllByText("ענב דמה")).toHaveLength(1);
  });
  it("has no save, activation or payment button", () => {
    setup();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "שלח לתצוגה",
    ]);
  });
  it("passes raw text and exact revision to the adapter, not a sale payload", async () => {
    const send = setup();
    fireEvent.change(screen.getByLabelText("מה להוסיף או לתקן?"), {
      target: { value: "שמור" },
    });
    fireEvent.click(screen.getByText("שלח לתצוגה"));
    await waitFor(() => expect(send).toHaveBeenCalledWith("שמור", 4));
    expect(
      (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
        .value,
    ).toBe("");
  });
  it("prevents rapid double submit while the adapter is pending", async () => {
    let resolve!: () => void;
    const send = setup(
      vi.fn(
        () =>
          new Promise<void>((r) => {
            resolve = r;
          }),
      ),
    );
    fireEvent.change(screen.getByLabelText("מה להוסיף או לתקן?"), {
      target: { value: "כן" },
    });
    const form = screen.getByRole("button").closest("form");
    if (!form) throw new Error("missing form");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(send).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    resolve();
    await waitFor(() => expect(screen.getByText("שלח לתצוגה")).toBeTruthy());
  });
  it("keeps the text and prior preview on failure, with a retry message", async () => {
    setup(
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    fireEvent.change(screen.getByLabelText("מה להוסיף או לתקן?"), {
      target: { value: "תיקון" },
    });
    fireEvent.click(screen.getByText("שלח לתצוגה"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
        .value,
    ).toBe("תיקון");
    expect(screen.getByText("ענב דמה")).toBeTruthy();
  });
  it("does not fabricate a total while issues remain", () => {
    setup(undefined, {
      ...preview,
      total: null,
      issues: ["יש לציין לקוח קיים."],
    });
    expect(screen.getByText("טרם נקבע")).toBeTruthy();
    expect(screen.getByText("יש לציין לקוח קיים.")).toBeTruthy();
  });
  it("renders attack-like text literally, never HTML", () => {
    render(
      <OrderProposalChat
        preview={preview}
        messages={[
          { id: 1, role: "user", text: "<img src=x onerror=alert(1)>" },
        ]}
        onSend={vi.fn()}
      />,
    );
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
  });
  it("does not call fetch on render or send", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("forbidden"));
    setup();
    fireEvent.change(screen.getByLabelText("מה להוסיף או לתקן?"), {
      target: { value: "כן" },
    });
    fireEvent.click(screen.getByText("שלח לתצוגה"));
    await waitFor(() =>
      expect(
        (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
          .value,
      ).toBe(""),
    );
    expect(f).not.toHaveBeenCalled();
    f.mockRestore();
  });
});

it("describes experimental fake-only interpretation without claiming general language support or enabling an OFF view", () => {
  render(
    <OrderProposalChat
      preview={preview}
      messages={[]}
      onSend={vi.fn()}
      enabled={false}
    />,
  );
  expect(
    screen.getByText(/פענוח ניסיוני של בקשות להצעה/).textContent,
  ).toContain("התמיכה בניסוחים עדיין מוגבלת");
  expect(
    screen.getByText(/פענוח ניסיוני של בקשות להצעה/).textContent,
  ).toContain("בנתוני דמה בלבד");
  expect(screen.queryByText(/זו אינה בדיקת הבנת שפה חופשית/)).toBeNull();
  expect(
    screen
      .getAllByRole("status")
      .some((x) => x.textContent?.includes("לא נשמרה כהזמנה")),
  ).toBe(true);
  expect(
    screen.getByText("מסלול הצעת הדמה כבוי. אפשר לקרוא, אך לא לשלוח תיקונים."),
  ).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: "שלח לתצוגה" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
});
