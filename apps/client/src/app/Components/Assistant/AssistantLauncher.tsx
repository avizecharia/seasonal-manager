import { useEffect, useRef, useState } from 'react';
import { ASSISTANT_MAX_MESSAGE_LENGTH } from '@seasonal-manager/shared-types';
import { useAssistant } from '../../Hooks/Assistant/Assistant.controll';
import { DISABLED_NOTICE } from '../../Helpers/Assistant/Assistant.helpers';
import './assistant.css';

const icon = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

/** Floating button that opens the assistant over whatever screen is showing; the page underneath stays mounted. */
export function AssistantLauncher({ currentSeasonId }: { currentSeasonId?: number }) {
  const [open, setOpen] = useState(false);
  const chat = useAssistant(open, currentSeasonId);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const disabled = chat.status !== null && !chat.status.enabled;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }); }, [chat.messages.length, chat.pending]);
  useEffect(() => { if (open && chat.view === 'chat') inputRef.current?.focus(); }, [open, chat.view]);

  const close = () => { setOpen(false); buttonRef.current?.focus(); };

  return (
    <>
      {!open && (
        <button ref={buttonRef} type="button" className="assistant-fab" aria-label="פתח את העוזר" onClick={() => setOpen(true)}>
          <svg {...icon}><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
        </button>
      )}
      {open && (
        <section className="assistant-panel" role="dialog" aria-label="העוזר" data-testid="assistant-panel">
          <header className="assistant-head">
            {chat.view === 'chat' ? (
              <button type="button" className="assistant-link" onClick={chat.backToList}>כל השיחות</button>
            ) : (
              <strong>העוזר</strong>
            )}
            <span className="assistant-head-actions">
              {chat.view === 'list' && <button type="button" className="assistant-link" onClick={chat.startNew}>שיחה חדשה</button>}
              <button type="button" className="assistant-close" aria-label="סגור את העוזר" onClick={close}>×</button>
            </span>
          </header>
          {disabled && <p className="assistant-banner" role="status">{DISABLED_NOTICE}</p>}

          {chat.view === 'list' ? (
            <div className="assistant-body">
              {chat.listError && <p className="assistant-error">{chat.listError} <button type="button" className="assistant-link" onClick={chat.reloadList}>נסה שוב</button></p>}
              {!chat.listError && chat.conversations === null && <p className="muted">טוען...</p>}
              {chat.conversations?.length === 0 && <p className="muted">עדיין אין שיחות. לחץ על "שיחה חדשה" כדי להתחיל.</p>}
              <ul className="assistant-list">
                {chat.conversations?.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="assistant-conv" onClick={() => void chat.openConversation(c.id)}>
                      <span className="assistant-conv-title">{c.title || 'שיחה ללא שם'}</span>
                      <span className="muted">{new Date(c.updatedAt).toLocaleDateString('he-IL')}</span>
                    </button>
                    <button type="button" className="assistant-delete" aria-label={`מחק את השיחה ${c.title}`} onClick={() => { if (window.confirm('למחוק את השיחה? אי אפשר לשחזר אותה.')) void chat.remove(c.id); }}>מחק</button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <div className="assistant-body" aria-live="polite">
                {chat.loadingMessages && <p className="muted">טוען...</p>}
                {chat.messages.map((m) => (
                  <div key={m.id} className={`assistant-msg ${m.role}`}>{m.content}</div>
                ))}
                {chat.pending && <div className="assistant-msg user pending">{chat.pending.text}</div>}
                {chat.pending && <p className="muted">העוזר חושב...</p>}
                <div ref={endRef} />
              </div>
              {chat.error && <p className="assistant-error" role="alert">{chat.error}</p>}
              <form className="assistant-form" onSubmit={(e) => { e.preventDefault(); void chat.send(); }}>
                <textarea
                  ref={inputRef}
                  value={chat.draft}
                  rows={2}
                  maxLength={ASSISTANT_MAX_MESSAGE_LENGTH}
                  placeholder={disabled ? 'העוזר עדיין לא מחובר' : 'כתוב הודעה...'}
                  aria-label="הודעה לעוזר"
                  disabled={disabled || chat.status === null}
                  onChange={(e) => chat.setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void chat.send(); } }}
                />
                <button type="submit" disabled={disabled || chat.status === null || !chat.draft.trim() || chat.pending !== null}>שלח</button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}
