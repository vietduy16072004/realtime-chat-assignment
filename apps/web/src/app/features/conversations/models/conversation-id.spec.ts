import { normalizeConversationId } from './conversation-id';

describe('normalizeConversationId', () => {
  const canonicalId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';

  it.each([
    canonicalId,
    canonicalId.toUpperCase(),
    `  ${canonicalId.toUpperCase()}  `,
  ])('normalizes a canonical GUID to lowercase: %s', (value) => {
    expect(normalizeConversationId(value)).toBe(canonicalId);
  });

  it.each([
    '',
    '   ',
    'conversation-123',
    'not-a-guid',
    '00000000-0000-0000-0000-000000000000',
    '{abcdefab-cdef-abcd-efab-cdefabcdefab}',
    'abcdefabcdefabcdefabcdefabcdefab',
  ])('rejects a non-canonical or empty GUID: %j', (value) => {
    expect(normalizeConversationId(value)).toBeNull();
  });
});
