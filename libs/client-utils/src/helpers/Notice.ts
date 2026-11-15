export type NoticeKind = 'success' | 'error';
export interface NoticeDetail { message: string; kind: NoticeKind }
export const NOTICE_EVENT = 'app-notice';

/** One place for "it worked" / "it failed" messages after any action. */
export const showNotice = (message: string, kind: NoticeKind = 'success') =>
  window.dispatchEvent(new CustomEvent<NoticeDetail>(NOTICE_EVENT, { detail: { message, kind } }));
