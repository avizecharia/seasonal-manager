import { ApproveClosingInput, ClosingProposal, ClosingResult } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '../../Shared/Dal/Http';

export const getClosingProposal = (seasonId: number) => getJson<ClosingProposal>(`/api/closing?seasonId=${seasonId}`);

export const postClosing = (input: ApproveClosingInput) => postJson<ClosingResult>('/api/closing', input);
