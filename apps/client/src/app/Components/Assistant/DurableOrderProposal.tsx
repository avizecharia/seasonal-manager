import { useEffect, useMemo, useRef, useState } from "react";
import { ProposalSnapshot } from "@seasonal-manager/shared-types";
import {
  fetchProposal,
  sendProposal,
  AssistantApiError,
} from "../../Services/Assistant/Assistant.dal";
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
        return r;
      },
      recover: async () => {
        const r = await a.recover();
        setSaved(!!r.receipt);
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
