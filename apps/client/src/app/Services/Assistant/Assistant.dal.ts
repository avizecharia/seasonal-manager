import { UNAUTHORIZED_EVENT } from '@seasonal-manager/client-utils';
import { AssistantConversation, AssistantMessage, AssistantStatus, AssistantTurn } from '@seasonal-manager/shared-types';

export class AssistantApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/assistant${path}`, init);
  if (res.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new AssistantApiError(typeof data.message === 'string' ? data.message : 'שגיאה', res.status, typeof data.code === 'string' ? data.code : undefined);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const fetchStatus = () => request<AssistantStatus>('/status');
export const fetchConversations = () => request<AssistantConversation[]>('/conversations');
export const createConversation = () => request<AssistantConversation>('/conversations', json('POST', {}));
export const fetchMessages = (id: number) => request<AssistantMessage[]>(`/conversations/${id}/messages`);
export const sendMessage = (id: number, clientMessageId: string, content: string, currentSeasonId?: number) => request<AssistantTurn>(`/conversations/${id}/messages`, json('POST', { clientMessageId, content, ...(currentSeasonId === undefined ? {} : { currentSeasonId }) }));
export const renameConversation = (id: number, title: string) => request<void>(`/conversations/${id}`, json('PATCH', { title }));
export const deleteConversation = (id: number) => request<void>(`/conversations/${id}`, { method: 'DELETE' });

export const fetchProposalStatus = () => request<{enabled:boolean}>('/proposals/status');
export const createProposal = () => request<AssistantConversation>('/proposals',json('POST',{}));
export const fetchProposal = (id:number) => request<import('@seasonal-manager/shared-types').ProposalSnapshot>(`/proposals/${id}`);
export const sendProposal = (id:number,content:string,clientMessageId:string,expectedRevision:number) => request<import('@seasonal-manager/shared-types').ProposalSnapshot>(`/proposals/${id}/messages`,json('POST',{content,clientMessageId,expectedRevision}));

export const customerProposalStatus = () => request<import('@seasonal-manager/shared-types').CustomerProposalStatus>('/customer-proposals/status');
export const createCustomerProposal = () => request<AssistantConversation>('/customer-proposals',json('POST',{}));
export const fetchCustomerProposal = (id:number) => request<import('@seasonal-manager/shared-types').CustomerProposalSnapshot>(`/customer-proposals/${id}`);
export const sendCustomerProposal = (id:number,content:string,clientMessageId:string,expectedRevision:number) => request<import('@seasonal-manager/shared-types').CustomerProposalSnapshot>(`/customer-proposals/${id}/messages`,json('POST',{content,clientMessageId,expectedRevision}));

const customerSaveJson = (body: unknown): RequestInit => ({ ...json('POST', body), headers: { 'content-type': 'application/json', 'x-proposal-request': '1' } });
export const recoverCustomerSave = (id:number) => request<import('@seasonal-manager/shared-types').CustomerSaveRecovery>(`/customer-save/${id}`);
export const reviewCustomerSave = (id:number, revision:number) => request<import('@seasonal-manager/shared-types').CustomerSaveReview>(`/customer-save/${id}/review`, customerSaveJson({revision}));
export const commitCustomerSave = (id:number, confirmationId:string, fingerprint:string) => request<import('@seasonal-manager/shared-types').CustomerSaveReceipt>(`/customer-save/${id}/commit`, customerSaveJson({confirmationId,fingerprint}));

export const createSupplierProposal = () => request<AssistantConversation>('/supplier-proposals', json('POST', {}));
export const fetchSupplierProposal = (id: number) => request<import('@seasonal-manager/shared-types').SupplierProposalSnapshot>(`/supplier-proposals/${id}`);
export const sendSupplierProposal = (id: number, content: string, clientMessageId: string, expectedRevision: number) => request<import('@seasonal-manager/shared-types').SupplierProposalSnapshot>(`/supplier-proposals/${id}/messages`, json('POST', { content, clientMessageId, expectedRevision }));

export const createPurchaseProposal = () => request<AssistantConversation>('/purchase-proposals', json('POST', {}));
export const fetchPurchaseProposal = (id: number) => request<import('@seasonal-manager/shared-types').PurchaseProposalSnapshot>(`/purchase-proposals/${id}`);
export const sendPurchaseProposal = (id: number, content: string, clientMessageId: string, expectedRevision: number) => request<import('@seasonal-manager/shared-types').PurchaseProposalSnapshot>(`/purchase-proposals/${id}/messages`, json('POST', { content, clientMessageId, expectedRevision }));
/** Explicit final confirmation - the purchase lane's only save path. Sends the same CSRF header as the other proposal-save calls. */
export const confirmPurchaseProposal = (id: number, status: 'draft' | 'active') => request<{ receipt: import('@seasonal-manager/shared-types').PurchaseLaneReceipt }>(`/purchase-proposals/${id}/confirm`, customerSaveJson({ status }));
export const recoverPurchaseProposal = (id: number) => request<{ receipt: import('@seasonal-manager/shared-types').PurchaseLaneReceipt } | { pending: unknown }>(`/purchase-proposals/${id}/recovery`);
