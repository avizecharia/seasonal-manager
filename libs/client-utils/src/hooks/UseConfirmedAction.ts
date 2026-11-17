import { useRef, useState } from 'react';
import { isNotFoundError, isUncertainOutcome } from '../http/Http';
import { messageOf } from '../helpers/Errors';

export type ConfirmedActionWording = {
  /** Shown when the connection dropped mid-action and the outcome is unknown. */
  uncertain: string;
  /** Shown when the status check itself cannot reach the server. */
  stillOffline: string;
  /** Shown with the refreshed preview when the action still needs a fresh confirmation. */
  stillApplies: string;
  /** Shown when the status check shows the action already took effect or the record is no longer available. */
  recovered: string;
};

export const DELETE_WORDING: ConfirmedActionWording = {
  uncertain: 'החיבור נותק באמצע הפעולה - לא ידוע אם היא בוצעה. כשהחיבור יחזור לחצו שוב על האישור: נבדוק קודם את הסטטוס, כדי לא לבצע את הפעולה פעמיים.',
  stillOffline: 'החיבור עדיין לא חזר - הסטטוס עדיין לא ידוע. לחצו שוב כשהחיבור חוזר ונבדוק.',
  stillApplies: 'הרשומה עדיין קיימת - פרטי הפעולה העדכניים מוצגים. אשרו שוב כדי לבצע.',
  recovered: 'הרשומה כבר לא זמינה - הרשימה עודכנה',
};

/**
 * One safe lifecycle for a confirmed destructive action (delete, cancel): a dropped connection never
 * shows false success and never re-sends the action blindly. After an uncertain attempt, the next click
 * first checks the record's current status: already applied/unavailable -> recovered without re-sending;
 * still there -> the CURRENT impact preview is shown and only a fresh explicit confirmation re-sends.
 */
export function useConfirmedAction<Preview, Result>(args: {
  /** Reads the current impact for display; also the default status probe. A 404 means the record is no longer available. */
  preview: () => Promise<Preview>;
  confirm: () => Promise<Result>;
  /** Optional separate status probe (when preview is static text). Default: preview. */
  probe?: () => Promise<unknown>;
  /** True when the probe shows the action already took effect, so nothing may be re-sent. Default: never (a probe 404 covers it). */
  alreadyApplied?: (probeResult: unknown) => boolean;
  /** Called on success with the result, and with null when the status check showed the action already applied. */
  onDone: (result: Result | null) => void;
  onNotice?: (text: string) => void;
  successNotice?: (result: Result) => string;
  wording?: Partial<ConfirmedActionWording>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** The re-fetched impact shown after an uncertain attempt, when the action still needs doing. */
  const [freshPreview, setFreshPreview] = useState<Preview | null>(null);
  const unknown = useRef(false);
  const inFlight = useRef(false);
  const wording = { ...DELETE_WORDING, ...args.wording };

  const recover = () => {
    unknown.current = false;
    args.onDone(null);
    args.onNotice?.(wording.recovered);
  };

  const confirm = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      if (unknown.current) {
        // The previous attempt's outcome is unknown: check the record's status before anything destructive.
        let probeResult: unknown;
        try {
          probeResult = await (args.probe ?? args.preview)();
        } catch (probeError) {
          if (isNotFoundError(probeError)) { recover(); return; }
          if (isUncertainOutcome(probeError)) { setError(wording.stillOffline); setBusy(false); return; }
          throw probeError;
        }
        if (args.alreadyApplied?.(probeResult)) { recover(); return; }
        // Still there: never re-send silently. Refresh the impact preview and require a fresh confirmation.
        try {
          setFreshPreview(args.probe ? await args.preview() : (probeResult as Preview));
        } catch (previewError) {
          if (isNotFoundError(previewError)) { recover(); return; }
          if (isUncertainOutcome(previewError)) { setError(wording.stillOffline); setBusy(false); return; }
          throw previewError;
        }
        unknown.current = false;
        setError(wording.stillApplies);
        setBusy(false);
        return;
      }
      const result = await args.confirm();
      args.onDone(result);
      if (args.successNotice) args.onNotice?.(args.successNotice(result));
    } catch (err) {
      if (isNotFoundError(err)) recover();
      else if (isUncertainOutcome(err)) {
        unknown.current = true;
        setError(wording.uncertain);
        setBusy(false);
      } else {
        setError(messageOf(err).join(' '));
        setBusy(false);
      }
    } finally {
      inFlight.current = false;
    }
  };

  const reset = () => {
    unknown.current = false;
    setError('');
    setFreshPreview(null);
    setBusy(false);
  };

  return { busy, error, freshPreview, confirm, reset };
  }
