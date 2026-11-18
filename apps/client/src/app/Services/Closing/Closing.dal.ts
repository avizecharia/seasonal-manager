import { ApproveClosingInput, ClosingProposal, ClosingResult } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '@seasonal-manager/client-utils';

export const getClosingProposal = (seasonId: number) => getJson<ClosingProposal>(`/api/closing?seasonId=${seasonId}`);

export const postClosing = (input: ApproveClosingInput) => postJson<ClosingResult>('/api/closing', input);

