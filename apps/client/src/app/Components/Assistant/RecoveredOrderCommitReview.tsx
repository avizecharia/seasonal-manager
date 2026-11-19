import { useEffect, useState } from "react";
import {
  CommitReceipt,
  CommitReview,
  OrderCommitReview,
  ReviewAdapter,
} from "./OrderCommitReview";
export interface RecoverableReviewAdapter extends ReviewAdapter {
  canReview?: boolean;
  recover(): Promise<{
    review?: CommitReview;
    receipt?: CommitReceipt;
    uncertain?: boolean;
  }>;
}
/** Recovery must finish before any new review. Server owns pending proof and saved receipt. */
export function RecoveredOrderCommitReview({
  revision,
  adapter,
}: {
  revision: number;
  adapter: RecoverableReviewAdapter;
}) {
  const [state, setState] = useState<Awaited<
    ReturnType<RecoverableReviewAdapter["recover"]>
  > | null>(null);
  const [failed, setFailed] = useState(false),
    [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    setState(null);
    setFailed(false);
    adapter
      .recover()
      .then((next) => {
        if (live) setState(next);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [adapter, reload]);
  if (failed)
    return (
      <p role="alert">
        לא הצלחנו לבדוק אם ההצעה כבר נשמרה. לא תיפתח שמירה חדשה.
        <button onClick={() => setReload((x) => x + 1)}>
          בדיקת התוצאה מחדש
        </button>
      </p>
    );
  if (!state) return <p role="status">בודק תוצאה שמורה לפני המשך...</p>;
  return (
    <OrderCommitReview
      revision={revision}
      enabled={adapter.canReview !== false}
      adapter={adapter}
      initialReview={state.review}
      initialReceipt={state.receipt}
      initialUncertain={state.uncertain}
    />
  );
}
