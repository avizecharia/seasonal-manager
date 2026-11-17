/** Dates travel and are stored as epoch milliseconds. The UI shows the Israel calendar day only. */
export const formatDate = (epochMs: number) => new Date(epochMs).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' });

/** Converts a date-input 'YYYY-MM-DD' value to the UTC-midnight anchor of that day. */
export const dayInputToMs = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);

/** Converts a stored anchor back to a date-input 'YYYY-MM-DD' value (UTC day). */
export const msToDayInput = (epochMs: number) => new Date(epochMs).toISOString().slice(0, 10);
