import { Route, UrlSegment, UrlSegmentGroup } from '@angular/router';

import {
  conversationIdRouteParam,
  conversationRouteCommands,
  conversationWorkspaceMatcher,
} from './conversation-workspace-route';

describe('conversationWorkspaceMatcher', () => {
  it('matches the unselected workspace URL', () => {
    const segments = toSegments('app');

    expect(match(segments)).toEqual({ consumed: segments });
  });

  it('matches the canonical selected-conversation URL and exposes its id', () => {
    const canonicalId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    const segments = toSegments('app', 'conversations', canonicalId.toUpperCase());

    const result = match(segments);

    expect(result?.consumed).toEqual(segments);
    expect(result?.posParams?.[conversationIdRouteParam].path).toBe(canonicalId);
  });

  it.each([
    ['app', 'conversations'],
    ['app', 'conversations', 'abcdefab-cdef-abcd-efab-cdefabcdefab', 'messages'],
    ['app', 'conversations', 'conversation-123'],
    ['app', 'conversations', 'not-a-guid'],
    ['app', 'conversations', '00000000-0000-0000-0000-000000000000'],
    ['other'],
  ])('rejects a non-canonical URL shape', (...paths) => {
    expect(match(toSegments(...paths))).toBeNull();
  });

  it('builds router commands with a normalized canonical conversation id', () => {
    expect(conversationRouteCommands(' ABCDEFAB-CDEF-ABCD-EFAB-CDEFABCDEFAB ')).toEqual([
      '/app',
      'conversations',
      'abcdefab-cdef-abcd-efab-cdefabcdefab',
    ]);
  });

  it.each(['conversation-123', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid route commands: %s',
    (conversationId) => {
      expect(() => conversationRouteCommands(conversationId)).toThrow(RangeError);
    },
  );

  it('rejects matrix parameters from otherwise canonical route shapes', () => {
    const canonicalId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';

    expect(match([new UrlSegment('app', { view: 'recent' })])).toBeNull();
    expect(
      match([
        new UrlSegment('app', {}),
        new UrlSegment('conversations', {}),
        new UrlSegment(canonicalId, { source: 'sidebar' }),
      ]),
    ).toBeNull();
  });
});

function toSegments(...paths: string[]): UrlSegment[] {
  return paths.map((path) => new UrlSegment(path, {}));
}

function match(segments: UrlSegment[]) {
  return conversationWorkspaceMatcher(
    segments,
    new UrlSegmentGroup(segments, {}),
    {} as Route,
  );
}
