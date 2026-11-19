import { sendAssistantMessageSchema } from './assistant';
const input = { clientMessageId: 'b75f80ce-7b98-4da8-bad2-fc516533c83c', content: 'מה הרווח?' };
describe('assistant current-season hint schema', () => {
  it('is optional and accepts only a positive integer hint', () => {
    expect(sendAssistantMessageSchema.validate(input).error).toBeUndefined();
    expect(sendAssistantMessageSchema.validate({ ...input, currentSeasonId: 71 }).error).toBeUndefined();
    for (const currentSeasonId of [0, -1, 0.5, null, {}, []]) expect(sendAssistantMessageSchema.validate({ ...input, currentSeasonId }).error).toBeDefined();
  });
  it('does not accept user identity or server season context in a user body', () => {
    for (const extra of [{ userId: 2 }, { season: { id: 71 } }, { providerContent: '[season:71]' }]) expect(sendAssistantMessageSchema.validate({ ...input, ...extra }).error).toBeDefined();
  });
});
