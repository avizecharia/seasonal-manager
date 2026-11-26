import { GroqProposalTransport } from "../Assistant/Helpers/GroqProposal.transport";
import { parseCustomerInterpretation } from "../Assistant/Helpers/Assistant.customer-interpreter";
import { ProposalInterpretRequest } from "../Assistant/Helpers/Assistant.proposal-interpreter";
import { DEFAULT_MODEL } from "../Assistant/Helpers/GroqAssistant.engine";

const body: ProposalInterpretRequest = {
  model: DEFAULT_MODEL, messages: [{ role: "system", content: "JSON only" }, { role: "user", content: "x" }],
  temperature: 0, max_completion_tokens: 700, response_format: { type: "json_object" },
};
const reply = (content: unknown) => ({
  ok: true, status: 200, headers: { get: () => null },
  body:new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] })).body,
  text: jest.fn().mockResolvedValue(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] })),
});
const customer = { kind: "update", fields: { name: "דני דמה" } };
const order = { changes: [{ kind: "add", product: "ענב דמה", cartons: 2 }] };
const call = (content: unknown, decode?: (r: unknown) => unknown | null) =>
  new GroqProposalTransport(() => "k", jest.fn().mockResolvedValue(reply(content)) as never, () => true, decode).call(body, new AbortController().signal);

describe("shared Groq transport with a caller-supplied strict decoder", () => {
  it("default decoder is still the order one: order shape passes, customer shape is refused", async () => {
    await expect(call(order)).resolves.toEqual(order);
    await expect(call(customer)).rejects.toMatchObject({ code: "invalid_candidate" });
  });
  it("customer decoder accepts only the customer shape", async () => {
    await expect(call(customer, parseCustomerInterpretation)).resolves.toEqual(customer);
    await expect(call(order, parseCustomerInterpretation)).rejects.toMatchObject({ code: "invalid_candidate" });
    await expect(call({ kind: "update", fields: { name: "א" }, save: true }, parseCustomerInterpretation)).rejects.toMatchObject({ code: "invalid_candidate" });
  });
  it("all transport guards still apply with a custom decoder (disabled scope, no key)", async () => {
    const off = new GroqProposalTransport(() => "k", jest.fn() as never, () => false, parseCustomerInterpretation);
    await expect(off.call(body, new AbortController().signal)).rejects.toMatchObject({ code: "transport_disabled" });
    const nokey = new GroqProposalTransport(() => "", jest.fn() as never, () => true, parseCustomerInterpretation);
    await expect(nokey.call(body, new AbortController().signal)).rejects.toMatchObject({ code: "missing_key" });
  });
});
