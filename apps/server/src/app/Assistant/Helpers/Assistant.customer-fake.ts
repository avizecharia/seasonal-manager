/** Reviewed fake-only syntax. Not a model or general natural-language interpreter.
 * Unknown input asks a question, never becomes a generic assistant request. */
export function fakeCustomerInterpretation(text: string): unknown {
  if (text === "מחק את המייל") return { kind: "update", fields: { email: null } };
  if (text === "מחק את הטלפון") return { kind: "update", fields: { phone: null } };
  if (text === "בטל את ההצעה") return { kind: "cancel" };
  const labels: Record<string, string> = { "שם": "name", "טלפון": "phone", "מייל": "email" };
  const fields: Record<string, string> = {};
  for (const line of text.trim().split("\n")) {
    const match = /^(שם|טלפון|מייל):\s*(.+)$/u.exec(line.trim());
    if (!match || Object.prototype.hasOwnProperty.call(fields, labels[match[1]])) return { kind: "clarify" };
    fields[labels[match[1]]] = match[2];
  }
  return { kind: "update", fields };
}
