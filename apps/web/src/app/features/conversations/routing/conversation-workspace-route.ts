import { UrlMatcher, UrlSegment } from '@angular/router';

import { normalizeConversationId } from '../models/conversation-id';

export const conversationIdRouteParam = 'conversationId';

export const conversationWorkspaceMatcher: UrlMatcher = (segments) => {
  if (
    segments.length === 1 &&
    segments[0].path === 'app' &&
    hasNoMatrixParameters(segments)
  ) {
    return { consumed: segments };
  }

  const conversationId =
    segments.length === 3 ? normalizeConversationId(segments[2].path) : null;
  if (
    segments.length === 3 &&
    segments[0].path === 'app' &&
    segments[1].path === 'conversations' &&
    conversationId !== null &&
    hasNoMatrixParameters(segments)
  ) {
    return {
      consumed: segments,
      posParams: {
        [conversationIdRouteParam]: new UrlSegment(conversationId, {}),
      },
    };
  }

  return null;
};

export function conversationRouteCommands(conversationId: string): [string, string, string] {
  const normalizedId = normalizeConversationId(conversationId);
  if (normalizedId === null) {
    throw new RangeError('A valid conversation id is required.');
  }

  return ['/app', 'conversations', normalizedId];
}

function hasNoMatrixParameters(segments: readonly UrlSegment[]): boolean {
  return segments.every((segment) => Object.keys(segment.parameters).length === 0);
}
