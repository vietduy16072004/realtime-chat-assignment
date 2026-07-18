const canonicalGuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emptyGuid = '00000000-0000-0000-0000-000000000000';

export function normalizeConversationId(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return canonicalGuidPattern.test(normalized) && normalized !== emptyGuid ? normalized : null;
}
