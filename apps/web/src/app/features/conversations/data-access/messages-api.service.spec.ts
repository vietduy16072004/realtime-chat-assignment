import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { provideAppConfig } from '../../../core/config/app-config';
import { ApiError } from '../../../core/http/api-error';
import { apiErrorInterceptor } from '../../../core/http/api-error.interceptor';
import { ConversationMessage, MessagePage } from '../models/message.models';
import {
  maximumTextMessageLength,
  MessagesApi,
} from './messages-api.service';

const conversationId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
const messageId = '00000000-0000-0000-0000-000000000201';
const clientMessageId = '00000000-0000-0000-0000-000000000202';
const senderId = '00000000-0000-0000-0000-000000000203';

const messageFixture: ConversationMessage = {
  id: messageId,
  conversationId,
  clientMessageId,
  type: 'Text',
  sender: { userId: senderId, username: 'sender', email: 'sender@example.test' },
  text: 'Hello',
  replyTo: null,
  createdAt: '2026-07-18T10:00:00Z',
  editedAt: null,
  deletedAt: null,
  isDeleted: false,
  receiptSummary: { recipientCount: 1, deliveredCount: 0, readCount: 0 },
  media: null,
};

describe('MessagesApi', () => {
  let service: MessagesApi;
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
    service = TestBed.inject(MessagesApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('loads the initial chronological page from the exact cursor endpoint', () => {
    const page: MessagePage = { items: [messageFixture], nextCursor: 'opaque-cursor', hasMore: true };
    let response: MessagePage | undefined;

    service.loadMessages(` ${conversationId.toUpperCase()} `).subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      (candidate) =>
        candidate.url ===
          `http://localhost:5157/api/conversations/${conversationId}/messages` &&
        candidate.params.get('limit') === '50' &&
        !candidate.params.has('cursor'),
    );
    expect(request.request.method).toBe('GET');
    request.flush(page);

    expect(response).toEqual(page);
    expect(response?.items).toEqual([messageFixture]);
  });

  it('loads an older page with the opaque cursor and an allowed custom limit', () => {
    service.loadMessages(conversationId, '  opaque+/cursor==  ', 100).subscribe();

    const request = httpTesting.expectOne(
      (candidate) =>
        candidate.url ===
          `http://localhost:5157/api/conversations/${conversationId}/messages` &&
        candidate.params.get('limit') === '100' &&
        candidate.params.get('cursor') === 'opaque+/cursor==',
    );
    expect(request.request.method).toBe('GET');
    request.flush({ items: [], nextCursor: null, hasMore: false });
  });

  it.each(['', 'not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid conversation id %j before loading messages',
    (invalidId) => {
      let error: unknown;
      service.loadMessages(invalidId).subscribe({ error: (value) => (error = value) });
      expect(error).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/messages'));
    },
  );

  it.each([0, 101, 1.5])('rejects invalid page limit %s before HTTP', (limit) => {
    let error: unknown;
    service.loadMessages(conversationId, null, limit).subscribe({
      error: (value) => (error = value),
    });
    expect(error).toBeInstanceOf(RangeError);
    httpTesting.expectNone((request) => request.url.includes('/messages'));
  });

  it('sends trimmed text with one exact POST and the backend idempotency contract', () => {
    let response: ConversationMessage | undefined;
    service
      .sendTextMessage(
        conversationId.toUpperCase(),
        clientMessageId.toUpperCase(),
        '  Hello  ',
      )
      .subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${conversationId}/messages`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      clientMessageId,
      text: 'Hello',
      replyToMessageId: null,
    });
    request.flush(messageFixture, { status: 201, statusText: 'Created' });
    expect(response).toEqual(messageFixture);
  });

  it.each([' ', '\n\t', 'x'.repeat(maximumTextMessageLength + 1)])(
    'rejects invalid text before creating a POST',
    (text) => {
      let error: unknown;
      service.sendTextMessage(conversationId, clientMessageId, text).subscribe({
        error: (value) => (error = value),
      });
      expect(error).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/messages'));
    },
  );

  it('accepts the exact maximum text length without truncation', () => {
    const text = 'x'.repeat(maximumTextMessageLength);
    service.sendTextMessage(conversationId, clientMessageId, text).subscribe();
    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${conversationId}/messages`,
    );
    expect(request.request.body.text).toBe(text);
    request.flush({ ...messageFixture, text });
  });

  it.each(['delivered', 'read'] as const)(
    'posts the exact idempotent %s receipt endpoint with no request body',
    (receipt) => {
      const call = receipt === 'read'
        ? service.markMessageRead(conversationId.toUpperCase(), messageId.toUpperCase())
        : service.markMessageDelivered(conversationId.toUpperCase(), messageId.toUpperCase());
      call.subscribe();

      const request = httpTesting.expectOne(
        `http://localhost:5157/api/conversations/${conversationId}/messages/${messageId}/${receipt}`,
      );
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toBeNull();
      request.flush(null, { status: 204, statusText: 'No Content' });
    },
  );

  it.each(['not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid message id %s before creating a receipt request',
    (invalidMessageId) => {
      let error: unknown;
      service.markMessageRead(conversationId, invalidMessageId).subscribe({
        error: (value) => (error = value),
      });
      expect(error).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/read'));
    },
  );

  it.each([
    [400, 'validation'],
    [401, 'authentication'],
    [403, 'authorization'],
    [404, 'not-found'],
    [409, 'conflict'],
  ] as const)('propagates one send failure %i without retry', (status, category) => {
    let error: unknown;
    service.sendTextMessage(conversationId, clientMessageId, 'Hello').subscribe({
      error: (value) => (error = value),
    });
    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${conversationId}/messages`,
    );
    request.flush(
      { title: 'Send failed', status, detail: 'The message could not be sent.' },
      { status, statusText: 'Request failed' },
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, category });
    httpTesting.expectNone(request.request.url);
  });

  it.each([401, 403, 404])('propagates one load failure %i without retry', (status) => {
    let error: unknown;
    service.loadMessages(conversationId).subscribe({ error: (value) => (error = value) });
    const request = httpTesting.expectOne(
      (candidate) => candidate.url.endsWith(`/conversations/${conversationId}/messages`),
    );
    request.flush(
      { title: 'Load failed', status, detail: 'Messages are unavailable.' },
      { status, statusText: 'Request failed' },
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status });
    httpTesting.expectNone(request.request.url);
  });

  it('keeps message REST calls inside the configured normal API boundary', () => {
    service.loadMessages(conversationId).subscribe();
    service.sendTextMessage(conversationId, clientMessageId, 'Hello').subscribe();
    const requests = httpTesting.match(() => true);
    expect(requests).toHaveLength(2);
    for (const request of requests) {
      expect(request.request.url.startsWith('http://localhost:5157/api/conversations')).toBe(true);
      expect(request.request.url).not.toContain('/api/integration');
      expect(request.request.url).not.toContain('minio');
    }
    requests[0].flush({ items: [], nextCursor: null, hasMore: false });
    requests[1].flush(messageFixture, { status: 201, statusText: 'Created' });
  });
});
