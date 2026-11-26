// The inline delivery window is a production behavior; unit/integration specs drive the drain explicitly.
process.env.RESET_INLINE_WINDOW_MS = process.env.RESET_INLINE_WINDOW_MS || '0';
