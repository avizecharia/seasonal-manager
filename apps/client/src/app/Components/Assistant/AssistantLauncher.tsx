import { ActionChat } from './ActionChat';
import { createConversation as createActionConversation } from '../../Services/Assistant/Assistant.dal';
import { DurableCustomerProposal } from './DurableCustomerProposal';
import { DurableSupplierProposal } from './DurableSupplierProposal';
import { DurablePurchaseProposal } from './DurablePurchaseProposal';
import { customerProposalStatus, createCustomerProposal, createSupplierProposal, createPurchaseProposal } from '../../Services/Assistant/Assistant.dal';
import type {
  ProposalSaveTarget,
  Season,
} from "@seasonal-manager/shared-types";
import {
  proposalSaveStatus,
  proposalSaveAdapter,
} from "../../Services/Assistant/ProposalSave.dal";
import { getSeasons } from "../../Services/Season/Season.dal";
import { OrderEditForm } from "../Sale/OrderEditForm";
import { useCallback, useEffect, useRef, useState } from "react";
import { ASSISTANT_MAX_MESSAGE_LENGTH } from "@seasonal-manager/shared-types";
import { useAssistant } from "../../Hooks/Assistant/Assistant.controll";
import { DISABLED_NOTICE } from "../../Helpers/Assistant/Assistant.helpers";
import "./assistant.css";
import {
  fetchProposalStatus,
  createProposal,
} from "../../Services/Assistant/Assistant.dal";
import type { RecoverableReviewAdapter } from "./RecoveredOrderCommitReview";
import { DurableOrderProposal } from "./DurableOrderProposal";

const icon = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

/** Floating button that opens the assistant over whatever screen is showing; the page underneath stays mounted. */
export function AssistantLauncher({
  currentSeasonId,
  localReviewAdapter,
}: {
  currentSeasonId?: number;
  localReviewAdapter?: (id: number) => RecoverableReviewAdapter;
}) {
  const [actionEnabled,setActionEnabled]=useState(false);
  const [actionConversation,setActionConversation]=useState<number|null>(null);

  const [saveCapability, setSaveCapability] = useState(false);
  const [saveEnabled, setSaveEnabled] = useState(false);
  const [savedEditor, setSavedEditor] = useState<{
    saleId: number;
    season: Season;
  } | null>(null);
  const [savedError, setSavedError] = useState("");
  const openSaved = useCallback(async (target: ProposalSaveTarget) => {
    setSavedError("");
    if (target.state !== "editable" || !target.saleId) {
      setSavedError(
        target.state === "cancelled"
          ? "ההזמנה בוטלה. תוצאת השמירה המקורית נשמרת לצורך זיהוי, ואין ליצור אותה שוב."
          : "ההזמנה אינה זמינה לעריכה. אין ליצור אותה שוב.",
      );
      return;
    }
    try {
      const season = (await getSeasons()).find((s) => s.id === target.seasonId);
      if (!season) throw Error();
      setSavedEditor({ saleId: target.saleId, season });
    } catch {
      setSavedError("לא הצלחנו לפתוח את ההזמנה. לא נוצרה הזמנה נוספת.");
    }
  }, []);
  const saveFactory = useCallback(
    (id: number) => proposalSaveAdapter(id, openSaved, saveEnabled),
    [openSaved, saveEnabled],
  );
  const [customerEnabled,setCustomerEnabled]=useState(false);
  const [customerTransport,setCustomerTransport]=useState<'none'|'local_mock'|'external_live'>('none');
  const [customerMode,setCustomerMode]=useState<'fake_fixed_syntax_no_save'|'free_language_dev_fake_no_save'>('fake_fixed_syntax_no_save');
  const [customerId,setCustomerId]=useState<number|null>(null);
  const [customerCreating,setCustomerCreating]=useState(false);
  const customerLock=useRef(false);
  const [proposalEnabled, setProposalEnabled] = useState(false);
  const [proposalId, setProposalId] = useState<number | null>(null);
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [purchaseId, setPurchaseId] = useState<number | null>(null);
  const [laneCreating, setLaneCreating] = useState(false);
  const laneLock = useRef(false);
  const laneOpen = supplierId !== null || purchaseId !== null || actionConversation !== null;
  const [proposalError, setProposalError] = useState("");
  const creating = useRef(false);
  const [creatingProposal, setCreatingProposal] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(()=>{if(!open)return;let live=true;void fetch('/api/assistant/actions/status').then(r=>r.ok?r.json():null).then(v=>{if(live)setActionEnabled(v?.enabled===true);}).catch(()=>undefined);return()=>{live=false;};},[open]);
  const chat = useAssistant(open, currentSeasonId);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open)
      proposalSaveStatus()
        .then((s) => {
          setSaveCapability(s.available && s.mode === "managed_fake_only");
          setSaveEnabled(s.enabled);
        })
        .catch(() => setSaveCapability(false));
  }, [open]);
  useEffect(() => {
    if (open)
      fetchProposalStatus()
        .then((x) => setProposalEnabled(x.enabled))
        .catch(() => setProposalEnabled(false));
  }, [open]);
  useEffect(()=>{
    if(open)customerProposalStatus().then(s=>{const known=s.mode==='fake_fixed_syntax_no_save'||s.mode==='free_language_dev_fake_no_save';setCustomerEnabled(s.available&&s.enabled&&known);setCustomerTransport(s.transport==='external_live'||s.transport==='local_mock'?s.transport:'none');setCustomerMode(s.mode==='free_language_dev_fake_no_save'?'free_language_dev_fake_no_save':'fake_fixed_syntax_no_save');}).catch(()=>{setCustomerEnabled(false);setCustomerMode('fake_fixed_syntax_no_save');setCustomerTransport('none');});
  },[open]);
  const startCustomer=async()=>{
    if(customerLock.current)return;
    customerLock.current=true;setCustomerCreating(true);setProposalError('');
    try{const c=await createCustomerProposal();setCustomerId(c.id);}catch{setProposalError('לא הצלחנו לפתוח הצעת לקוח מדומה.');}
    finally{customerLock.current=false;setCustomerCreating(false);}
  };
  const startProposal = async () => {
    if (creating.current) return;
    creating.current = true;
    setCreatingProposal(true);
    setProposalError("");
    try {
      const c = await createProposal();
      setProposalId(c.id);
    } catch {
      setProposalError("לא הצלחנו לפתוח הצעת דמה. נסה שוב.");
    } finally {
      creating.current = false;
      setCreatingProposal(false);
    }
  };
  const startLane = async (lane: 'supplier' | 'purchase') => {
    if (laneLock.current) return;
    laneLock.current = true;
    setLaneCreating(true);
    setProposalError('');
    try {
      const c = lane === 'supplier' ? await createSupplierProposal() : await createPurchaseProposal();
      if (lane === 'supplier') setSupplierId(c.id); else setPurchaseId(c.id);
    } catch {
      setProposalError(lane === 'supplier' ? 'לא הצלחנו לפתוח הצעת ספק בשיחה.' : 'לא הצלחנו לפתוח הצעת רכישה בשיחה.');
    } finally {
      laneLock.current = false;
      setLaneCreating(false);
    }
  };
  const disabled = chat.status !== null && !chat.status.enabled;
  const autoLane = useRef(false);
  useEffect(() => {
    if (!open || chat.view === 'list') { autoLane.current = false; return; }
    if (!actionEnabled || !disabled || actionConversation !== null || autoLane.current) return;
    autoLane.current = true;
    void createActionConversation().then((c) => setActionConversation(c.id)).catch(() => setProposalError('לא הצלחנו לפתוח שיחה'));
  }, [open, chat.view, actionEnabled, disabled, actionConversation]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [chat.messages.length, chat.pending]);
  useEffect(() => {
    if (open && chat.view === "chat") inputRef.current?.focus();
  }, [open, chat.view]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <>
      {!open && (
        <button
          ref={buttonRef}
          type="button"
          className="assistant-fab"
          aria-label="פתח את העוזר"
          onClick={() => setOpen(true)}
        >
          <svg {...icon}>
            <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </button>
      )}
      {open && (
        <section
          className="assistant-panel"
          role="dialog"
          aria-label="העוזר"
          data-testid="assistant-panel"
        >
          <header className="assistant-head">
            {proposalId !== null || customerId !== null || laneOpen ? (
              <button
                type="button"
                className="assistant-link"
                onClick={() => {
                  setProposalId(null);
                  setCustomerId(null);
                  setSupplierId(null);
                  setPurchaseId(null);
                  setActionConversation(null);
                  void chat.reloadList();
                }}
              >
                כל השיחות
              </button>
            ) : chat.view === "chat" ? (
              <button
                type="button"
                className="assistant-link"
                onClick={chat.backToList}
              >
                כל השיחות
              </button>
            ) : (
              <strong>העוזר</strong>
            )}
            <span className="assistant-head-actions">
              {proposalId === null && customerId === null && !laneOpen && chat.view === "list" && (
                <button
                  type="button"
                  className="assistant-link"
                  onClick={chat.startNew}
                >
                  שיחה חדשה
                </button>
              )}
              <button
                type="button"
                className="assistant-close"
                aria-label="סגור את העוזר"
                onClick={close}
              >
                ×
              </button>
            </span>
          </header>
          {proposalId === null && customerId === null && !laneOpen && disabled && !actionEnabled && (
            <p className="assistant-banner" role="status">
              {DISABLED_NOTICE}
            </p>
          )}

          {savedError && <p role="alert">{savedError}</p>}
          {savedEditor ? (
            <div className="assistant-body">
              <p>נתוני דמה בלבד. עריכת הזמנה קיימת.</p>
              <button onClick={() => setSavedEditor(null)}>
                חזרה לתוצאת השמירה
              </button>
              <OrderEditForm
                id={savedEditor.saleId}
                season={savedEditor.season}
                onSaved={() => setSavedEditor(null)}
              />
            </div>
          ) : (
            <>
              {proposalError && <p role="alert">{proposalError}</p>}
              {actionConversation !== null ? <ActionChat conversation={actionConversation} currentSeasonId={currentSeasonId}/> : customerId !== null ? (
                <div className="assistant-body"><DurableCustomerProposal key={customerId} id={customerId} enabled={customerEnabled} mode={customerMode} transport={customerTransport}/></div>
              ) : supplierId !== null ? (
                <div className="assistant-body"><DurableSupplierProposal key={supplierId} id={supplierId} /></div>
              ) : purchaseId !== null ? (
                <div className="assistant-body"><DurablePurchaseProposal key={purchaseId} id={purchaseId} /></div>
              ) : proposalId !== null ? (
                <div className="assistant-body">
                  <DurableOrderProposal
                    key={proposalId}
                    id={proposalId}
                    enabled={proposalEnabled}
                    localReviewAdapter={
                      localReviewAdapter ??
                      (saveCapability ? saveFactory : undefined)
                    }
                  />
                </div>
              ) : chat.view === "list" ? (
                <div className="assistant-body">
                  {actionEnabled && <button type="button" onClick={()=>void createActionConversation().then(c=>setActionConversation(c.id)).catch(()=>setProposalError('לא הצלחנו לפתוח שיחה'))}>פעולות בשיחה ואישור שינויים</button>}
                  {customerEnabled && <button type="button" disabled={customerCreating} onClick={()=>void startCustomer()}>{customerCreating?'פותח הצעת לקוח...':'הצעת לקוח מדומה'}</button>}
                  <button type="button" disabled={laneCreating} onClick={()=>void startLane('supplier')}>{laneCreating?'פותח הצעה...':'הצעת ספק בשיחה'}</button>
                  <button type="button" disabled={laneCreating} onClick={()=>void startLane('purchase')}>{laneCreating?'פותח הצעה...':'הצעת רכישה בשיחה'}</button>
                  {proposalEnabled && (
                    <button
                      type="button"
                      disabled={creatingProposal}
                      onClick={() => void startProposal()}
                    >
                      {creatingProposal
                        ? "פותח הצעת דמה..."
                        : "הצעת הזמנה מדומה"}
                    </button>
                  )}
                  {chat.listError && (
                    <p className="assistant-error">
                      {chat.listError}{" "}
                      <button
                        type="button"
                        className="assistant-link"
                        onClick={chat.reloadList}
                      >
                        נסה שוב
                      </button>
                    </p>
                  )}
                  {!chat.listError && chat.conversations === null && (
                    <p className="muted">טוען...</p>
                  )}
                  {chat.conversations?.length === 0 && (
                    <p className="muted">
                      עדיין אין שיחות. לחץ על "שיחה חדשה" כדי להתחיל.
                    </p>
                  )}
                  <ul className="assistant-list">
                    {chat.conversations?.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          className="assistant-conv"
                          onClick={() => {
                            if (c.kind === "order_proposal")
                              setProposalId(c.id);
                            else if (c.kind === 'customer_proposal') setCustomerId(c.id);
                            else if (c.kind === 'supplier_proposal') setSupplierId(c.id);
                            else if (c.kind === 'purchase_proposal') setPurchaseId(c.id);
                            else if (c.kind === 'assistant') {if(c.actionMode===true)setActionConversation(c.id);else void chat.openConversation(c.id);}
                            else setProposalError('סוג השיחה אינו נתמך. לא נפתח מסלול שליחה.');
                          }}
                        >
                          <span className="assistant-conv-title">
                            {c.title || "שיחה ללא שם"}
                          </span>
                          <span className="muted">
                            {new Date(c.updatedAt).toLocaleDateString("he-IL")}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="assistant-delete"
                          aria-label={`מחק את השיחה ${c.title}`}
                          onClick={() => {
                            if (
                              window.confirm(
                                "למחוק את השיחה? אי אפשר לשחזר אותה.",
                              )
                            )
                              void chat.remove(c.id);
                          }}
                        >
                          מחק
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <>
                  <div className="assistant-body" aria-live="polite">
                    {chat.loadingMessages && <p className="muted">טוען...</p>}
                    {chat.messages.map((m) => (
                      <div key={m.id} className={`assistant-msg ${m.role}`}>
                        {m.content}
                      </div>
                    ))}
                    {chat.pending && (
                      <div className="assistant-msg user pending">
                        {chat.pending.text}
                      </div>
                    )}
                    {chat.pending && <p className="muted">העוזר חושב...</p>}
                    <div ref={endRef} />
                  </div>
                  {chat.error && (
                    <p className="assistant-error" role="alert">
                      {chat.error}
                    </p>
                  )}
                  <form
                    className="assistant-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void chat.send();
                    }}
                  >
                    <textarea
                      ref={inputRef}
                      value={chat.draft}
                      rows={2}
                      maxLength={ASSISTANT_MAX_MESSAGE_LENGTH}
                      placeholder={
                        disabled ? "העוזר עדיין לא מחובר" : "כתוב הודעה..."
                      }
                      aria-label="הודעה לעוזר"
                      disabled={disabled || chat.status === null}
                      onChange={(e) => chat.setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          void chat.send();
                        }
                      }}
                    />
                    <button
                      type="submit"
                      disabled={
                        disabled ||
                        chat.status === null ||
                        !chat.draft.trim() ||
                        chat.pending !== null
                      }
                    >
                      שלח
                    </button>
                  </form>
                </>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
