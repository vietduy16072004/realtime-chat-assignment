import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { provideAppConfig } from '../../../core/config/app-config';
import { ApiError } from '../../../core/http/api-error';
import { apiErrorInterceptor } from '../../../core/http/api-error.interceptor';
import { maximumImageUploadBytes } from '../models/image-file-validation';
import {
  ConversationMessage,
  MediaAssetResponse,
  MessagePage,
} from '../models/message.models';
import {
  maximumTextMessageLength,
  MessagesApi,
} from './messages-api.service';

const conversationId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
const messageId = '00000000-0000-0000-0000-000000000201';
const clientMessageId = '00000000-0000-0000-0000-000000000202';
const senderId = '00000000-0000-0000-0000-000000000203';
const mediaAssetId = '00000000-0000-0000-0000-000000000204';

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

const mediaAssetFixture: MediaAssetResponse = {
  id: mediaAssetId,
  originalFileName: 'photo.png',
  contentType: 'image/png',
  sizeBytes: 9,
  width: 1,
  height: 1,
  createdAt: '2026-07-18T10:00:00Z',
  contentUrl: `/api/media/images/${mediaAssetId}/content`,
  isAttached: false,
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

  it('sends a canonical reply target for text messages', () => {
    service.sendTextMessage(conversationId, clientMessageId, 'Reply', messageId.toUpperCase()).subscribe();
    const request = httpTesting.expectOne(`http://localhost:5157/api/conversations/${conversationId}/messages`);
    expect(request.request.body.replyToMessageId).toBe(messageId);
    request.flush({ ...messageFixture, replyTo: { id: messageId, senderId, senderUsername: 'sender', text: 'Hello', isDeleted: false, type: 'Text' } });
  });

  it('uploads one image with the exact multipart field and no manual content type', () => {
    const file = pngFile();
    let response: MediaAssetResponse | undefined;
    service.uploadImage(file).subscribe((value) => (response = value));

    const request = httpTesting.expectOne('http://localhost:5157/api/media/images');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeInstanceOf(FormData);
    expect((request.request.body as FormData).get('file')).toBeInstanceOf(File);
    expect(request.request.headers.has('Content-Type')).toBe(false);
    request.flush(mediaAssetFixture, { status: 201, statusText: 'Created' });

    expect(response).toEqual(mediaAssetFixture);
    httpTesting.expectNone(request.request.url);
  });

  it.each([
    new File([], 'empty.png', { type: 'image/png' }),
    new File([new Uint8Array(maximumImageUploadBytes + 1)], 'large.png', { type: 'image/png' }),
    new File(['GIF89a'], 'image.gif', { type: 'image/gif' }),
  ])('rejects an invalid image before upload HTTP', (file) => {
    let error: unknown;
    service.uploadImage(file).subscribe({ error: (value) => (error = value) });
    expect(error).toBeInstanceOf(RangeError);
    httpTesting.expectNone('http://localhost:5157/api/media/images');
  });

  it('sends one image message with canonical IDs and a trimmed optional caption', () => {
    const imageMessage = {
      ...messageFixture,
      type: 'Image',
      text: 'A caption',
      media: {
        id: mediaAssetId,
        originalFileName: 'photo.png',
        contentType: 'image/png',
        sizeBytes: 9,
        width: 1,
        height: 1,
        contentUrl: `/api/media/images/${mediaAssetId}/content`,
      },
    } satisfies ConversationMessage;
    let response: ConversationMessage | undefined;
    service
      .sendImageMessage(
        conversationId.toUpperCase(),
        clientMessageId.toUpperCase(),
        mediaAssetId.toUpperCase(),
        '  A caption  ',
      )
      .subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${conversationId}/messages/image`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      clientMessageId,
      mediaAssetId,
      caption: 'A caption',
      replyToMessageId: null,
    });
    request.flush(imageMessage, { status: 201, statusText: 'Created' });
    expect(response).toEqual(imageMessage);
    httpTesting.expectNone(request.request.url);
  });

  it('sends a canonical reply target for image messages', () => {
    service.sendImageMessage(conversationId, clientMessageId, mediaAssetId, '', messageId).subscribe();
    const request = httpTesting.expectOne(`http://localhost:5157/api/conversations/${conversationId}/messages/image`);
    expect(request.request.body.replyToMessageId).toBe(messageId);
    request.flush({ ...messageFixture, type: 'Image' });
  });

  it('edits text through the exact PATCH route and trimmed body', () => {
    service.editTextMessage(conversationId.toUpperCase(), messageId.toUpperCase(), '  Updated  ').subscribe();
    const request = httpTesting.expectOne(`http://localhost:5157/api/conversations/${conversationId}/messages/${messageId}`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ text: 'Updated' });
    request.flush({ ...messageFixture, text: 'Updated', editedAt: '2026-07-18T10:01:00Z' });
  });

  it('deletes a message through the exact DELETE route with no body', () => {
    service.deleteMessage(conversationId, messageId).subscribe();
    const request = httpTesting.expectOne(`http://localhost:5157/api/conversations/${conversationId}/messages/${messageId}`);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('deletes only an unattached image through the authenticated API boundary', () => {
    service.deleteUnattachedImage(mediaAssetId.toUpperCase()).subscribe();
    const request = httpTesting.expectOne(`http://localhost:5157/api/media/images/${mediaAssetId}`);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.url).not.toContain('minio');
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it.each(['not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid reply identity %s before HTTP',
    (replyId) => {
      let error: unknown;
      service.sendTextMessage(conversationId, clientMessageId, 'Reply', replyId).subscribe({ error: (value) => error = value });
      expect(error).toBeInstanceOf(RangeError);
      httpTesting.expectNone((request) => request.url.includes('/messages'));
    },
  );

  it.each([
    ['not-a-guid', clientMessageId, mediaAssetId, 'conversation'],
    [conversationId, 'not-a-guid', mediaAssetId, 'client message'],
    [conversationId, clientMessageId, 'not-a-guid', 'media asset'],
  ])('rejects invalid %s image-send identity before HTTP', (conversation, client, media) => {
    let error: unknown;
    service.sendImageMessage(conversation, client, media, '').subscribe({
      error: (value) => (error = value),
    });
    expect(error).toBeInstanceOf(RangeError);
    httpTesting.expectNone((request) => request.url.includes('/messages/image'));
  });

  it('loads image bytes only from the authenticated backend media endpoint', () => {
    const bytes = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    let response: Blob | undefined;
    service.loadImageContent(mediaAssetId.toUpperCase()).subscribe((value) => (response = value));
    const request = httpTesting.expectOne(
      `http://localhost:5157/api/media/images/${mediaAssetId}/content`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.url).not.toContain('minio');
    request.flush(bytes);
    expect(response).toBe(bytes);
  });

  it.each([400, 401, 403, 404, 409] as const)(
    'propagates one image-send failure %i without retry',
    (status) => {
      let error: unknown;
      service.sendImageMessage(conversationId, clientMessageId, mediaAssetId, '').subscribe({
        error: (value) => (error = value),
      });
      const request = httpTesting.expectOne(
        `http://localhost:5157/api/conversations/${conversationId}/messages/image`,
      );
      request.flush(
        { title: 'Image send failed', status, detail: 'The image could not be sent.' },
        { status, statusText: 'Request failed' },
      );
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status });
      httpTesting.expectNone(request.request.url);
    },
  );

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

function pngFile(): File {
  return new File(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])],
    'photo.png',
    { type: 'image/png' },
  );
}
