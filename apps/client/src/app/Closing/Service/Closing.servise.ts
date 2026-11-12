import { ApproveClosingInput } from '@seasonal-manager/shared-types';
import { getClosingProposal, postClosing } from '../Dal/Closing.dal';

export const fetchClosingProposal = (seasonId: number) => getClosingProposal(seasonId);

export const approveClosing = (input: ApproveClosingInput) => postClosing(input);
