import {
  cleanup,
  fireEvent,
  render,
  screen,
  act,
} from "@testing-library/react";
import {
  OrderCommitReview,
  ReviewAdapter,
  CommitReview,
  ReviewInvalid,
} from "./OrderCommitReview";
const manifest = (action: "draft" | "active"): CommitReview => ({
  confirmationId: "synthetic-confirmation",
  fingerprint: "synthetic-proof",
  revision: 2,
  expiresAt: Date.now() + 60000,
  action,
  season: "עונת דמה 2026",
  customer: "לקוח דמה",
  total: 180,
  lines: [
    {
      product: "ענב דמה",
      supplier: "ספק דמה",
      grade: "רגיל",
      cartons: 2,
      unitsPerCarton: 10,
      unitPrice: 9,
      total: 180,
    },
  ],
});
const adapter = (): ReviewAdapter => ({
  review: vi.fn(async (action) => manifest(action)),
  commit: vi.fn(async () => ({
    id: "synthetic-receipt",
    action: "active" as const,
    total: 180,
  })),
  openOrder: vi.fn(),
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const choose = async (action = "אישור הזמנה") => {
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp("בדיקה ל" + action) }),
  );
  await screen.findByText("סך הכול: 180.00 ₪");
};
it("offers two distinct actions without review or save chosen by default", () => {
  const a = adapter();
  render(<OrderCommitReview revision={2} adapter={a} />);
  expect(screen.getAllByRole("button")).toHaveLength(2);
  expect(a.review).not.toHaveBeenCalled();
  expect(a.commit).not.toHaveBeenCalled();
});
it("shows exact draft effect and does not commit merely by choosing review", async () => {
  const a = adapter();
  render(<OrderCommitReview revision={2} adapter={a} />);
  await choose("שמירה כטיוטה");
  expect(a.review).toHaveBeenCalledWith("draft", 2);
  expect(
    screen.getByRole("button", { name: "מאשר שמירת טיוטה ללא תפיסת מלאי" }),
  ).toBeTruthy();
  expect(screen.getByText("2 קרטונים × 10 יחידות = 20 יחידות")).toBeTruthy();
  expect(a.commit).not.toHaveBeenCalled();
});
it("commits exact issued proof and offers ordinary editing, never another create", async () => {
  const a = adapter();
  render(<OrderCommitReview revision={2} adapter={a} />);
  await choose();
  fireEvent.click(
    screen.getByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  );
  await screen.findByRole("button", { name: "פתיחת ההזמנה לעריכה" });
  expect(a.commit).toHaveBeenCalledWith(
    "synthetic-confirmation",
    "synthetic-proof",
  );
  fireEvent.click(screen.getByRole("button", { name: "פתיחת ההזמנה לעריכה" }));
  expect(a.openOrder).toHaveBeenCalledWith({
    id: "synthetic-receipt",
    action: "active",
    total: 180,
  });
  expect(screen.queryByText("בדיקה לאישור הזמנה")).toBeNull();
});
it("changed revision clears review and requires explicit fresh choice", async () => {
  const a = adapter();
  const view = render(<OrderCommitReview revision={2} adapter={a} />);
  await choose();
  view.rerender(<OrderCommitReview revision={3} adapter={a} />);
  expect(
    screen.queryByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  ).toBeNull();
  expect(a.commit).not.toHaveBeenCalled();
});
it("expired display cannot commit", async () => {
  let now = Date.now();
  const a = adapter();
  render(<OrderCommitReview revision={2} adapter={a} now={() => now} />);
  await choose();
  now += 120000;
  await act(async () => {
    await new Promise((r) => setTimeout(r, 550));
  });
  expect(
    (
      screen.getByRole("button", {
        name: "מאשר הזמנה ותפיסת מלאי",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
it("definitively stale server response removes proof and asks for re-review", async () => {
  const a = adapter();
  a.commit = vi.fn(async () => {
    throw new ReviewInvalid();
  });
  render(<OrderCommitReview revision={2} adapter={a} />);
  await choose();
  fireEvent.click(
    screen.getByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  );
  await screen.findByRole("alert");
  expect(
    screen.queryByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  ).toBeNull();
});
it("lost response retains same request across proposal change and retries receipt lookup", async () => {
  const a = adapter();
  a.commit = vi
    .fn()
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ id: "one-receipt", action: "active", total: 180 });
  const view = render(<OrderCommitReview revision={2} adapter={a} />);
  await choose();
  fireEvent.click(
    screen.getByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  );
  await screen.findByRole("button", { name: "בדיקת תוצאת אותה בקשה" });
  view.rerender(<OrderCommitReview revision={3} adapter={a} />);
  expect(
    (
      screen.getByRole("button", {
        name: /בדיקה לשמירה כטיוטה/,
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(
    screen.getByRole("button", { name: "בדיקת תוצאת אותה בקשה" }),
  );
  await screen.findByRole("button", { name: "פתיחת ההזמנה לעריכה" });
  expect(a.commit).toHaveBeenNthCalledWith(
    2,
    "synthetic-confirmation",
    "synthetic-proof",
  );
});
it("double click while committing calls adapter only once", async () => {
  const a = adapter();
  let done!: (v: { id: string; action: "active"; total: number }) => void;
  a.commit = vi.fn(
    () =>
      new Promise<{ id: string; action: "active"; total: number }>((resolve) => {
        done = resolve;
      }),
  );
  render(<OrderCommitReview revision={2} adapter={a} />);
  await choose();
  const b = screen.getByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" });
  fireEvent.click(b);
  fireEvent.click(b);
  expect(a.commit).toHaveBeenCalledTimes(1);
  await act(async () => done({ id: "one", action: "active", total: 180 }));
});

it("discards delayed review from an earlier proposal revision", async () => {
  const a = adapter();
  let done!: (m: CommitReview) => void;
  a.review = vi.fn(
    () =>
      new Promise<CommitReview>((resolve) => {
        done = resolve;
      }),
  );
  const view = render(<OrderCommitReview revision={2} adapter={a} />);
  fireEvent.click(screen.getByRole("button", { name: /בדיקה לאישור הזמנה/ }));
  view.rerender(<OrderCommitReview revision={3} adapter={a} />);
  await act(async () => done(manifest("active")));
  expect(
    screen.queryByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  ).toBeNull();
});
it("expired request cannot commit even between display clock ticks", async () => {
  let now = Date.now();
  const a = adapter();
  render(<OrderCommitReview revision={2} adapter={a} now={() => now} />);
  await choose();
  now += 120000;
  fireEvent.click(
    screen.getByRole("button", { name: "מאשר הזמנה ותפיסת מלאי" }),
  );
  expect(a.commit).not.toHaveBeenCalled();
});
