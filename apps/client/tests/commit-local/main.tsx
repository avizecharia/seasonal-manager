import "../../src/styles.css";
import type { Season } from "@seasonal-manager/shared-types";
import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { OrderEditForm } from "../../src/app/Components/Sale/OrderEditForm";
import { RecoverableReviewAdapter } from "../../src/app/Components/Assistant/RecoveredOrderCommitReview";
import { ReviewInvalid } from "../../src/app/Components/Assistant/OrderCommitReview";
import { AssistantLauncher } from "../../src/app/Components/Assistant/AssistantLauncher";
async function api(path: string, body?: unknown) {
  const r = await fetch("/api/" + path, {
    credentials: "same-origin",
    ...(body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!r.ok) {
    if (r.status === 409) throw new ReviewInvalid();
    throw new Error("request_failed");
  }
  return r.json();
}
function Local() {
  const [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [edit, setEdit] = useState<{ saleId: number; season: Season } | null>(null);
  useEffect(() => {
    api("auth/me")
      .then(() => setLoaded(true))
      .catch(() => undefined);
  }, []);
  const localReviewAdapter = useMemo(
    () =>
      (id: number): RecoverableReviewAdapter => ({
        review: (action, revision) =>
          api(`local-review/${id}/review`, { action, revision }),
        commit: (confirmationId, fingerprint) =>
          api(`local-review/${id}/commit`, { confirmationId, fingerprint }),
        recover: () => api(`local-review/${id}/recover`, {}),
        openOrder: async () => setEdit(await api(`local-review/${id}/saved`)),
      }),
    [],
  );
  if (!loaded)
    return (
      <form
        dir="rtl"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          try {
            await api("auth/login", {
              email: form.get("email"),
              password: form.get("password"),
            });
            setLoaded(true);
          } catch {
            setError("הכניסה נכשלה");
          }
        }}
      >
        <h1>כניסת בדיקה מקומית</h1>
        <label>
          אימייל
          <input
            name="email"
            type="email"
            defaultValue="recovery-owner@example.test"
          />
        </label>
        <label>
          סיסמה
          <input
            name="password"
            type="password"
            defaultValue="local-recovery-fixture-only"
          />
        </label>
        <button>כניסה</button>
        {error}
      </form>
    );
  if (edit)
    return (
      <MemoryRouter>
        <section
          dir="rtl"
          style={{
            padding: 24,
            background: "white",
            maxWidth: 720,
            margin: "20px auto",
          }}
        >
          <h1>עריכת ההזמנה השמורה</h1>
          <p>מסך העריכה הרגיל, טעינה בלבד בבדיקה זו</p>
          <OrderEditForm
            id={edit.saleId}
            season={edit.season}
            onSaved={() => undefined}
          />
        </section>
      </MemoryRouter>
    );
  return (
    <MemoryRouter>
      <h1>בדיקת הצעה בשיחה המקומית</h1>
      <AssistantLauncher localReviewAdapter={location.search.includes("app=1")?undefined:localReviewAdapter} />
    </MemoryRouter>
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("missing local test root");
createRoot(root).render(<Local />);
