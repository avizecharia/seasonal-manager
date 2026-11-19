import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { DurableOrderProposal } from "./DurableOrderProposal";
import {
  fetchProposal,
  sendProposal,
  AssistantApiError,
} from "../../Services/Assistant/Assistant.dal";
import type { ProposalSnapshot } from "@seasonal-manager/shared-types";
vi.mock("../../Services/Assistant/Assistant.dal", async () => {
  const real = await vi.importActual("../../Services/Assistant/Assistant.dal");
  return { ...real, fetchProposal: vi.fn(), sendProposal: vi.fn() };
});
const initial: ProposalSnapshot = {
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
    {
      id: 1,
      conversationId: 21,
      role: "assistant",
      content: "נתונים מדומים בלבד",
      createdAt: 1,
    },
  ],
};
beforeEach(() => {
  vi.mocked(fetchProposal).mockReset().mockResolvedValue(initial);
  vi.mocked(sendProposal)
    .mockReset()
    .mockResolvedValue({
      ...initial,
      preview: { ...initial.preview, revision: 1 },
    });
});
afterEach(cleanup);
const open = async (enabled = true) => {
  render(<DurableOrderProposal id={21} enabled={enabled} />);
  await screen.findByText("נתונים מדומים בלבד");
};
const send = () => {
  fireEvent.change(screen.getByLabelText("מה להוסיף או לתקן?"), {
    target: { value: "כן" },
  });
  fireEvent.click(screen.getByText("שלח לתצוגה"));
};
describe("durable proposal transport", () => {
  it("loads the owned snapshot by conversation and sends only text/revision/idempotency key", async () => {
    await open();
    expect(fetchProposal).toHaveBeenCalledWith(21);
    send();
    await waitFor(() => expect(sendProposal).toHaveBeenCalledTimes(1));
    expect(vi.mocked(sendProposal).mock.calls[0]).toEqual([
      21,
      "כן",
      expect.any(String),
      0,
    ]);
  });
  it("retries the same failed text with exactly the same message key", async () => {
    vi.mocked(sendProposal).mockRejectedValueOnce(new Error("disconnect"));
    await open();
    send();
    await screen.findByRole("alert");
    send();
    await waitFor(() => expect(sendProposal).toHaveBeenCalledTimes(2));
    expect(vi.mocked(sendProposal).mock.calls[1]).toEqual(
      vi.mocked(sendProposal).mock.calls[0],
    );
  });
  it("stale conflict reloads the current preview before another correction", async () => {
    vi.mocked(sendProposal).mockRejectedValueOnce(
      new AssistantApiError("stale", 409, "proposal_stale"),
    );
    await open();
    vi.mocked(fetchProposal).mockResolvedValue({
      ...initial,
      preview: { ...initial.preview, revision: 2 },
    });
    send();
    await screen.findByRole("alert");
    await waitFor(() => expect(fetchProposal).toHaveBeenCalledTimes(2));
    send();
    await waitFor(() => expect(sendProposal).toHaveBeenCalledTimes(2));
    expect(vi.mocked(sendProposal).mock.calls[1][3]).toBe(2);
  });
  it("disabled mode reads history but has no enabled send control", async () => {
    await open(false);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(sendProposal).not.toHaveBeenCalled();
  });
  it("expired server gate disables further edits while preserving history", async () => {
    vi.mocked(sendProposal).mockRejectedValue(
      new AssistantApiError("off", 503, "proposal_disabled"),
    );
    await open();
    send();
    await screen.findByRole("alert");
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByText("נתונים מדומים בלבד")).toBeTruthy();
  });
  it("failed initial load reports error rather than an invented preview", async () => {
    vi.mocked(fetchProposal).mockRejectedValue(new Error("offline"));
    render(<DurableOrderProposal id={21} enabled />);
    await screen.findByRole("alert");
    expect(screen.queryByLabelText("מה להוסיף או לתקן?")).toBeNull();
  });
});
