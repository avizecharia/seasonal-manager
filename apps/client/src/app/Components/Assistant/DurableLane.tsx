import { useEffect, useRef, useState, type ReactNode } from "react";
import { AssistantApiError } from "../../Services/Assistant/Assistant.dal";
import { newClientMessageId } from "../../Helpers/Assistant/Assistant.helpers";

interface SnapshotLike {
  preview: { revision: number };
}

/**
 * Generic durable chat-lane container: loads the lane snapshot, sends turns
 * with idempotent client message keys, and recovers from a stale revision by
 * refetching once. Used by the supplier and purchase lanes; the lane-specific
 * card is injected as `render`.
 */
export function DurableLane<S extends SnapshotLike>({
  id,
  enabled,
  fetchSnapshot,
  sendTurn,
  staleCode,
  loadingLabel,
  render,
}: {
  id: number;
  enabled: boolean;
  fetchSnapshot: (id: number) => Promise<S>;
  sendTurn: (
    id: number,
    text: string,
    clientMessageId: string,
    expectedRevision: number,
  ) => Promise<S>;
  staleCode: string;
  loadingLabel: string;
  render: (
    snapshot: S,
    onSend: (text: string, revision: number) => Promise<void>,
    enabled: boolean,
  ) => ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<S | null>(null);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const attempt = useRef<{ text: string; revision: number; key: string } | null>(null);

  useEffect(() => {
    let live = true;
    generation.current += 1;
    setSnapshot(null);
    setError("");
    attempt.current = null;
    fetchSnapshot(id)
      .then((s) => {
        if (live) setSnapshot(s);
      })
      .catch(() => {
        if (live) setError("לא הצלחנו לטעון את ההצעה. חזור לרשימה ונסה שוב.");
      });
    return () => {
      live = false;
      generation.current += 1;
    };
    // fetchSnapshot is a stable module-level function.
  }, [id, fetchSnapshot]);

  if (error) return <p role="alert">{error}</p>;
  if (!snapshot) return <p>{loadingLabel}</p>;

  const onSend = async (text: string, revision: number) => {
    if (!enabled) throw new Error("disabled");
    const token = generation.current;
    const a =
      attempt.current?.text === text && attempt.current.revision === revision
        ? attempt.current
        : { text, revision, key: newClientMessageId() };
    attempt.current = a;
    try {
      const next = await sendTurn(id, text, a.key, revision);
      if (token !== generation.current) return;
      setSnapshot(next);
      attempt.current = null;
    } catch (e) {
      if (token !== generation.current) throw e;
      if (e instanceof AssistantApiError && e.code === staleCode) {
        const next = await fetchSnapshot(id);
        if (token === generation.current) {
          setSnapshot(next);
          attempt.current = null;
        }
      }
      throw e;
    }
  };

  return <>{render(snapshot, onSend, enabled)}</>;
}
