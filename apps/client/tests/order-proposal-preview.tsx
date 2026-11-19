// Isolated local Vite entry. Not imported by the app or included in its production build.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  OrderProposalChat,
  ProposalChatMessage,
} from "../src/app/Components/Assistant/OrderProposalChat";
// Test-only entry exercises the server resolver with synthetic fixtures, never a production client dependency.
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  applyProposalMessage,
  newProposal,
  proposalPreview,
  ProposalCatalog,
} from "../../server/src/app/Assistant/Helpers/Assistant.order-proposal";
const ctx = { ownerId: 2, conversationId: 1, draftId: "synthetic-local-only" };
const catalog: ProposalCatalog = {
  seasons: [{ id: 8, ownerId: 2, name: "ארכיון הזמנות 2026" }],
  customers: [{ id: 1, ownerId: 2, name: "לקוח דמה" }],
  packs: [
    {
      id: 1,
      productId: 1,
      ownerId: 2,
      seasonId: 8,
      product: "ענב דמה",
      supplier: "ספק דמה",
      grade: "רגיל",
      unitsPerCarton: 10,
      unitPrice: 9,
      availableCartons: 5,
    },
    {
      id: 2,
      productId: 2,
      ownerId: 2,
      seasonId: 8,
      product: "תפוח דמה",
      supplier: "ספק דמה",
      grade: "מובחר",
      unitsPerCarton: 12,
      unitPrice: 2.55,
      availableCartons: 3,
    },
  ],
};
const intro =
  "דוגמאות לניסוחים נתמכים:\nעונה ארכיון הזמנות 2026\nלקוח לקוח דמה\nהוסף 2 קרטונים של ענב דמה\nעדכן 3 קרטונים של ענב דמה\nבטל הצעה";
function App() {
  const [state, setState] = useState(() => newProposal(ctx));
  const [messages, setMessages] = useState<ProposalChatMessage[]>([
    { id: 0, role: "assistant", text: intro },
  ]);
  return (
    <OrderProposalChat
      preview={proposalPreview(state, ctx, catalog)}
      messages={messages}
      onSend={async (text, revision) => {
        const result = applyProposalMessage(
          state,
          text,
          revision,
          ctx,
          catalog,
        );
        setState(result.state);
        setMessages((old) => [
          ...old,
          { id: old.length + 1, role: "user", text },
          { id: old.length + 2, role: "assistant", text: result.reply },
        ]);
      }}
    />
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("missing local preview root");
createRoot(root).render(<App />);
