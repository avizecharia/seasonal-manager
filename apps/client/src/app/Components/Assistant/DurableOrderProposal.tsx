import { useEffect, useMemo, useRef, useState } from "react";
import { ProposalSaveAction, ProposalSnapshot } from "@seasonal-manager/shared-types";
import {
  fetchProposal,
  sendProposal,
  AssistantApiError,
} from "../../Services/Assistant/Assistant.dal";
import { dispatchAlertsChanged } from "../../Helpers/Shared/Alerts.helpers";
import { dispatchBusinessDataChanged } from "../../Helpers/Shared/BusinessData.helpers";
/**
 * A chat save that committed changes business data: mounted lists and banners
 * refetch without a manual reload. Fires at most once per page session per
 * saved receipt (a committed save notifies once; a later mounted recovery of
 * the same receipt does not repeat). Never throws: the save already committed,
 * a notification failure must not unset it or trigger recovery again.
 */
const notifiedSaves = new Set<string>();
const notifySavedOnce = (key: string, seasonId: number | null, status: ProposalSaveAction | null) => {
  if (notifiedSaves.has(key)) return;
  notifiedSaves.add(key);
  try {
    dispatchBusinessDataChanged({ domain: "order", seasonId, status });
    dispatchAlertsChanged();
  } catch {
    /* notification only; the committed save stands */
  }
};
import { newClientMessageId } from "../../Helpers/Assistant/Assistant.helpers";
import { OrderProposalChat } from "./OrderProposalChat";
import {
  RecoveredOrderCommitReview,
  RecoverableReviewAdapter,
} from "./RecoveredOrderCommitReview";
export function DurableOrderProposal({
  id,
  enabled,
  localReviewAdapter,
}: {
  id: number;
  enabled: boolean;
  localReviewAdapter?: (id: number) => RecoverableReviewAdapter;
}) {
  const [saved, setSaved] = useState(false);
  const adapter = useMemo(() => {
    const a = localReviewAdapter?.(id);
    if (!a) return;
    return {
      ...a,
      commit: async (key: string, proof: string) => {
        const r = await a.commit(key, proof);
        setSaved(true);
        notifySavedOnce(`order-${id}-${r.id}`, r.seasonId ?? null, r.action ?? null);
        return r;
      },
      recover: async () => {
        const r = await a.recover();
        setSaved(!!r.receipt);
        if (r.receipt)
          notifySavedOnce(`order-${id}-${r.receipt.id}`, r.receipt.seasonId ?? null, r.receipt.action ?? null);
        return r;
      },
    };
  }, [id, localReviewAdapter]);
  const [snapshot, setSnapshot] = useState<ProposalSnapshot | null>(null),
    [error, setError] = useState("");
  const [serverDisabled, setServerDisabled] = useState(false);
  const generation = useRef(0);
  const attempt = useRef<{
    text: string;
    revision: number;
    key: string;
  } | null>(null);
  useEffect(() => {
    let live = true;
    generation.current += 1;
    setSnapshot(null);
    setError("");
    setServerDisabled(false);
    attempt.current = null;
    fetchProposal(id)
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
  }, [id]);
  if (error) return <p role="alert">{error}</p>;
  if (!snapshot) return <p>טוען הצעת דמה...</p>;
  return (
    <>
      {!saved && (
        <OrderProposalChat
          enabled={enabled && !serverDisabled}
          reviewAvailable={!!adapter}
          preview={snapshot.preview}
          messages={snapshot.messages.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.content,
          }))}
          onSend={async (text, revision) => {
            if (!enabled || serverDisabled) throw new Error("disabled");
            const token = generation.current;
            const a =
              attempt.current?.text === text &&
              attempt.current.revision === revision
                ? attempt.current
                : { text, revision, key: newClientMessageId() };
            attempt.current = a;
            try {
              const next = await sendProposal(id, text, a.key, revision);
              if (token !== generation.current) return;
              setSnapshot(next);
              attempt.current = null;
            } catch (e) {
              if (token !== generation.current) throw e;
              if (
                e instanceof AssistantApiError &&
                e.code === "proposal_disabled"
              )
                setServerDisabled(true);
              if (
                e instanceof AssistantApiError &&
                e.code === "proposal_stale"
              ) {
                const next = await fetchProposal(id);
                if (token !== generation.current) throw e;
                setSnapshot(next);
                attempt.current = null;
              }
              throw e;
            }
          }}
        />
      )}
      {adapter && (
        <RecoveredOrderCommitReview
          revision={snapshot.preview.revision}
          adapter={adapter}
        />
      )}
    </>
  );
                                     }
