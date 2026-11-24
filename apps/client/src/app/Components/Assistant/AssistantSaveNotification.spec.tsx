import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerSavePanel } from "./CustomerSavePanel";
import { DurableOrderProposal } from "./DurableOrderProposal";
import { DurablePurchaseProposal } from "./DurablePurchaseProposal";
import {
  commitCustomerSave,
  recoverCustomerSave,
  reviewCustomerSave,
  fetchProposal,
  sendProposal,
  fetchPurchaseProposal,
  sendPurchaseProposal,
  confirmPurchaseProposal,
} from "../../Services/Assistant/Assistant.dal";
import { dispatchAlertsChanged } from "../../Helpers/Shared/Alerts.helpers";
import type { ProposalSnapshot } from "@seasonal-manager/shared-types";

(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
  observe() {}
  disconnect() {}
  unobserve() {}
};

vi.mock("../../Services/Assistant/Assistant.dal", async () => {
  const real = await vi.importActual(
    "../../Services/Assistant/Assistant.dal",
  );
  return {
    ...real,
    commitCustomerSave: vi.fn(),
    recoverCustomerSave: vi.fn(),
    reviewCustomerSave: vi.fn(),
    fetchProposal: vi.fn(),
    sendProposal: vi.fn(),
    fetchPurchaseProposal: vi.fn(),
    sendPurchaseProposal: vi.fn(),
    confirmPurchaseProposal: vi.fn(),
  };
});
vi.mock("../../Helpers/Shared/Alerts.helpers", async () => {
  const real = await vi.importActual("../../Helpers/Shared/Alerts.helpers");
  return { ...real, dispatchAlertsChanged: vi.fn() };
});

interface ChangeDetail {
  domain?: unknown;
  seasonId?: unknown;
}
let changeEvents: ChangeDetail[] = [];
const countChange = (event: Event) =>
  changeEvents.push(((event as CustomEvent).detail ?? {}) as ChangeDetail);
beforeEach(() => {
  vi.clearAllMocks();
  changeEvents = [];
  localStorage.clear();
  window.addEventListener("business-data-changed", countChange);
});
afterEach(( ) => {
  window.removeEventListener("business-data-changed", countChange);
  cleanup();
});

const proof = {
  confirmationId: "local-proof",
  fingerprint: "proof",
  revision: 1,
  expiresAt: Date.now() + 60000,
  fields: { name: "לקוח דמה" },
};
const onState = vi.fn();

const orderSnapshot: ProposalSnapshot = {
  preview: {
    revision: 0,
    season: null,
    customer: null,
    lines: [],
    issues: ["חסר לקוח"],
    total: null,
    cancelled: false,
  },
  messages: [
    { id: 1, conversationId: 21, role: "assistant", content: "נתונים מדומים בלבד", createdAt: 1 },
  ],
};

describe("chat save change notification", () => {
  it("keeps a committed customer save intact when the alert notification throws", async () => {
    vi.mocked(dispatchAlertsChanged).mockImplementation(() => {
      throw new Error("synthetic_notify_failure");
    });
    vi.mocked(recoverCustomerSave).mockResolvedValue({ available: true });
    vi.mocked(reviewCustomerSave).mockResolvedValue(proof);
    vi.mocked(commitCustomerSave).mockResolvedValue({ customerId: 901, name: "לקוח דמה" });
    render(<CustomerSavePanel id={901} revision={1} ready enabled onState={onState} />);
    fireEvent.click(await screen.findByText("בדוק פרטים לפני יצירה"));
    fireEvent.click(await screen.findByText("מאשר יצירת הלקוח"));
    expect(await screen.findByText("הלקוח נוצר")).toBeTruthy();
    expect(screen.queryByText(/לא ניתן לאשר/)).toBeNull();
    expect(commitCustomerSave).toHaveBeenCalledTimes(1);
    expect(recoverCustomerSave).toHaveBeenCalledTimes(1);
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0]).toEqual({ domain: "customer", seasonId: null });
  });

  it("notifies once when mount recovery discovers a customer receipt, stays silent without one, and dedupes on remount", async () => {
    vi.mocked(dispatchAlertsChanged).mockImplementation(() => undefined);
    vi.mocked(recoverCustomerSave).mockResolvedValue({ available: true });
    const silent = render(<CustomerSavePanel id={905} revision={1} ready enabled onState={onState} />);
    await act(async () => {});
    expect(changeEvents).toHaveLength(0);
    silent.unmount();
    vi.mocked(recoverCustomerSave).mockResolvedValue({ available: true, receipt: { customerId: 906, name: "לקוח דמה" } });
    const first = render(<CustomerSavePanel id={906} revision={1} ready enabled onState={onState} />);
    expect(await screen.findByText("הלקוח נוצר")).toBeTruthy();
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0].domain).toBe("customer");
    first.unmount();
    render(<CustomerSavePanel id={906} revision={1} ready enabled onState={onState} />);
    expect(await screen.findByText("הלקוח נוצר")).toBeTruthy();
    expect(changeEvents).toHaveLength(1);
  });

  it("notifies once when a lost customer commit response is recovered with a receipt", async () => {
    vi.mocked(dispatchAlertsChanged).mockImplementation(() => undefined);
    vi.mocked(recoverCustomerSave)
      .mockResolvedValueOnce({ available: true })
      .mockResolvedValueOnce({ available: true, receipt: { customerId: 902, name: "לקוח דמה" } });
    vi.mocked(reviewCustomerSave).mockResolvedValue(proof);
    vi.mocked(commitCustomerSave).mockRejectedValue(new Error("synthetic_lost_response"));
    render(<CustomerSavePanel id={902} revision={1} ready enabled onState={onState} />);
    fireEvent.click(await screen.findByText("בדוק פרטים לפני יצירה"));
    fireEvent.click(await screen.findByText("מאשר יצירת הלקוח"));
    expect(await screen.findByText("הלקוח נוצר")).toBeTruthy();
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0].domain).toBe("customer");
  });

  it("notifies once for a mounted order receipt discovery, not again on remount", async () => {
    vi.mocked(dispatchAlertsChanged).mockImplementation(() => undefined);
    vi.mocked(fetchProposal).mockResolvedValue(orderSnapshot);
    vi.mocked(sendProposal).mockResolvedValue(orderSnapshot);
    const receipt = { id: "r-once-903", action: "draft" as const, total: 180, seasonId: 9 };
    const adapter = () => ({
      review: vi.fn(),
      commit: vi.fn(),
      openOrder: vi.fn(),
      recover: vi.fn().mockResolvedValue({ receipt }),
    });
    const first = render(
      <DurableOrderProposal id={903} enabled localReviewAdapter={adapter} />,
    );
    expect(await screen.findByText("נשמרה הזמנה כטיוטה")).toBeTruthy();
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0]).toEqual({ domain: "order", seasonId: 9, status: "draft" });
    first.unmount();
    render(<DurableOrderProposal id={903} enabled localReviewAdapter={adapter} />);
    expect(await screen.findByText("נשמרה הזמנה כטיוטה")).toBeTruthy();
    expect(changeEvents).toHaveLength(1);
  });

  it("pins the order event to the receipt's committed season, not the current selection", async () => {
    vi.mocked(dispatchAlertsChanged).mockImplementation(() => undefined);
    // The user switched to season 42 after the save committed in season 9: the
    // event must carry the season the server pinned into the receipt, never the
    // selection shown at notify time.
    localStorage.setItem(
      "seasonal-manager.season",
      JSON.stringify({ id: 42, category: "דמה", year: "2026" }),
    );
    vi.mocked(fetchProposal).mockResolvedValue(orderSnapshot);
    vi.mocked(sendProposal).mockResolvedValue(orderSnapshot);
    const receipt = { id: "r-season-907", action: "draft" as const, total: 180, seasonId: 9 };
    const adapter = () => ({
      review: vi.fn(),
      commit: vi.fn(),
      openOrder: vi.fn(),
      recover: vi.fn().mockResolvedValue({ receipt }),
    });
    render(<DurableOrderProposal id={907} enabled localReviewAdapter={adapter} />);
    expect(await screen.findByText("נשמרה הזמנה כטיוטה")).toBeTruthy();
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0]).toEqual({ domain: "order", seasonId: 9, status: "draft" });
  });

  it("notifies exactly once on the purchase final confirmation", async () => {
    vi.mocked(dispatchAlertsChanged).mockImplementation(() => undefined);
    const snapshot = {
      preview: {
        revision: 0,
        cancelled: false,
        readyForReview: true,
        question: null,
        issues: [],
        season: "עונת דמה 2026",
        supplier: "ספק דמה",
        newSupplierName: null,
        type: "regular",
        lines: [],
      },
      messages: [],
      receipt: null,
    };
    vi.mocked(fetchPurchaseProposal).mockResolvedValue(snapshot);
    vi.mocked(sendPurchaseProposal).mockResolvedValue(snapshot);
    vi.mocked(confirmPurchaseProposal).mockResolvedValue({
      receipt: { purchaseId: 904, status: "active", seasonId: 7 },
    });
    render(<DurablePurchaseProposal id={904} />);
    const confirm = await screen.findByText(/אישור סופי ושמירת רכישה/);
    await act(async () => fireEvent.click(confirm));
    expect((await screen.findAllByText(/נשמרה רכישה פעילה מספר 904/)).length).toBeGreaterThan(0);
    expect(changeEvents).toHaveLength(1);
    expect(changeEvents[0]).toEqual({ domain: "purchase", seasonId: 7, status: "active" });
  });
});
