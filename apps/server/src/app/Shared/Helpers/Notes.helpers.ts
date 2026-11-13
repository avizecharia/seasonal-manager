/** Notes are optional free text; an empty or whitespace-only note is stored as null. */
export const normalizeNotes = (notes: string | null): string | null => (notes && notes.trim() ? notes.trim() : null);
