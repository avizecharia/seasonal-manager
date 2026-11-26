import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AssistantLauncher } from "./AssistantLauncher";

interface Call {
  url: string;
  method: string;
  body?: unknown;
}
const calls: Call[] = [];
let enabled = true;
let failSend = false;
let proposalEnabled = false;
let customerEnabled = false;
let actionEnabled=false;
let conversations: {
  id: number;
  title: string;
  createdAt: number;
  updatedAt: number;
  actionMode?: boolean;
  kind?: "assistant" | "order_proposal" | "customer_proposal";
}[] = [];
const stored: Record<number, unknown[]> = {};

const respond = (data: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(data), { status });

beforeEach(() => {
  calls.length = 0;
  enabled = true;
  failSend = false;
  proposalEnabled = false;
  customerEnabled = false;actionEnabled=false;
  conversations = [];
  Object.keys(stored).forEach((k) => delete stored[Number(k)]);
  globalThis.fetch = vi.fn(
    async (url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url).replace("/api/assistant", "");
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url: u, method, body });
      if (u === "/customer-proposals/status")
        return respond({available:true,enabled:customerEnabled,mode:"fake_fixed_syntax_no_save"});
      if (u === "/customer-proposals/31")
        return respond({preview:{revision:1,fields:{name:"לקוח דמה שמור",phone:null,email:null},readyForReview:true,saved:false,saveAvailable:false,issues:[],question:null},messages:[]});
      if (u === "/proposals/status")
        return respond({ enabled: proposalEnabled });
      if (u === "/proposals" && method === "POST")
        return respond(
          {
            id: 21,
            title: "הצעת הזמנה מדומה",
            kind: "order_proposal",
            createdAt: 1,
            updatedAt: 1,
          },
          201,
        );
      if (u === "/proposals/21")
        return respond({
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
              content: "הודעת דמה שמורה",
              createdAt: 1,
            },
          ],
        });
      if(u==="/actions/status")return respond({enabled:actionEnabled});
      if (u === "/status") return respond({ enabled });
      if (u === "/conversations" && method === "GET")
        return respond(conversations);
      if (u === "/conversations" && method === "POST")
        return respond({ kind: "assistant", id: 7, title: "", createdAt: 1, updatedAt: 1 }, 201);
      const msgs = /^\/conversations\/(\d+)\/messages$/.exec(u);
      if (msgs && method === "GET")
        return respond(stored[Number(msgs[1])] ?? []);
      if (msgs && method === "POST") {
        if (failSend)
          return respond(
            {
              code: "assistant_failed",
              message: "העוזר לא הצליח לענות. ההודעה לא נשמרה, אפשר לנסות שוב",
            },
            503,
          );
        return respond(
          {
            user: {
              id: 1,
              conversationId: 7,
              role: "user",
              content: body.content,
              createdAt: 1,
            },
            assistant: {
              id: 2,
              conversationId: 7,
              role: "assistant",
              content: "תשובה",
              createdAt: 2,
            },
          },
          201,
        );
      }
      if (/^\/conversations\/\d+$/.test(u) && method === "DELETE")
        return respond(null, 204);
      return respond({}, 404);
    },
  ) as unknown as typeof fetch;
});

const open = async () => {
  render(<AssistantLauncher />);
  fireEvent.click(screen.getByLabelText("פתח את העוזר"));
  await screen.findByTestId("assistant-panel");
};

describe("AssistantLauncher", () => {
  it("כפתור צף פותח חלונית וסוגר עם Esc, ואין קריאות לשרת לפני הפתיחה", async () => {
    render(<AssistantLauncher />);
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("פתח את העוזר"));
    expect(await screen.findByTestId("assistant-panel")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByTestId("assistant-panel")).toBeNull(),
    );
  });

  it("רשימת שיחות קודמות נטענת ופתיחת שיחה טוענת את ההודעות שלה", async () => {
    conversations = [
      { kind: "assistant", id: 3, title: "מלאי אתרוגים", createdAt: 1, updatedAt: 5 },
    ];
    stored[3] = [
      {
        id: 10,
        conversationId: 3,
        role: "user",
        content: "שלום",
        createdAt: 1,
      },
      {
        id: 11,
        conversationId: 3,
        role: "assistant",
        content: "היי",
        createdAt: 2,
      },
    ];
    await open();
    fireEvent.click(await screen.findByText("מלאי אתרוגים"));
    expect(await screen.findByText("שלום")).toBeTruthy();
    expect(screen.getByText("היי")).toBeTruthy();
    fireEvent.click(screen.getByText("כל השיחות"));
    expect(await screen.findByText("מלאי אתרוגים")).toBeTruthy();
  });

  it("עוזר לא מחובר: מוצגת הודעה, אי אפשר לשלוח, ושום שיחה לא נוצרת", async () => {
    enabled = false;
    await open();
    expect(await screen.findByText(/העוזר עדיין לא מחובר\. אפשר/)).toBeTruthy();
    fireEvent.click(screen.getByText("שיחה חדשה"));
    const input = screen.getByLabelText("הודעה לעוזר") as HTMLTextAreaElement;
    expect(input.disabled).toBe(true);
    expect((screen.getByText("שלח") as HTMLButtonElement).disabled).toBe(true);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("שיחה חדשה נוצרת רק בשליחה הראשונה ואז מוצגת התשובה", async () => {
    await open();
    await screen.findByText(/עדיין אין שיחות/);
    fireEvent.click(screen.getByText("שיחה חדשה"));
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    fireEvent.change(screen.getByLabelText("הודעה לעוזר"), {
      target: { value: "מה המצב" },
    });
    fireEvent.click(screen.getByText("שלח"));
    expect(await screen.findByText("תשובה")).toBeTruthy();
    expect(
      (screen.getByLabelText("הודעה לעוזר") as HTMLTextAreaElement).value,
    ).toBe("");
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
      "/conversations",
      "/conversations/7/messages",
    ]);
  });

  it("כשל בשליחה: הטקסט נשאר בתיבה, מוצגת שגיאה, וניסיון חוזר שולח את אותו מזהה בלי ליצור שיחה נוספת", async () => {
    await open();
    await screen.findByText(/עדיין אין שיחות/);
    fireEvent.click(screen.getByText("שיחה חדשה"));
    failSend = true;
    fireEvent.change(screen.getByLabelText("הודעה לעוזר"), {
      target: { value: "ננסה" },
    });
    fireEvent.click(screen.getByText("שלח"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      (screen.getByLabelText("הודעה לעוזר") as HTMLTextAreaElement).value,
    ).toBe("ננסה");
    failSend = false;
    fireEvent.click(screen.getByText("שלח"));
    expect(await screen.findByText("תשובה")).toBeTruthy();
    const sends = calls.filter(
      (c) => c.method === "POST" && c.url.endsWith("/messages"),
    );
    expect(sends).toHaveLength(2);
    expect((sends[0].body as { clientMessageId: string }).clientMessageId).toBe(
      (sends[1].body as { clientMessageId: string }).clientMessageId,
    );
    expect(
      calls.filter((c) => c.url === "/conversations" && c.method === "POST"),
    ).toHaveLength(1);
  });

  it("מחיקת שיחה דורשת אישור", async () => {
    conversations = [{ kind: "assistant", id: 3, title: "למחוק", createdAt: 1, updatedAt: 5 }];
    await open();
    await screen.findByText("למחוק");
    vi.spyOn(window, "confirm").mockReturnValueOnce(false);
    fireEvent.click(screen.getByLabelText("מחק את השיחה למחוק"));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    fireEvent.click(screen.getByLabelText("מחק את השיחה למחוק"));
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.method === "DELETE" && c.url === "/conversations/3",
        ),
      ).toBe(true),
    );
  });
});

describe("AssistantLauncher isolation and drafts", () => {
  it("הטיוטה נשמרת לכל שיחה בנפרד כשעוברים בין שיחות", async () => {
    conversations = [
      { kind: "assistant", id: 3, title: "א", createdAt: 1, updatedAt: 5 },
      { kind: "assistant", id: 4, title: "ב", createdAt: 1, updatedAt: 4 },
    ];
    await open();
    fireEvent.click(await screen.findByText("א"));
    await screen.findByLabelText("הודעה לעוזר");
    fireEvent.change(screen.getByLabelText("הודעה לעוזר"), {
      target: { value: "טיוטה א" },
    });
    fireEvent.click(screen.getByText("כל השיחות"));
    fireEvent.click(await screen.findByText("ב"));
    expect(
      (screen.getByLabelText("הודעה לעוזר") as HTMLTextAreaElement).value,
    ).toBe("");
    fireEvent.click(screen.getByText("כל השיחות"));
    fireEvent.click(await screen.findByText("א"));
    expect(
      (screen.getByLabelText("הודעה לעוזר") as HTMLTextAreaElement).value,
    ).toBe("טיוטה א");
  });

  it("כשל בטעינת הרשימה לא מוחק טיוטה שנכתבה", async () => {
    await open();
    await screen.findByText(/עדיין אין שיחות/);
    fireEvent.click(screen.getByText("שיחה חדשה"));
    fireEvent.change(screen.getByLabelText("הודעה לעוזר"), {
      target: { value: "חשוב" },
    });
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(
      async () => new Response("{}", { status: 500 }),
    ) as unknown as typeof fetch;
    fireEvent.click(screen.getByText("כל השיחות"));
    expect(
      await screen.findByText(/לא הצלחנו לטעון את השיחות|שגיאה/),
    ).toBeTruthy();
    globalThis.fetch = real;
    fireEvent.click(screen.getByText("שיחה חדשה"));
    expect(
      (screen.getByLabelText("הודעה לעוזר") as HTMLTextAreaElement).value,
    ).toBe("חשוב");
  });

  it("החלפת משתמש (key חדש) מנקה הכול, ותשובה מאוחרת של המשתמש הקודם לא נכנסת", async () => {
    let release: (r: Response) => void = () => undefined;
    conversations = [
      { kind: "assistant", id: 3, title: "של משתמש א", createdAt: 1, updatedAt: 5 },
    ];
    const base = globalThis.fetch;
    const { rerender } = render(<AssistantLauncher key="u1" />);
    fireEvent.click(screen.getByLabelText("פתח את העוזר"));
    await screen.findByText("של משתמש א");
    globalThis.fetch = vi.fn((url: RequestInfo | URL, init?: RequestInit) =>
      String(url).endsWith("/conversations") && !init?.method
        ? new Promise<Response>((r) => {
            release = r;
          })
        : base(url, init),
    ) as unknown as typeof fetch;
    fireEvent.click(screen.getByText("שיחה חדשה"));
    fireEvent.click(screen.getByText("כל השיחות"));
    globalThis.fetch = base;
    conversations = [];
    rerender(<AssistantLauncher key="u2" />);
    expect(screen.queryByText("של משתמש א")).toBeNull();
    release(
      respond([{ kind: "assistant", id: 3, title: "של משתמש א", createdAt: 1, updatedAt: 5 }]),
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText("של משתמש א")).toBeNull();
    fireEvent.click(screen.getByLabelText("פתח את העוזר"));
    await screen.findByText(/עדיין אין שיחות/);
    expect(screen.queryByText("של משתמש א")).toBeNull();
  });
});

describe("Assistant current season hint", () => {
  it("captures the current UI season for a turn; retries keep the original season context", async () => {
    const view = render(<AssistantLauncher currentSeasonId={71} />);
    fireEvent.click(screen.getByLabelText("פתח את העוזר"));
    await screen.findByText(/עדיין אין שיחות/);
    fireEvent.click(screen.getByText("שיחה חדשה"));
    failSend = true;
    fireEvent.change(screen.getByLabelText("הודעה לעוזר"), {
      target: { value: "מה הרווח?" },
    });
    fireEvent.click(screen.getByText("שלח"));
    await screen.findByRole("alert");
    view.rerender(<AssistantLauncher currentSeasonId={72} />);
    failSend = false;
    fireEvent.click(screen.getByText("שלח"));
    await screen.findByText("תשובה");
    const sends = calls.filter(
      (c) => c.method === "POST" && c.url.endsWith("/messages"),
    );
    expect(
      sends.map((c) => (c.body as { currentSeasonId: number }).currentSeasonId),
    ).toEqual([71, 71]);
    expect((sends[0].body as { clientMessageId: string }).clientMessageId).toBe(
      (sends[1].body as { clientMessageId: string }).clientMessageId,
    );
  });
});

describe("proposal entry in actual launcher", () => {
  it("opens a fictional proposal even when ordinary engine is OFF", async () => {
    enabled = false;
    proposalEnabled = true;
    await open();
    fireEvent.click(await screen.findByText("הצעת הזמנה מדומה"));
    await screen.findByText("הודעת דמה שמורה");
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
      "/proposals",
    ]);
    expect(
      (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
        .disabled,
    ).toBe(false);
  });
  it("reopens a saved proposal as read-only while both gates are OFF", async () => {
    enabled = false;
    conversations = [
      {
        id: 21,
        title: "הצעת הזמנה מדומה",
        kind: "order_proposal",
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    await open();
    fireEvent.click(await screen.findByText("הצעת הזמנה מדומה"));
    await screen.findByText("הודעת דמה שמורה");
    expect(
      (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
        .disabled,
    ).toBe(true);
    expect(calls.some((c) => c.url === "/conversations/21/messages")).toBe(
      false,
    );
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });
});

it("keeps an already-open pre-window proposal disabled until normal close/reopen refreshes status", async () => {
  enabled = false;
  proposalEnabled = false;
  customerEnabled = false;actionEnabled=false;
  conversations = [
    {
      id: 21,
      title: "הצעת הזמנה מדומה",
      kind: "order_proposal",
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  await open();
  const statusCalls = () =>
    calls.filter((c) => c.url === "/proposals/status").length;
  expect(statusCalls()).toBe(1);
  proposalEnabled = true;
  fireEvent.click(await screen.findByText("הצעת הזמנה מדומה"));
  await screen.findByText("הודעת דמה שמורה");
  expect(
    (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
      .disabled,
  ).toBe(true);
  expect(statusCalls()).toBe(1);
  fireEvent.click(screen.getByLabelText("סגור את העוזר"));
  fireEvent.click(screen.getByLabelText("פתח את העוזר"));
  await waitFor(() => expect(statusCalls()).toBe(2));
  await waitFor(() =>
    expect(
      (screen.getByLabelText("מה להוסיף או לתקן?") as HTMLTextAreaElement)
        .disabled,
    ).toBe(false),
  );
  expect(calls.some((c) => c.method === "POST")).toBe(false);
});


describe("explicit conversation-kind dispatch", () => {
  it.each([undefined, "future_proposal", "unexpected"])("never opens generic history for missing/unsupported kind %s", async (kind) => {
    conversations = [{ id: 99, title: "unsupported fixture", createdAt: 1, updatedAt: 1, ...(kind === undefined ? {} : { kind }) }] as typeof conversations;
    await open();
    fireEvent.click(await screen.findByText("unsupported fixture"));
    await screen.findByText("סוג השיחה אינו נתמך. לא נפתח מסלול שליחה.");
    expect(calls.some((c) => c.url === "/conversations/99/messages")).toBe(false);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(screen.queryByPlaceholderText("כתוב הודעה...")).toBeNull();
  });
});


describe("durable customer-kind dispatch", () => {
  beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
  afterEach(() => vi.unstubAllGlobals());
  it.each([true,false])("reopens customer kind only on its own endpoint when gate enabled=%s", async (gate) => {
    customerEnabled=gate;
    conversations=[{id:31,title:"טיוטת לקוח",kind:"customer_proposal",createdAt:1,updatedAt:1}];
    await open();
    fireEvent.click(await screen.findByText("טיוטת לקוח"));
    await screen.findByText("לקוח דמה שמור");
    expect(calls.some(c=>c.url==="/customer-proposals/31")).toBe(true);
    expect(calls.some(c=>c.url==="/conversations/31/messages")).toBe(false);
    expect(calls.some(c=>c.url==="/proposals/31")).toBe(false);
    expect((screen.getByLabelText("מה להוסיף או לתקן בדמו?") as HTMLTextAreaElement).disabled).toBe(!gate);
    expect(calls.some(c=>c.method==="POST")).toBe(false);
  });
});

 it.each([true,false])('reopens generic conversations using server actionMode when global actions are enabled: %s',async(actionMode)=>{
  actionEnabled=true;conversations=[{id:51,title:'שיחה שמורה',kind:'assistant',actionMode,createdAt:1,updatedAt:1}];await open();await screen.findByText('פעולות בשיחה ואישור שינויים');fireEvent.click(await screen.findByText('שיחה שמורה'));await screen.findByLabelText(actionMode?'בקשת פעולה בשיחה':'הודעה לעוזר');expect(screen.queryByLabelText(actionMode?'הודעה לעוזר':'בקשת פעולה בשיחה')).toBeNull();
 });
