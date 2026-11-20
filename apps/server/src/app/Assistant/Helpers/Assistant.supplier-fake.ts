/**
 * Deterministic fixed-syntax supplier interpretation. Internal test fallback only -
 * the product path is the natural-language interpreter; this never replaces it.
 * One line per message: "שם: X", "טלפון: Y", "אימייל: Z", or an explicit cancel.
 */
import { clean, clearMention } from "./Assistant.proposal-fields";
import { SUPPLIER_LABELS } from "./Assistant.supplier-proposal";

export function fakeSupplierInterpretation(text: string): unknown {
  const n = clean(text);
  if (/^(?:בטל|בטל את ההצעה|בטל את הספק|בטל את הספק החדש)[.!?]?$/u.test(n))
    return { kind: "cancel" };
  if (clearMention(n, "phone", SUPPLIER_LABELS))
    return { kind: "update", fields: { phone: null } };
  if (clearMention(n, "email", SUPPLIER_LABELS))
    return { kind: "update", fields: { email: null } };
  const fields: Record<string, string> = {};
  const name = /^שם:\s*(.+)$/u.exec(n);
  if (name) fields["name"] = name[1].trim();
  const phone = /^טלפון:\s*(.+)$/u.exec(n);
  if (phone) fields["phone"] = phone[1].trim();
  const email = /^אימייל:\s*(.+)$/u.exec(n);
  if (email) fields["email"] = email[1].trim();
  return Object.keys(fields).length ? { kind: "update", fields } : { kind: "clarify" };
}
