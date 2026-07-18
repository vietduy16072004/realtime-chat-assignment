import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { provideAppConfig } from '../../../core/config/app-config';
import { ApiError } from '../../../core/http/api-error';
import { apiErrorInterceptor } from '../../../core/http/api-error.interceptor';
import {
  ConversationDetail,
  ConversationSummary,
} from '../models/conversation.models';
import { ConversationsApi } from './conversations-api.service';

const conversationId = '00000000-0000-0000-0000-000000000101';
const currentUserId = '00000000-0000-0000-0000-000000000102';
const otherUserId = '00000000-0000-0000-0000-000000000103';
const lowercaseConversationId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
const uppercaseConversationId = 'ABCDEFAB-CDEF-ABCD-EFAB-CDEFABCDEFAB';

const detailFixture: ConversationDetail = {
  id: conversationId,
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T01:00:00Z',
  lastMessageAt: '2026-07-18T02:00:00Z',
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: currentUserId,
      username: 'current-user',
      email: 'current@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T01:00:00Z',
    },
    {
      userId: otherUserId,
      username: 'other-user',
      email: 'other@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T01:00:00Z',
    },
  ],
};

const summaryFixture: ConversationSummary = {
  ...detailFixture,
  lastMessage: {
    id: '00000000-0000-0000-0000-000000000104',
    senderId: otherUserId,
    senderUsername: 'other-user',
    type: 'Text',
    text: 'Hello',
    createdAt: '2026-07-18T02:00:00Z',
    isDeleted: false,
  },
  unreadCount: 1,
};

describe('ConversationsApi', () => {
  let service: ConversationsApi;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api',
          signalRHubUrl: 'http://localhost:5157/hubs/chat',
        }),
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(ConversationsApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('lists conversations with an exact GET request and no query parameters', () => {
    let response: readonly ConversationSummary[] | undefined;
    service.listConversations().subscribe((value) => (response = value));

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys()).toEqual([]);
    request.flush([summaryFixture]);

    expect(response).toEqual([summaryFixture]);
  });

  it('gets a conversation from the exact encoded route', () => {
    let response: ConversationDetail | undefined;
    service.getConversation(` ${conversationId} `).subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${encodeURIComponent(conversationId)}`,
    );
    expect(request.request.method).toBe('GET');
    request.flush(detailFixture);

    expect(response).toEqual(detailFixture);
  });

  it.each([lowercaseConversationId, uppercaseConversationId])(
    'accepts canonical GUID casing and encodes the trimmed id exactly once: %s',
    (casedConversationId) => {
      service.getConversation(`  ${casedConversationId}  `).subscribe();

      const request = httpTesting.expectOne(
        `http://localhost:5157/api/conversations/${casedConversationId}`,
      );
      expect(request.request.url).not.toContain('%25');
      request.flush({ ...detailFixture, id: casedConversationId });
    },
  );

  it.each(['', '   ', 'not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid conversation id %j without creating an HTTP request',
    (invalidId) => {
      let receivedError: unknown;
      service.getConversation(invalidId).subscribe({ error: (error) => (receivedError = error) });

      expect(receivedError).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/conversations'));
    },
  );

  it.each([
    { status: 201, statusText: 'Created' },
    { status: 200, statusText: 'OK' },
  ])('treats a $status direct-conversation response as the same typed success', (httpStatus) => {
    let response: ConversationDetail | undefined;
    service.createDirectConversation(otherUserId).subscribe((value) => (response = value));

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations/direct');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ otherUserId });
    request.flush(detailFixture, httpStatus);

    expect(response).toEqual(detailFixture);
    expect(Object.keys(response ?? {})).not.toContain('wasCreated');
  });

  it('propagates one create-direct 409 without retrying the POST', () => {
    let receivedError: unknown;
    service.createDirectConversation(otherUserId).subscribe({
      error: (error) => (receivedError = error),
    });

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations/direct');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ otherUserId });
    request.flush(
      { title: 'Conflict', status: 409, detail: 'Direct conversation creation conflicted.' },
      { status: 409, statusText: 'Conflict' },
    );

    expect(receivedError).toBeInstanceOf(ApiError);
    expect(receivedError).toMatchObject({ status: 409, category: 'conflict' });
    httpTesting.expectNone('http://localhost:5157/api/conversations/direct');
  });

  it('preserves a summary with no last message or last-message timestamp', () => {
    const emptySummary: ConversationSummary = {
      ...summaryFixture,
      lastMessageAt: null,
      lastMessage: null,
      unreadCount: 0,
    };
    let response: readonly ConversationSummary[] | undefined;
    service.listConversations().subscribe((value) => (response = value));

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations');
    request.flush([emptySummary]);

    expect(response).toEqual([emptySummary]);
  });

  it('preserves a deleted last-message fixture with nullable text', () => {
    const deletedSummary: ConversationSummary = {
      ...summaryFixture,
      lastMessage: {
        ...summaryFixture.lastMessage!,
        text: null,
        isDeleted: true,
      },
    };
    let response: readonly ConversationSummary[] | undefined;
    service.listConversations().subscribe((value) => (response = value));

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations');
    request.flush([deletedSummary]);

    expect(response).toEqual([deletedSummary]);
  });

  it('rejects an invalid direct target without retrying or creating an HTTP request', () => {
    let receivedError: unknown;
    service.createDirectConversation('invalid').subscribe({
      error: (error) => (receivedError = error),
    });

    expect(receivedError).toBeInstanceOf(RangeError);
    httpTesting.expectNone((request) => request.url.includes('/conversations/direct'));
  });

  it.each([
    [400, 'validation'],
    [403, 'authorization'],
    [404, 'not-found'],
    [409, 'conflict'],
  ] as const)('propagates status %i through the shared API error infrastructure', (status, category) => {
    let receivedError: unknown;
    service.getConversation(conversationId).subscribe({
      error: (error) => (receivedError = error),
    });

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${conversationId}`,
    );
    request.flush(
      { title: 'Request failed', status, detail: 'The conversation request failed.' },
      { status, statusText: 'Request failed' },
    );

    expect(receivedError).toBeInstanceOf(ApiError);
    expect(receivedError).toMatchObject({ status, category });
  });

  it('keeps every conversation request inside the configured normal API boundary', () => {
    service.listConversations().subscribe();
    service.getConversation(conversationId).subscribe();
    service.createDirectConversation(otherUserId).subscribe();

    const requests = httpTesting.match(() => true);
    expect(requests).toHaveLength(3);
    for (const request of requests) {
      expect(request.request.url.startsWith('http://localhost:5157/api/conversations')).toBe(true);
      expect(request.request.url).not.toContain('/api/integration');
      expect(request.request.url).not.toContain('minio');
    }

    requests[0].flush([]);
    requests[1].flush(detailFixture);
    requests[2].flush(detailFixture);
  });
});
