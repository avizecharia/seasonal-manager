/** The shell is hidden unless the build turns it on (VITE_ASSISTANT_SHELL=1). */
export const assistantShellEnabled = (): boolean => import.meta.env['VITE_ASSISTANT_SHELL'] === '1';

export const newClientMessageId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

export const DISABLED_NOTICE = 'העוזר עדיין לא מחובר. אפשר לראות את השיחות, אבל עדיין אי אפשר לשלוח הודעות.';
