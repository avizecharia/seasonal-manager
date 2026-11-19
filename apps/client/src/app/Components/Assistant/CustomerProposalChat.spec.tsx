import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CustomerProposalChat } from "./CustomerProposalChat";
import type { CustomerProposalPreview } from "@seasonal-manager/shared-types";

const preview: CustomerProposalPreview = {
  revision: 0, fields: {}, readyForReview: false, saved: false, saveAvailable: false, issues: ["missing_name"], question: "מה שם הלקוח החדש?",
};
beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
});
afterEach(cleanup);
const show = (mode?: "fake_fixed_syntax_no_save" | "free_language_dev_fake_no_save", transport?: "none" | "local_mock" | "external_live") =>
  render(<CustomerProposalChat preview={preview} messages={[]} enabled onSend={async () => undefined} mode={mode} transport={transport} />);

describe("customer draft screen states what actually interprets the message", () => {
  it("defaults to fixed lines and says there is no model and no free language", () => {
    show();
    expect(screen.getByText(/ללא מודל/)).toBeTruthy();
    expect(screen.getByText("זה אינו פענוח שפה חופשית.")).toBeTruthy();
    expect(screen.getByText(/ואין פנייה למודל/)).toBeTruthy();
    expect(screen.queryByText(/Groq/)).toBeNull();
  });
  it("free mode discloses the external model, dev fake data, strict cancel/clear phrases, and no save", () => {
    show("free_language_dev_fake_no_save", "external_live");
    expect(screen.getByText(/פענוח חופשי במודל חיצוני · נתוני דמה בלבד/)).toBeTruthy();
    expect(screen.getByText(/Groq/)).toBeTruthy();
    expect(screen.getByText(/בטל את ההצעה/)).toBeTruthy();
    expect(screen.getAllByText(/לא נוצר לקוח בעסק/).length).toBeGreaterThan(0);
    expect(screen.queryByText("זה אינו פענוח שפה חופשית.")).toBeNull();
    expect(screen.queryByText(/ואין פנייה למודל/)).toBeNull();
    expect(screen.queryByText(/ללא מודל/)).toBeNull();
  });
  it("free mode with a local mock never claims an external model", () => {
    show("free_language_dev_fake_no_save", "local_mock");
    expect(screen.queryByText(/Groq/)).toBeNull();
    expect(screen.queryByText(/נשלחות למודל חיצוני/)).toBeNull();
    expect(screen.getByText(/מוק מקומי/, { selector: ".proposal-eyebrow" })).toBeTruthy();
    expect(screen.getByText(/אין פנייה למודל חיצוני, ושום מידע/)).toBeTruthy();
  });
  it("free mode without a declared transport is treated as not external", () => {
    show("free_language_dev_fake_no_save");
    expect(screen.queryByText(/Groq/)).toBeNull();
  });
});
