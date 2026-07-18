import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';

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
const firstGroupMemberId = 'abcdefab-cdef-abcd-efab-cdefabcdef01';
const secondGroupMemberId = 'abcdefab-cdef-abcd-efab-cdefabcdef02';
const newOwnerUserId = 'abcdefab-cdef-abcd-efab-cdefabcdef03';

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

const groupDetailFixture: ConversationDetail = {
  ...detailFixture,
  type: 'Group',
  title: 'Project team',
  currentUserRole: 'Owner',
};

interface ManagementErrorCase {
  readonly name: string;
  readonly method: string;
  readonly url: string;
  readonly status: number;
  readonly category: string;
  readonly execute: (api: ConversationsApi) => Observable<unknown>;
}

const managementErrorCases: readonly ManagementErrorCase[] = [
  {
    name: 'rename',
    method: 'PATCH',
    url: `http://localhost:5157/api/conversations/${lowercaseConversationId}/title`,
    status: 400,
    category: 'validation',
    execute: (api) => api.updateGroupTitle(lowercaseConversationId, 'New title'),
  },
  {
    name: 'add member',
    method: 'POST',
    url: `http://localhost:5157/api/conversations/${lowercaseConversationId}/members`,
    status: 404,
    category: 'not-found',
    execute: (api) => api.addGroupMember(lowercaseConversationId, firstGroupMemberId),
  },
  {
    name: 'remove member',
    method: 'DELETE',
    url: `http://localhost:5157/api/conversations/${lowercaseConversationId}/members/${firstGroupMemberId}`,
    status: 403,
    category: 'authorization',
    execute: (api) => api.removeGroupMember(lowercaseConversationId, firstGroupMemberId),
  },
  {
    name: 'transfer ownership',
    method: 'POST',
    url: `http://localhost:5157/api/conversations/${lowercaseConversationId}/transfer-ownership`,
    status: 409,
    category: 'conflict',
    execute: (api) => api.transferGroupOwnership(lowercaseConversationId, newOwnerUserId),
  },
  {
    name: 'leave',
    method: 'POST',
    url: `http://localhost:5157/api/conversations/${lowercaseConversationId}/leave`,
    status: 401,
    category: 'authentication',
    execute: (api) => api.leaveGroup(lowercaseConversationId),
  },
];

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
    'accepts canonical GUID casing and normalizes the route identity: %s',
    (casedConversationId) => {
      service.getConversation(`  ${casedConversationId}  `).subscribe();

      const request = httpTesting.expectOne(
        `http://localhost:5157/api/conversations/${lowercaseConversationId}`,
      );
      expect(request.request.url).not.toContain('%25');
      request.flush({ ...detailFixture, id: lowercaseConversationId });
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

  it('creates a group with one exact POST, a normalized body, and a typed 201 response', () => {
    const memberUserIds = [
      `  ${firstGroupMemberId.toUpperCase()}  `,
      secondGroupMemberId,
      firstGroupMemberId,
    ] as const;
    let response: ConversationDetail | undefined;

    service
      .createGroupConversation('  Project team  ', memberUserIds)
      .subscribe((value) => (response = value));

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations/groups');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      title: 'Project team',
      memberUserIds: [firstGroupMemberId, secondGroupMemberId],
    });
    expect(memberUserIds).toEqual([
      `  ${firstGroupMemberId.toUpperCase()}  `,
      secondGroupMemberId,
      firstGroupMemberId,
    ]);
    request.flush(groupDetailFixture, { status: 201, statusText: 'Created' });

    expect(response).toEqual(groupDetailFixture);
  });

  it.each(['', '   ', new Array(202).join('x')])(
    'rejects invalid group title %j without creating an HTTP request',
    (title) => {
      let receivedError: unknown;
      service.createGroupConversation(title, [firstGroupMemberId]).subscribe({
        error: (error) => (receivedError = error),
      });

      expect(receivedError).toBeInstanceOf(RangeError);
      httpTesting.expectNone('http://localhost:5157/api/conversations/groups');
    },
  );

  it('rejects an empty group-member collection without creating an HTTP request', () => {
    let receivedError: unknown;
    service.createGroupConversation('Project team', []).subscribe({
      error: (error) => (receivedError = error),
    });

    expect(receivedError).toBeInstanceOf(RangeError);
    httpTesting.expectNone('http://localhost:5157/api/conversations/groups');
  });

  it.each(['', '   ', 'not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid group member id %j without creating an HTTP request',
    (invalidId) => {
      let receivedError: unknown;
      service.createGroupConversation('Project team', [firstGroupMemberId, invalidId]).subscribe({
        error: (error) => (receivedError = error),
      });

      expect(receivedError).toBeInstanceOf(RangeError);
      httpTesting.expectNone('http://localhost:5157/api/conversations/groups');
    },
  );

  it('does not invent a client-side maximum group-member count', () => {
    const memberUserIds = Array.from(
      { length: 51 },
      (_, index) => `00000000-0000-0000-0000-${(index + 1).toString(16).padStart(12, '0')}`,
    );

    service.createGroupConversation('Project team', memberUserIds).subscribe();

    const request = httpTesting.expectOne('http://localhost:5157/api/conversations/groups');
    expect(request.request.body).toEqual({ title: 'Project team', memberUserIds });
    request.flush(groupDetailFixture, { status: 201, statusText: 'Created' });
  });

  it.each([
    [400, 'validation'],
    [404, 'not-found'],
  ] as const)(
    'propagates one create-group %i through shared API error handling without retry',
    (status, category) => {
      let receivedError: unknown;
      service.createGroupConversation('Project team', [firstGroupMemberId]).subscribe({
        error: (error) => (receivedError = error),
      });

      const request = httpTesting.expectOne('http://localhost:5157/api/conversations/groups');
      expect(request.request.method).toBe('POST');
      request.flush(
        { title: 'Group creation failed', status, detail: 'The group could not be created.' },
        { status, statusText: 'Request failed' },
      );

      expect(receivedError).toBeInstanceOf(ApiError);
      expect(receivedError).toMatchObject({ status, category });
      httpTesting.expectNone('http://localhost:5157/api/conversations/groups');
    },
  );

  it('renames a group with one exact PATCH and a normalized typed body', () => {
    let response: ConversationDetail | undefined;
    service
      .updateGroupTitle(` ${uppercaseConversationId} `, '  New title  ')
      .subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${lowercaseConversationId}/title`,
    );
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ title: 'New title' });
    request.flush({ ...groupDetailFixture, id: lowercaseConversationId, title: 'New title' });

    expect(response).toMatchObject({ id: lowercaseConversationId, title: 'New title' });
  });

  it.each(['', '   ', 'x'.repeat(201)])(
    'rejects invalid rename title %j before HTTP',
    (title) => {
      let receivedError: unknown;
      service.updateGroupTitle(conversationId, title).subscribe({
        error: (error) => (receivedError = error),
      });

      expect(receivedError).toBeInstanceOf(RangeError);
      httpTesting.expectNone(
        `http://localhost:5157/api/conversations/${conversationId}/title`,
      );
    },
  );

  it('adds a member with one exact idempotent POST and normalized body', () => {
    let response: ConversationDetail | undefined;
    service
      .addGroupMember(uppercaseConversationId, ` ${firstGroupMemberId.toUpperCase()} `)
      .subscribe((value) => (response = value));

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${lowercaseConversationId}/members`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ userId: firstGroupMemberId });
    request.flush({ ...groupDetailFixture, id: lowercaseConversationId });

    expect(response).toMatchObject({ id: lowercaseConversationId, type: 'Group' });
  });

  it('removes a member with one exact DELETE and a typed void response', () => {
    let completed = false;
    service
      .removeGroupMember(uppercaseConversationId, firstGroupMemberId.toUpperCase())
      .subscribe({ complete: () => (completed = true) });

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${lowercaseConversationId}/members/${firstGroupMemberId}`,
    );
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('transfers ownership with one exact POST, normalized body, and typed void response', () => {
    let completed = false;
    service
      .transferGroupOwnership(uppercaseConversationId, newOwnerUserId.toUpperCase())
      .subscribe({ complete: () => (completed = true) });

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${lowercaseConversationId}/transfer-ownership`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ newOwnerUserId });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('leaves a group with one exact bodyless POST and a typed void response', () => {
    let completed = false;
    service.leaveGroup(uppercaseConversationId).subscribe({
      complete: () => (completed = true),
    });

    const request = httpTesting.expectOne(
      `http://localhost:5157/api/conversations/${lowercaseConversationId}/leave`,
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it.each(['', 'not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid management conversation id %j before HTTP',
    (invalidId) => {
      const errors: unknown[] = [];
      const operations: readonly Observable<unknown>[] = [
        service.updateGroupTitle(invalidId, 'New title'),
        service.addGroupMember(invalidId, firstGroupMemberId),
        service.removeGroupMember(invalidId, firstGroupMemberId),
        service.transferGroupOwnership(invalidId, newOwnerUserId),
        service.leaveGroup(invalidId),
      ];

      for (const operation of operations) {
        operation.subscribe({ error: (error: unknown) => errors.push(error) });
      }

      expect(errors).toHaveLength(5);
      expect(errors.every((error) => error instanceof RangeError)).toBe(true);
      httpTesting.expectNone((request) => request.url.includes('/conversations'));
    },
  );

  it.each(['', 'not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'rejects invalid management user id %j before HTTP',
    (invalidId) => {
      const errors: unknown[] = [];
      const operations: readonly Observable<unknown>[] = [
        service.addGroupMember(conversationId, invalidId),
        service.removeGroupMember(conversationId, invalidId),
        service.transferGroupOwnership(conversationId, invalidId),
      ];

      for (const operation of operations) {
        operation.subscribe({ error: (error: unknown) => errors.push(error) });
      }

      expect(errors).toHaveLength(3);
      expect(errors.every((error) => error instanceof RangeError)).toBe(true);
      httpTesting.expectNone((request) => request.url.includes('/conversations'));
    },
  );

  it.each(managementErrorCases)(
    'propagates one $name $status through shared error handling without retry',
    ({ execute, method, url, status, category }) => {
      let receivedError: unknown;
      execute(service).subscribe({ error: (error) => (receivedError = error) });

      const request = httpTesting.expectOne(url);
      expect(request.request.method).toBe(method);
      request.flush(
        { title: 'Management failed', status, detail: 'The operation could not be completed.' },
        { status, statusText: 'Request failed' },
      );

      expect(receivedError).toBeInstanceOf(ApiError);
      expect(receivedError).toMatchObject({ status, category });
      httpTesting.expectNone(url);
    },
  );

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
    service.createGroupConversation('Project team', [firstGroupMemberId]).subscribe();
    service.updateGroupTitle(conversationId, 'New title').subscribe();
    service.addGroupMember(conversationId, firstGroupMemberId).subscribe();
    service.removeGroupMember(conversationId, firstGroupMemberId).subscribe();
    service.transferGroupOwnership(conversationId, newOwnerUserId).subscribe();
    service.leaveGroup(conversationId).subscribe();

    const requests = httpTesting.match(() => true);
    expect(requests).toHaveLength(9);
    for (const request of requests) {
      expect(request.request.url.startsWith('http://localhost:5157/api/conversations')).toBe(true);
      expect(request.request.url).not.toContain('/api/integration');
      expect(request.request.url).not.toContain('minio');
    }

    requests[0].flush([]);
    requests[1].flush(detailFixture);
    requests[2].flush(detailFixture);
    requests[3].flush(groupDetailFixture, { status: 201, statusText: 'Created' });
    requests[4].flush(groupDetailFixture);
    requests[5].flush(groupDetailFixture);
    requests[6].flush(null, { status: 204, statusText: 'No Content' });
    requests[7].flush(null, { status: 204, statusText: 'No Content' });
    requests[8].flush(null, { status: 204, statusText: 'No Content' });
  });
});
