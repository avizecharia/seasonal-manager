import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DurableOrderProposal } from "./DurableOrderProposal";
import { proposalSaveAdapter } from "../../Services/Assistant/ProposalSave.dal";
import { useOrders } from "../../Hooks/Sale/Sale.controll";

/**
 * Positive end-to-end-in-jsdom proof: the PRODUCTION save component and the
 * PRODUCTION proposal-save DAL (only HTTP is synthetic) commit a save, and a
 * mounted PRODUCTION orders list refetches and shows the new row without a
 * page reload. A remounted recovery of the same receipt does not notify again.
 */

let committed = false;
let salesCalls = 0;
const RECEIPT = { id: "s-910-1", action: "draft", total: 180, seasonId: 10 };
const REVIEW = {
  confirmationId: "c-910",
  fingerprint: "f-910",
  revision: 1,
  expiresAt: Date.now() + 60000,
  action: "draft",
  season: "עונת דמה 2026",
  customer: "לקוח דמה",
  lines: [],
  total: 180,
};
const SNAPSHOT = {
  preview: {
    revision: 1,
    season: "עונת דמה 2026",
    customer: "לקוח דמה",
    lines: [],
    issues: [],
    total: 180,
    cancelled: false,
  },
  messages: [],
};
const NEW_ROW = {
  id: 555,
  groupId: "g-555",
  createdAt: 1,
  customerName: "לקוח בדיקה חי",
  productName: "אתרוג",
  mode: "order",
  status: "draft",
  pickedUp: false,
  quantity: 2,
  unitPrice: 90,
  lineTotal: 180,
};

const jsonResponse = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const router = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, "http://localhost").pathname + new URL(url, "http://localhost").search;
  if (path === "/api/assistant/proposals/910") return Promise.resolve(jsonResponse(SNAPSHOT));
  if (path === "/api/assistant/proposal-save/910/recover")
    return Promise.resolve(jsonResponse(committed ? { receipt: RECEIPT } : {}));
  if (path === "/api/assistant/proposal-save/910/review")
    return Promise.resolve(jsonResponse({ ...REVIEW, expiresAt: Date.now() + 60000 }));
  if (path === "/api/assistant/proposal-save/910/commit") {
    committed = true;
    return Promise.resolve(jsonResponse(RECEIPT));
  }
  if (path === "/api/sales?seasonId=10") {
    salesCalls += 1;
    return Promise.resolve(jsonResponse(committed ? [NEW_ROW] : []));
  }
  return Promise.resolve(new Response("not found", { status: 404 }));
};

function OrdersProbe() {
  const { orders } = useOrders(10);
  return (
    <ul>
      {(orders ?? []).map((g) => (
        <li key={g.groupId}>
          {g.customerName} · {g.total}
        </li>
      ))}
    </ul>
  );
}

describe("committed chat save refreshes a mounted list", () => {
  beforeEach(() => {
    committed = false;
    salesCalls = 0;
    vi.stubGlobal("fetch", vi.fn(router));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it("order commit shows the new row in the mounted orders list without reload; remount recovery stays silent", async () => {
    const proposal = render(
      <DurableOrderProposal
        id={910}
        enabled
        localReviewAdapter={(id) => proposalSaveAdapter(id, () => {})}
      />,
    );
    render(<OrdersProbe />);

    // Initial mount: recovery finds nothing, the list loads empty.
    expect(await screen.findByText("בדיקה לשמירה כטיוטה")).toBeTruthy();
    await waitFor(() => expect(salesCalls).toBe(1));
    expect(screen.queryByText(/לקוח בדיקה חי/)).toBeNull();

    // Real review + commit through the production adapter and DAL.
    fireEvent.click(screen.getByText("בדיקה לשמירה כטיוטה"));
    fireEvent.click(await screen.findByText("מאשר שמירת טיוטה ללא תפיסת מלאי"));
    expect(await screen.findByText("נשמרה הזמנה כטיוטה")).toBeTruthy();

    // The mounted list refetched and shows the committed row, no reload.
    expect(await screen.findByText(/לקוח בדיקה חי/)).toBeTruthy();
    expect(salesCalls).toBe(2);

    // A remounted recovery of the same receipt notifies nothing again.
    proposal.unmount();
    render(
      <DurableOrderProposal
        id={910}
        enabled
        localReviewAdapter={(id) => proposalSaveAdapter(id, () => {})}
      />,
    );
    expect(await screen.findByText("נשמרה הזמנה כטיוטה")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 100));
    expect(salesCalls).toBe(2);
  });
});
