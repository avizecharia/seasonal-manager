import { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantConversation, AssistantMessage, AssistantStatus } from '@seasonal-manager/shared-types';
import { AssistantApiError, createConversation, deleteConversation, fetchConversations, fetchMessages, fetchStatus, renameConversation, sendMessage } from '../../Services/Assistant/Assistant.dal';
import { newClientMessageId } from '../../Helpers/Assistant/Assistant.helpers';

type View = 'list' | 'chat';
interface Pending { clientMessageId: string; text: string; currentSeasonId?: number }

const messageOf = (e: unknown, fallback: string) => (e instanceof AssistantApiError ? e.message : fallback);

/** State for the assistant panel. Reads happen only while the panel is open. */
export function useAssistant(open: boolean, currentSeasonId?: number) {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [view, setView] = useState<View>('list');
  const [conversations, setConversations] = useState<AssistantConversation[] | null>(null);
  const [listError, setListError] = useState('');
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraftState] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const activeRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  // One draft per conversation (or per unsent new chat), so switching never loses typed text.
  const draftsRef = useRef<Record<string, string>>({});
  const keyRef = useRef('new');
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const setDraft = useCallback((value: string) => { setDraftState(value); draftsRef.current[keyRef.current] = value; }, []);
  const switchDraft = useCallback((key: string) => { keyRef.current = key; setDraftState(draftsRef.current[key] ?? ''); }, []);
  const sendingRef = useRef(false);
  // Same id for retries of the same text, so a retry can never duplicate a turn.
  const attemptRef = useRef<Pending | null>(null);

  const loadList = useCallback(async () => {
    setListError('');
    try {
      const rows = await fetchConversations();
      if (mountedRef.current) setConversations(rows);
    } catch (e) {
      if (mountedRef.current) setListError(messageOf(e, 'לא הצלחנו לטעון את השיחות'));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    fetchStatus().then((v) => mountedRef.current && setStatus(v)).catch(() => mountedRef.current && setStatus({ enabled: false }));
    void loadList();
  }, [open, loadList]);

  const openConversation = useCallback(async (id: number) => {
    activeRef.current = id;
    switchDraft(String(id));
    setConversationId(id);
    setMessages([]);
    setError('');
    setPending(null);
    attemptRef.current = null;
    setView('chat');
    setLoadingMessages(true);
    try {
      const rows = await fetchMessages(id);
      if (mountedRef.current && activeRef.current === id) setMessages(rows);
    } catch (e) {
      if (mountedRef.current && activeRef.current === id) setError(messageOf(e, 'לא הצלחנו לטעון את ההודעות'));
    } finally {
      if (mountedRef.current && activeRef.current === id) setLoadingMessages(false);
    }
  }, [switchDraft]);

  /** A new chat is only local until the first message is sent, so no empty rows are created. */
  const startNew = useCallback(() => {
    activeRef.current = null;
    setConversationId(null);
    setMessages([]);
    setError('');
    setPending(null);
    switchDraft('new');
    attemptRef.current = null;
    setView('chat');
  }, [switchDraft]);

  const backToList = useCallback(() => {
    activeRef.current = null;
    setView('list');
    setConversationId(null);
    setMessages([]);
    setPending(null);
    setError('');
    void loadList();
  }, [loadList]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sendingRef.current || !status?.enabled) return;
    sendingRef.current = true;
    const attempt = attemptRef.current?.text === text ? attemptRef.current : { clientMessageId: newClientMessageId(), text, currentSeasonId };
    attemptRef.current = attempt;
    setPending(attempt);
    setError('');
    try {
      const origin = keyRef.current;
      let id = activeRef.current;
      if (id === null) {
        id = (await createConversation()).id;
        if (!mountedRef.current) return;
        // Keep the typed text under the new conversation so a failed first send can be retried.
        draftsRef.current[String(id)] = draftsRef.current[origin] ?? text;
        delete draftsRef.current[origin];
        // Only adopt it as the open conversation if the user is still on this new chat.
        if (keyRef.current === origin) {
          activeRef.current = id;
          keyRef.current = String(id);
          setConversationId(id);
        }
      }
      const turn = await sendMessage(id, attempt.clientMessageId, text, attempt.currentSeasonId);
      if (mountedRef.current && activeRef.current === id) {
        setMessages((m) => (m.some((x) => x.id === turn.user.id) ? m : [...m, turn.user, turn.assistant]));
        delete draftsRef.current[String(id)];
        setDraftState('');
        attemptRef.current = null;
      }
    } catch (e) {
      if (!mountedRef.current) return;
      setError(messageOf(e, 'לא הצלחנו לשלוח. ההודעה לא נשמרה, אפשר לנסות שוב'));
      if (e instanceof AssistantApiError && e.code === 'assistant_disabled') setStatus({ enabled: false });
    } finally {
      if (mountedRef.current) setPending(null);
      sendingRef.current = false;
    }
  }, [draft, status, currentSeasonId]);


  const rename = useCallback(async (id: number, title: string) => {
    await renameConversation(id, title);
    await loadList();
  }, [loadList]);

  const remove = useCallback(async (id: number) => {
    try {
      await deleteConversation(id);
    } catch (e) {
      if (mountedRef.current) setListError(messageOf(e, 'מחיקת השיחה נכשלה'));
      return;
    }
    await loadList();
  }, [loadList]);

  return { status, view, conversations, listError, conversationId, messages, loadingMessages, draft, setDraft, pending, error, openConversation, startNew, backToList, send, rename, remove, reloadList: loadList };
}
