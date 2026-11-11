/** Route (צד לקוח): כל הכתובות של האפליקציה במקום אחד. */
export const PATHS = {
  seasons: '/',
  inventory: (id: number | string = ':id') => `/season/${id}/inventory`,
  receipt: (id: number | string = ':id') => `/season/${id}/receipt`,
};
