/** Dates are stored as epoch milliseconds. Events keep their exact instant; calendar-picked days are UTC-midnight anchors. */
export const DAY_MS = 86_400_000;

/** Exact current instant in ms (Date.now()). */
export const nowMs = () => Date.now();

/** UTC-midnight anchor (ms) of the Asia/Jerusalem calendar day containing the instant. */
export const israelDayAnchor = (instant: number) => Date.parse(`${new Date(instant).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })}T00:00:00Z`);

/** Anchor of the current Israel business day; day comparisons match what users see. */
export const todayIsraelAnchor = () => israelDayAnchor(Date.now());
