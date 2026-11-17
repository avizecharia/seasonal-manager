/** Date-only business fields use the Israel calendar; timestamps remain UTC instants. */
export const todayInIsrael = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
