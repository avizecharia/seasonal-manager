export const SALE_PATH = (id: number | string = ':id') => `/season/${id}/sale`;
export const SALES_PATH = (id: number | string = ':id') => `/season/${id}/sales`;
export const ORDERS_PATH = (id: number | string = ':id') => `/season/${id}/orders`;


export const ORDER_DOC_PATH = (seasonId: number | string = ':id', groupId: number | string = ':groupId') => `/season/${seasonId}/orders/${groupId}/doc`;
