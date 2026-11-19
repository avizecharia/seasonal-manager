import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  RecoveredOrderCommitReview,
  RecoverableReviewAdapter,
} from "./RecoveredOrderCommitReview";
import type { CommitReceipt } from "./OrderCommitReview";
afterEach(cleanup);
const adapter = (): RecoverableReviewAdapter => ({
  recover: vi.fn(async () => ({})),
  review: vi.fn(),
  commit: vi.fn(),
  openOrder: vi.fn(),
});
it("recovery blocks fresh actions until server returns a definitive no-result", async () => {
  let done!: (s: Record<string, never>) => void;
  const a = adapter();
  a.recover = vi.fn(
    () =>
      new Promise<Record<string, never>>((resolve) => {
        done = resolve;
      }),
  );
  render(<RecoveredOrderCommitReview revision={2} adapter={a} />);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  await act(async () => done({}));
  expect(screen.getAllByRole("button")).toHaveLength(2);
});
it("server saved receipt survives remount and never offers another create", async () => {
  const a = adapter();
  a.recover = vi.fn(async () => ({
    receipt: { id: "durable-one", action: "draft", total: 0 } as CommitReceipt,
  }));
  const first = render(<RecoveredOrderCommitReview revision={2} adapter={a} />);
  await screen.findByRole("heading", { name: "נשמרה הזמנה כטיוטה" });
  first.unmount();
  render(<RecoveredOrderCommitReview revision={2} adapter={a} />);
  await screen.findByRole("heading", { name: "נשמרה הזמנה כטיוטה" });
  expect(a.commit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "פתיחת ההזמנה לעריכה" }));
  expect(a.openOrder).toHaveBeenCalledWith({
    id: "durable-one",
    action: "draft",
    total: 0,
  });
});
it("failed recovery stays fail-closed and can retry recovery, never a save", async () => {
  const a = adapter();
  a.recover = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({});
  render(<RecoveredOrderCommitReview revision={2} adapter={a} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "בדיקת התוצאה מחדש" }),
  );
  await screen.findByRole("button", { name: /בדיקה לאישור הזמנה/ });
  expect(a.review).not.toHaveBeenCalled();
  expect(a.commit).not.toHaveBeenCalled();
});
it("OFF capability disables new review without hiding recovery of saved receipt", async () => {
  const a = adapter();
  a.canReview = false;
  const result = render(
    <RecoveredOrderCommitReview revision={1} adapter={a} />,
  );
  await screen.findByRole("heading", { name: "בדיקה לפני שמירה" });
  expect(
    screen
      .getAllByRole("button")
      .every((b) => (b as HTMLButtonElement).disabled),
  ).toBe(true);
  result.unmount();
  a.recover = vi.fn(async () => ({
    receipt: { id: "saved-off", action: "draft", total: 0 } as CommitReceipt,
  }));
  render(<RecoveredOrderCommitReview revision={1} adapter={a} />);
  expect(
    (
      (await screen.findByRole("button", {
        name: "פתיחת ההזמנה לעריכה",
      })) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
});
