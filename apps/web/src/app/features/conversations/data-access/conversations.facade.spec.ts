import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiError } from '../../../core/http/api-error';
import { AuthFacade } from '../../auth/data-access/auth.facade';
import { UserResponse } from '../../auth/models/auth.models';
import { ConversationDetail, ConversationSummary } from '../models/conversation.models';
import { UserSearchResult } from '../models/user-search.models';
import { ConversationsApi } from './conversations-api.service';
import {
  ConversationOperationCancelledError,
  ConversationsFacade,
} from './conversations.facade';
import { UserSearchApi } from './user-search-api.service';

const userA: UserResponse = {
  id: '00000000-0000-0000-0000-000000000301',
  email: 'user-a@example.test',
  username: 'user-a',
  status: 'Active',
  createdAt: '2026-07-18T00:00:00Z',
};

const userB: UserResponse = {
  ...userA,
  id: '00000000-0000-0000-0000-000000000302',
  email: 'user-b@example.test',
  username: 'user-b',
};

const targetUserId = '00000000-0000-0000-0000-000000000303';
const secondTargetUserId = '00000000-0000-0000-0000-000000000304';
const conversationId = '00000000-0000-0000-0000-000000000305';
const secondConversationId = '00000000-0000-0000-0000-000000000306';
const firstGroupMemberId = 'abcdefab-cdef-abcd-efab-cdefabcdef01';
const secondGroupMemberId = 'abcdefab-cdef-abcd-efab-cdefabcdef02';

const summaryA: ConversationSummary = {
  id: conversationId,
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T01:00:00Z',
  lastMessageAt: null,
  currentUserRole: 'Member',
  activeMembers: [],
  lastMessage: null,
  unreadCount: 0,
};

const summaryB: ConversationSummary = {
  ...summaryA,
  id: secondConversationId,
  createdAt: '2026-07-18T02:00:00Z',
};

const detailA: ConversationDetail = {
  id: conversationId,
  type: 'Direct',
  title: null,
  createdAt: summaryA.createdAt,
  lastMessageAt: null,
  currentUserRole: 'Member',
  activeMembers: [],
};

const groupDetail: ConversationDetail = {
  ...detailA,
  type: 'Group',
  title: 'Project team',
  currentUserRole: 'Owner',
};

const targetSearchResult: UserSearchResult = {
  id: targetUserId,
  username: 'target-user',
  email: 'target@example.test',
};

const addedMember = {
  userId: targetUserId,
  username: targetSearchResult.username,
  email: targetSearchResult.email,
  role: 'Member' as const,
  joinedAt: '2026-07-18T03:00:00Z',
};

const ownerMember = {
  userId: userA.id,
  username: userA.username,
  email: userA.email,
  role: 'Owner' as const,
  joinedAt: '2026-07-18T01:00:00Z',
};

const managedMember = {
  ...addedMember,
  userId: targetUserId,
};

describe('ConversationsFacade', () => {
  let currentUserState: WritableSignal<UserResponse | null>;
  let listSource: Observable<readonly ConversationSummary[]>;
  let createSource: Observable<ConversationDetail>;
  let groupCreateSource: Observable<ConversationDetail>;
  let addGroupMemberSource: Observable<ConversationDetail>;
  let groupDetailSource: Observable<ConversationDetail>;
  let removeMemberSource: Observable<void>;
  let transferOwnershipSource: Observable<void>;
  let leaveGroupSource: Observable<void>;
  let renameGroupSource: Observable<ConversationDetail>;
  let searchFactory: (query: string) => Observable<readonly UserSearchResult[]>;
  let conversationsApi: {
    listConversations: ReturnType<typeof vi.fn>;
    createDirectConversation: ReturnType<typeof vi.fn>;
    createGroupConversation: ReturnType<typeof vi.fn>;
    addGroupMember: ReturnType<typeof vi.fn>;
    getConversation: ReturnType<typeof vi.fn>;
    removeGroupMember: ReturnType<typeof vi.fn>;
    transferGroupOwnership: ReturnType<typeof vi.fn>;
    leaveGroup: ReturnType<typeof vi.fn>;
    updateGroupTitle: ReturnType<typeof vi.fn>;
  };
  let userSearchApi: {
    searchUsers: ReturnType<typeof vi.fn>;
  };
  let facade: ConversationsFacade;

  beforeEach(() => {
    vi.useFakeTimers();
    currentUserState = signal<UserResponse | null>(userA);
    listSource = of([summaryA]);
    createSource = of(detailA);
    groupCreateSource = of(groupDetail);
    addGroupMemberSource = of({ ...groupDetail, activeMembers: [addedMember] });
    groupDetailSource = of(groupDetail);
    removeMemberSource = of(undefined);
    transferOwnershipSource = of(undefined);
    leaveGroupSource = of(undefined);
    renameGroupSource = of(groupDetail);
    searchFactory = () => of([targetSearchResult]);
    conversationsApi = {
      listConversations: vi.fn(() => listSource),
      createDirectConversation: vi.fn(() => createSource),
      createGroupConversation: vi.fn(() => groupCreateSource),
      addGroupMember: vi.fn(() => addGroupMemberSource),
      getConversation: vi.fn(() => groupDetailSource),
      removeGroupMember: vi.fn(() => removeMemberSource),
      transferGroupOwnership: vi.fn(() => transferOwnershipSource),
      leaveGroup: vi.fn(() => leaveGroupSource),
      updateGroupTitle: vi.fn(() => renameGroupSource),
    };
    userSearchApi = {
      searchUsers: vi.fn((query: string) => searchFactory(query)),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ConversationsApi, useValue: conversationsApi },
        { provide: UserSearchApi, useValue: userSearchApi },
        { provide: AuthFacade, useValue: { currentUser: currentUserState.asReadonly() } },
      ],
    });
    facade = TestBed.inject(ConversationsFacade);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  it('starts with empty, idle, error-free state', () => {
    expect(facade.conversations()).toEqual([]);
    expect(facade.conversationsLoading()).toBe(false);
    expect(facade.conversationsError()).toBeNull();
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.selectedConversation()).toBeNull();
    expect(facade.searchQuery()).toBe('');
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchStatus()).toBe('idle');
    expect(facade.searching()).toBe(false);
    expect(facade.searchError()).toBeNull();
    expect(facade.creatingDirectForUserId()).toBeNull();
    expect(facade.createDirectError()).toBeNull();
    expect(facade.creatingGroup()).toBe(false);
    expect(facade.createGroupError()).toBeNull();
    expect(facade.addingGroupMemberUserId()).toBeNull();
    expect(facade.addGroupMemberError()).toBeNull();
    expect(facade.eligibleGroupMemberSearchResults()).toEqual([]);
  });

  it('loads conversations in server order and finalizes loading', () => {
    listSource = of([summaryB, summaryA]);

    facade.loadConversations();

    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(1);
    expect(facade.conversations()).toEqual([summaryB, summaryA]);
    expect(facade.conversationsLoading()).toBe(false);
    expect(facade.conversationsError()).toBeNull();
  });

  it('treats an empty list response as a valid collection', () => {
    listSource = of([]);

    facade.loadConversations();

    expect(facade.conversations()).toEqual([]);
    expect(facade.conversationsError()).toBeNull();
  });

  it('uses a safe list error and permits retry after failure', () => {
    listSource = throwError(() => new Error('raw transport detail'));
    facade.loadConversations();

    expect(facade.conversationsError()).toEqual({
      message: 'Conversations could not be loaded.',
      category: 'unexpected',
      status: null,
    });
    expect(facade.conversationsLoading()).toBe(false);

    listSource = of([summaryA]);
    facade.loadConversations();

    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(2);
    expect(facade.conversations()).toEqual([summaryA]);
    expect(facade.conversationsError()).toBeNull();
  });

  it('joins a concurrent list load instead of creating a duplicate GET', () => {
    const pending = new Subject<readonly ConversationSummary[]>();
    listSource = pending;

    facade.loadConversations();
    facade.loadConversations();

    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(1);
    expect(facade.conversationsLoading()).toBe(true);
    pending.next([summaryA]);
    pending.complete();
    expect(facade.conversations()).toEqual([summaryA]);
    expect(facade.conversationsLoading()).toBe(false);
  });

  it('lets a newer reload win and ignores a late older list response', () => {
    const requestA = new Subject<readonly ConversationSummary[]>();
    const requestB = new Subject<readonly ConversationSummary[]>();
    listSource = requestA;
    facade.loadConversations();

    listSource = requestB;
    facade.reloadConversations();
    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(2);
    expect(facade.conversationsLoading()).toBe(true);

    requestB.next([summaryB]);
    requestB.complete();
    requestA.next([summaryA]);
    requestA.complete();

    expect(facade.conversations()).toEqual([summaryB]);
    expect(facade.conversationsLoading()).toBe(false);
  });

  it('clears and protects conversation state when logout occurs during a pending load', () => {
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    const pending = new Subject<readonly ConversationSummary[]>();
    listSource = pending;
    facade.reloadConversations();

    currentUserState.set(null);
    TestBed.tick();
    pending.next([summaryB]);
    pending.complete();

    expect(facade.conversations()).toEqual([]);
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.conversationsLoading()).toBe(false);
  });

  it('clears user A collection, selection, and search state when user B becomes current', async () => {
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    facade.setSearchQuery('target');
    await advanceSearchDebounce();
    expect(facade.searchResults()).toEqual([targetSearchResult]);

    currentUserState.set(userB);
    TestBed.tick();

    expect(facade.conversations()).toEqual([]);
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.selectedConversation()).toBeNull();
    expect(facade.searchQuery()).toBe('');
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchError()).toBeNull();
  });

  it('derives selected conversation from collection and selected id', () => {
    listSource = of([summaryA, summaryB]);
    facade.loadConversations();

    facade.setSelectedConversationId(` ${conversationId} `);
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(facade.selectedConversation()).toBe(summaryA);

    facade.setSelectedConversationId('00000000-0000-0000-0000-000000000399');
    expect(facade.selectedConversation()).toBeNull();
  });

  it('normalizes selected identity and summary identity to lowercase GUID casing', () => {
    const lowercaseId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    const uppercaseId = lowercaseId.toUpperCase();
    const uppercaseSummary = { ...summaryA, id: uppercaseId };
    listSource = of([uppercaseSummary]);
    facade.loadConversations();

    facade.setSelectedConversationId(` ${lowercaseId} `);

    expect(facade.selectedConversationId()).toBe(lowercaseId);
    expect(facade.selectedConversation()).toBe(uppercaseSummary);

    facade.setSelectedConversationId(uppercaseId);
    expect(facade.selectedConversationId()).toBe(lowercaseId);
    expect(facade.selectedConversation()).toBe(uppercaseSummary);
  });

  it.each(['conversation-123', '00000000-0000-0000-0000-000000000000'])(
    'clears invalid selected identity %s',
    (invalidId) => {
      facade.setSelectedConversationId(invalidId);

      expect(facade.selectedConversationId()).toBeNull();
      expect(facade.selectedConversation()).toBeNull();
    },
  );

  it('keeps selected identity and exposes successful availability resolution when its summary is absent', () => {
    const response = new Subject<readonly ConversationSummary[]>();
    facade.setSelectedConversationId(conversationId);
    listSource = response;

    facade.reloadConversations();

    response.next([summaryB]);
    expect(facade.conversationsLoading()).toBe(true);
    response.complete();

    expect(facade.conversationsLoading()).toBe(false);
    expect(facade.conversationsError()).toBeNull();
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(facade.selectedConversation()).toBeNull();
  });

  it('clears selection and collection through the public reset operation', () => {
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);

    facade.reset();

    expect(facade.conversations()).toEqual([]);
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.selectedConversation()).toBeNull();
  });

  it('does not search a trimmed query shorter than two characters', async () => {
    facade.setSearchQuery('  x  ');
    await advanceSearchDebounce();

    expect(facade.searchQuery()).toBe('x');
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchStatus()).toBe('idle');
    expect(facade.searching()).toBe(false);
    expect(facade.searchError()).toBeNull();
    expect(userSearchApi.searchUsers).not.toHaveBeenCalled();
  });

  it('debounces a valid query for 275ms', async () => {
    facade.setSearchQuery('  target  ');

    expect(facade.searchStatus()).toBe('pending');
    expect(facade.searching()).toBe(true);

    await vi.advanceTimersByTimeAsync(274);
    expect(userSearchApi.searchUsers).not.toHaveBeenCalled();
    expect(facade.searchStatus()).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(1);
    expect(userSearchApi.searchUsers).toHaveBeenCalledWith('target');
    expect(facade.searchResults()).toEqual([targetSearchResult]);
    expect(facade.searchStatus()).toBe('success');
    expect(facade.searching()).toBe(false);
  });

  it('keeps a search pending after emission until its request completes', async () => {
    const response = new Subject<readonly UserSearchResult[]>();
    searchFactory = () => response;
    facade.setSearchQuery('target');
    await advanceSearchDebounce();

    response.next([]);
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchStatus()).toBe('pending');
    expect(facade.searching()).toBe(true);

    response.complete();
    expect(facade.searchStatus()).toBe('success');
    expect(facade.searching()).toBe(false);
  });

  it('does not repeat a normalized duplicate search query after success', async () => {
    facade.setSearchQuery('target');
    await advanceSearchDebounce();
    facade.setSearchQuery('  target  ');
    await advanceSearchDebounce();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(1);
  });

  it('does not repeat a normalized duplicate search inside the debounce window', async () => {
    const pending = new Subject<readonly UserSearchResult[]>();
    searchFactory = () => pending;

    facade.setSearchQuery('alice');
    facade.setSearchQuery('  alice  ');
    expect(userSearchApi.searchUsers).not.toHaveBeenCalled();
    await advanceSearchDebounce();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(1);
    pending.next([targetSearchResult]);
    pending.complete();
    expect(facade.searchResults()).toEqual([targetSearchResult]);
  });

  it('cancels or invalidates search A so late A cannot overwrite search B', async () => {
    const requestA = new Subject<readonly UserSearchResult[]>();
    const requestB = new Subject<readonly UserSearchResult[]>();
    const resultA: UserSearchResult = { ...targetSearchResult, username: 'result-a' };
    const resultB: UserSearchResult = {
      ...targetSearchResult,
      id: secondTargetUserId,
      username: 'result-b',
    };
    searchFactory = (query) => (query === 'alpha' ? requestA : requestB);

    facade.setSearchQuery('alpha');
    await advanceSearchDebounce();
    facade.setSearchQuery('beta');
    await advanceSearchDebounce();
    expect(facade.searching()).toBe(true);

    requestB.next([resultB]);
    requestB.complete();
    requestA.next([resultA]);
    requestA.complete();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(2);
    expect(facade.searchQuery()).toBe('beta');
    expect(facade.searchResults()).toEqual([resultB]);
    expect(facade.searching()).toBe(false);
  });

  it('retries the same normalized query after failure and replaces results on success', async () => {
    const retry = new Subject<readonly UserSearchResult[]>();
    const retryResult: UserSearchResult = {
      ...targetSearchResult,
      id: secondTargetUserId,
      username: 'retry-result',
    };
    let attempt = 0;
    searchFactory = () => {
      attempt += 1;
      return attempt === 1
        ? throwError(() => new ApiError('First search failed.', 503, 'unavailable', 'Unavailable'))
        : retry;
    };

    facade.setSearchQuery('  target  ');
    await advanceSearchDebounce();
    expect(facade.searchError()).toEqual({
      message: 'First search failed.',
      category: 'unavailable',
      status: 503,
    });

    facade.setSearchQuery('target');
    expect(facade.searchError()).toBeNull();
    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(1);
    await advanceSearchDebounce();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(2);
    expect(facade.searching()).toBe(true);
    retry.next([retryResult]);
    retry.complete();
    expect(facade.searchResults()).toEqual([retryResult]);
    expect(facade.searchError()).toBeNull();
    expect(facade.searching()).toBe(false);
  });

  it('does not duplicate the same query while its request is active', async () => {
    const pending = new Subject<readonly UserSearchResult[]>();
    searchFactory = () => pending;

    facade.setSearchQuery('target');
    await advanceSearchDebounce();
    facade.setSearchQuery('  target  ');
    await advanceSearchDebounce();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(1);
    expect(facade.searching()).toBe(true);
    pending.next([targetSearchResult]);
    pending.complete();
  });

  it('lets a new query supersede an active same-query retry', async () => {
    const retryA = new Subject<readonly UserSearchResult[]>();
    const requestB = new Subject<readonly UserSearchResult[]>();
    const resultA: UserSearchResult = { ...targetSearchResult, username: 'stale-retry' };
    const resultB: UserSearchResult = {
      ...targetSearchResult,
      id: secondTargetUserId,
      username: 'current-result',
    };
    let alphaAttempt = 0;
    searchFactory = (query) => {
      if (query === 'alpha') {
        alphaAttempt += 1;
        return alphaAttempt === 1
          ? throwError(() => new ApiError('Alpha failed.', 503, 'unavailable', 'Unavailable'))
          : retryA;
      }
      return requestB;
    };

    facade.setSearchQuery('alpha');
    await advanceSearchDebounce();
    facade.setSearchQuery('alpha');
    await advanceSearchDebounce();
    expect(facade.searching()).toBe(true);

    facade.setSearchQuery('beta');
    await advanceSearchDebounce();
    expect(facade.searching()).toBe(true);
    retryA.next([resultA]);
    retryA.complete();
    requestB.next([resultB]);
    requestB.complete();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(3);
    expect(facade.searchQuery()).toBe('beta');
    expect(facade.searchResults()).toEqual([resultB]);
    expect(facade.searchError()).toBeNull();
  });

  it('updates the safe error when a same-query retry also fails', async () => {
    let attempt = 0;
    searchFactory = () => {
      attempt += 1;
      return throwError(
        () =>
          new ApiError(
            attempt === 1 ? 'First failure.' : 'Retry failure.',
            503,
            'unavailable',
            'Unavailable',
          ),
      );
    };

    facade.setSearchQuery('target');
    await advanceSearchDebounce();
    facade.setSearchQuery('target');
    await advanceSearchDebounce();

    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(2);
    expect(facade.searchError()).toEqual({
      message: 'Retry failure.',
      category: 'unavailable',
      status: 503,
    });
  });

  it('cancels a pending retry on user switch and lets the new user search', async () => {
    const retryA = new Subject<readonly UserSearchResult[]>();
    const userBResult: UserSearchResult = {
      ...targetSearchResult,
      id: secondTargetUserId,
      username: 'user-b-result',
    };
    let alphaAttempt = 0;
    searchFactory = (query) => {
      if (query === 'alpha') {
        alphaAttempt += 1;
        return alphaAttempt === 1
          ? throwError(() => new ApiError('Alpha failed.', 503, 'unavailable', 'Unavailable'))
          : retryA;
      }
      return of([userBResult]);
    };

    facade.setSearchQuery('alpha');
    await advanceSearchDebounce();
    facade.setSearchQuery('alpha');
    await advanceSearchDebounce();
    expect(facade.searching()).toBe(true);

    currentUserState.set(userB);
    TestBed.tick();
    retryA.next([targetSearchResult]);
    retryA.complete();
    expect(facade.searchQuery()).toBe('');
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchError()).toBeNull();
    expect(facade.searchStatus()).toBe('idle');
    expect(facade.searching()).toBe(false);

    facade.setSearchQuery('beta');
    await advanceSearchDebounce();
    expect(userSearchApi.searchUsers).toHaveBeenCalledTimes(3);
    expect(facade.searchResults()).toEqual([userBResult]);
  });

  it('accepts an empty search result as a valid no-result state', async () => {
    searchFactory = () => of([]);

    facade.setSearchQuery('missing');
    await advanceSearchDebounce();

    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchError()).toBeNull();
    expect(facade.searchStatus()).toBe('success');
    expect(facade.searching()).toBe(false);
  });

  it('exposes a safe search error and clears it for a new valid query', async () => {
    searchFactory = () =>
      throwError(() => new ApiError('Safe search error.', 503, 'unavailable', 'Unavailable'));
    facade.setSearchQuery('first');
    await advanceSearchDebounce();
    expect(facade.searchError()).toEqual({
      message: 'Safe search error.',
      category: 'unavailable',
      status: 503,
    });
    expect(facade.searchStatus()).toBe('error');

    facade.setSearchQuery('second');
    expect(facade.searchError()).toBeNull();
  });

  it('maps a local search RangeError into safe validation state', async () => {
    searchFactory = () =>
      throwError(() => new RangeError('Search query must contain between 2 and 100 characters.'));

    facade.setSearchQuery('x'.repeat(101));
    await advanceSearchDebounce();

    expect(facade.searchError()).toEqual({
      message: 'Search query must contain between 2 and 100 characters.',
      category: 'validation',
      status: null,
    });
    expect(facade.searching()).toBe(false);
  });

  it('clears query, results, and errors through the public clear-search operation', async () => {
    facade.setSearchQuery('target');
    await advanceSearchDebounce();
    expect(facade.searchResults()).toEqual([targetSearchResult]);

    facade.clearSearch();

    expect(facade.searchQuery()).toBe('');
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searchError()).toBeNull();
    expect(facade.searchStatus()).toBe('idle');
    expect(facade.searching()).toBe(false);
  });

  it('defensively excludes the authenticated user without mutating API results', async () => {
    const currentResult: UserSearchResult = {
      id: userA.id,
      username: userA.username,
      email: userA.email,
    };
    const apiResults = [currentResult, targetSearchResult] as const;
    searchFactory = () => of(apiResults);

    facade.setSearchQuery('user');
    await advanceSearchDebounce();

    expect(facade.searchResults()).toEqual([targetSearchResult]);
    expect(apiResults).toEqual([currentResult, targetSearchResult]);
  });

  it('clears pending search state on logout and ignores late results', async () => {
    const pending = new Subject<readonly UserSearchResult[]>();
    searchFactory = () => pending;
    facade.setSearchQuery('target');
    await advanceSearchDebounce();
    expect(facade.searching()).toBe(true);

    currentUserState.set(null);
    TestBed.tick();
    pending.next([targetSearchResult]);
    pending.complete();

    expect(facade.searchQuery()).toBe('');
    expect(facade.searchResults()).toEqual([]);
    expect(facade.searching()).toBe(false);
    expect(facade.searchError()).toBeNull();
  });

  it('returns the create detail, selects its id, and reloads server summaries', async () => {
    listSource = of([summaryA]);

    const result = await facade.createDirectConversation(targetUserId);

    expect(result).toEqual(detailA);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledWith(targetUserId);
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(1);
    expect(facade.conversations()).toEqual([summaryA]);
    expect(facade.selectedConversation()).toBe(summaryA);
    expect(facade.creatingDirectForUserId()).toBeNull();
  });

  it('normalizes the conversation identity returned by direct-create', async () => {
    const lowercaseId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    const lowercaseSummary = { ...summaryA, id: lowercaseId };
    const uppercaseDetail = { ...detailA, id: lowercaseId.toUpperCase() };
    listSource = of([lowercaseSummary]);
    createSource = of(uppercaseDetail);

    await facade.createDirectConversation(targetUserId);

    expect(facade.selectedConversationId()).toBe(lowercaseId);
    expect(facade.selectedConversation()).toBe(lowercaseSummary);
  });

  it('does not synthesize a detail response into a summary while reload is pending', async () => {
    const pendingList = new Subject<readonly ConversationSummary[]>();
    listSource = pendingList;

    const result = await facade.createDirectConversation(targetUserId);

    expect(result).toEqual(detailA);
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(facade.conversations()).toEqual([]);
    expect(facade.selectedConversation()).toBeNull();

    pendingList.next([summaryA]);
    pendingList.complete();
    expect(facade.selectedConversation()).toBe(summaryA);
  });

  it('shares one in-flight create for duplicate submits of the same target', async () => {
    const pending = new Subject<ConversationDetail>();
    createSource = pending;

    const first = facade.createDirectConversation(targetUserId);
    const second = facade.createDirectConversation(targetUserId);

    expect(second).toBe(first);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(1);
    expect(facade.creatingDirectForUserId()).toBe(targetUserId);
    pending.next(detailA);
    pending.complete();
    await expect(Promise.all([first, second])).resolves.toEqual([detailA, detailA]);
    expect(facade.creatingDirectForUserId()).toBeNull();
  });

  it('shares one in-flight create for the same GUID with different casing and whitespace', async () => {
    const lowercaseTarget = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    const uppercaseTarget = lowercaseTarget.toUpperCase();
    const mixedCaseTarget = 'AbCdEfAb-CdEf-AbCd-EfAb-CdEfAbCdEfAb';
    const pending = new Subject<ConversationDetail>();
    createSource = pending;

    const first = facade.createDirectConversation(` ${lowercaseTarget} `);
    const second = facade.createDirectConversation(` ${uppercaseTarget} `);
    const third = facade.createDirectConversation(` ${mixedCaseTarget} `);

    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(1);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledWith(lowercaseTarget);
    expect(facade.creatingDirectForUserId()).toBe(lowercaseTarget);
    pending.next(detailA);
    pending.complete();
    await expect(Promise.all([first, second, third])).resolves.toEqual([detailA, detailA, detailA]);
  });

  it('rejects a different target while one create is active without changing active state', async () => {
    const pending = new Subject<ConversationDetail>();
    createSource = pending;
    const first = facade.createDirectConversation(targetUserId);

    await expect(facade.createDirectConversation(secondTargetUserId)).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(1);
    expect(facade.creatingDirectForUserId()).toBe(targetUserId);

    pending.next(detailA);
    pending.complete();
    await first;
  });

  it('keeps collection and selection on POST failure and permits retry', async () => {
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    const conflict = new ApiError('Direct creation conflicted.', 409, 'conflict', 'Conflict');
    createSource = throwError(() => conflict);

    await expect(facade.createDirectConversation(targetUserId)).rejects.toBe(conflict);
    expect(facade.conversations()).toEqual([summaryA]);
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(facade.createDirectError()).toEqual({
      message: 'Direct creation conflicted.',
      category: 'conflict',
      status: 409,
    });
    expect(facade.creatingDirectForUserId()).toBeNull();

    createSource = of(detailA);
    await expect(facade.createDirectConversation(targetUserId)).resolves.toEqual(detailA);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(2);
    expect(facade.createDirectError()).toBeNull();
  });

  it('maps a local create RangeError into a safe validation state', async () => {
    createSource = throwError(() => new RangeError('A valid target user id is required.'));

    await expect(facade.createDirectConversation('invalid')).rejects.toBeInstanceOf(RangeError);

    expect(facade.createDirectError()).toEqual({
      message: 'A valid target user id is required.',
      category: 'validation',
      status: null,
    });
  });

  it('keeps create success when its independent list reload fails', async () => {
    listSource = throwError(
      () => new ApiError('List unavailable.', 503, 'unavailable', 'Unavailable'),
    );

    await expect(facade.createDirectConversation(targetUserId)).resolves.toEqual(detailA);

    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(facade.createDirectError()).toBeNull();
    expect(facade.conversationsError()).toEqual({
      message: 'List unavailable.',
      category: 'unavailable',
      status: 503,
    });
    expect(facade.creatingDirectForUserId()).toBeNull();
  });

  it('settles pending create with controlled cancellation on logout and unsubscribes its source', async () => {
    let sourceFinalized = false;
    createSource = new Observable<ConversationDetail>(() => () => {
      sourceFinalized = true;
    });
    const result = facade.createDirectConversation(targetUserId).then(
      () => null,
      (error: unknown) => error,
    );
    expect(facade.creatingDirectForUserId()).toBe(targetUserId);

    currentUserState.set(null);
    TestBed.tick();
    const cancellation = await result;

    expect(sourceFinalized).toBe(true);
    expect(cancellation).toBeInstanceOf(ConversationOperationCancelledError);
    expect(cancellation).toMatchObject({
      name: 'ConversationOperationCancelledError',
      code: 'operation-cancelled',
      message: 'The conversation operation was cancelled.',
    });
    expect((cancellation as Error).name).not.toBe('EmptyError');
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.conversations()).toEqual([]);
    expect(facade.creatingDirectForUserId()).toBeNull();
    expect(facade.createDirectError()).toBeNull();
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();
  });

  it('settles pending create with controlled cancellation on public reset', async () => {
    const pending = new Subject<ConversationDetail>();
    createSource = pending;
    const result = facade.createDirectConversation(targetUserId).then(
      () => null,
      (error: unknown) => error,
    );

    facade.reset();
    const cancellation = await result;

    expect(cancellation).toBeInstanceOf(ConversationOperationCancelledError);
    expect(facade.creatingDirectForUserId()).toBeNull();
    expect(facade.createDirectError()).toBeNull();
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.conversations()).toEqual([]);
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();
  });

  it('cancels user A create, ignores late A success, and lets user B create', async () => {
    const pending = new Subject<ConversationDetail>();
    createSource = pending;
    const result = facade.createDirectConversation(targetUserId).then(
      () => null,
      (error: unknown) => error,
    );

    currentUserState.set(userB);
    TestBed.tick();
    const cancellation = await result;
    expect(cancellation).toBeInstanceOf(ConversationOperationCancelledError);
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();

    pending.next(detailA);
    pending.complete();
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.conversations()).toEqual([]);
    expect(facade.creatingDirectForUserId()).toBeNull();
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();

    createSource = of(detailA);
    await expect(facade.createDirectConversation(secondTargetUserId)).resolves.toEqual(detailA);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(2);
    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(1);
  });

  it('does not let an old cancelled create finalizer clear a newer create operation', async () => {
    const requestA = new Subject<ConversationDetail>();
    const requestB = new Subject<ConversationDetail>();
    const requestC = new Subject<ConversationDetail>();
    createSource = requestA;
    const operationA = facade.createDirectConversation(targetUserId).then(
      () => null,
      (error: unknown) => error,
    );

    currentUserState.set(userB);
    TestBed.tick();
    createSource = requestB;
    const operationB = facade.createDirectConversation(secondTargetUserId);
    const operationBJoin = facade.createDirectConversation(secondTargetUserId);

    expect(operationBJoin).toBe(operationB);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(2);
    expect(facade.creatingDirectForUserId()).toBe(secondTargetUserId);
    await expect(operationA).resolves.toBeInstanceOf(ConversationOperationCancelledError);
    expect(facade.creatingDirectForUserId()).toBe(secondTargetUserId);
    const operationBJoinAfterFinalizer = facade.createDirectConversation(secondTargetUserId);
    expect(operationBJoinAfterFinalizer).toBe(operationB);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(2);

    requestB.next(detailA);
    requestB.complete();
    await expect(
      Promise.all([operationB, operationBJoin, operationBJoinAfterFinalizer]),
    ).resolves.toEqual([detailA, detailA, detailA]);
    expect(facade.creatingDirectForUserId()).toBeNull();

    createSource = requestC;
    const operationC = facade.createDirectConversation(targetUserId);
    expect(conversationsApi.createDirectConversation).toHaveBeenCalledTimes(3);
    requestC.next(detailA);
    requestC.complete();
    await expect(operationC).resolves.toEqual(detailA);
  });

  it('creates a normalized group without sending the creator, selects it, and reloads summaries', async () => {
    const groupSummary: ConversationSummary = {
      ...summaryA,
      type: 'Group',
      title: 'Project team',
      currentUserRole: 'Owner',
    };
    listSource = of([groupSummary]);

    const result = await facade.createGroupConversation('  Project team  ', [
      userA.id,
      ` ${firstGroupMemberId.toUpperCase()} `,
      secondGroupMemberId,
      firstGroupMemberId,
    ]);

    expect(result).toEqual(groupDetail);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(1);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledWith('Project team', [
      firstGroupMemberId,
      secondGroupMemberId,
    ]);
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(1);
    expect(facade.conversations()).toEqual([groupSummary]);
    expect(facade.creatingGroup()).toBe(false);
    expect(facade.createGroupError()).toBeNull();
  });

  it.each([
    {
      title: '   ',
      memberUserIds: [firstGroupMemberId],
      message: 'A group title containing at most 200 characters is required.',
    },
    {
      title: 'x'.repeat(201),
      memberUserIds: [firstGroupMemberId],
      message: 'A group title containing at most 200 characters is required.',
    },
    {
      title: 'Project team',
      memberUserIds: [],
      message: 'At least one group member besides the creator is required.',
    },
    {
      title: 'Project team',
      memberUserIds: [userA.id, ` ${userA.id} `],
      message: 'At least one group member besides the creator is required.',
    },
    {
      title: 'Project team',
      memberUserIds: ['not-a-guid'],
      message: 'Every group member must have a valid user id.',
    },
  ])('validates group input before HTTP: $message', async ({ title, memberUserIds, message }) => {
    await expect(facade.createGroupConversation(title, memberUserIds)).rejects.toMatchObject({
      name: 'RangeError',
      message,
    });

    expect(conversationsApi.createGroupConversation).not.toHaveBeenCalled();
    expect(facade.creatingGroup()).toBe(false);
    expect(facade.createGroupError()).toEqual({
      message,
      category: 'validation',
      status: null,
    });
  });

  it('shares one Promise for the same normalized title and member set', async () => {
    const pending = new Subject<ConversationDetail>();
    groupCreateSource = pending;

    const first = facade.createGroupConversation('  Project team  ', [
      userA.id,
      firstGroupMemberId,
      secondGroupMemberId,
      firstGroupMemberId,
    ]);
    const second = facade.createGroupConversation('Project team', [
      secondGroupMemberId.toUpperCase(),
      firstGroupMemberId.toUpperCase(),
    ]);

    expect(second).toBe(first);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(1);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledWith('Project team', [
      firstGroupMemberId,
      secondGroupMemberId,
    ]);
    expect(facade.creatingGroup()).toBe(true);

    pending.next(groupDetail);
    pending.complete();
    await expect(Promise.all([first, second])).resolves.toEqual([groupDetail, groupDetail]);
    expect(facade.creatingGroup()).toBe(false);
  });

  it('rejects a different group operation while one create is active', async () => {
    const pending = new Subject<ConversationDetail>();
    groupCreateSource = pending;
    const first = facade.createGroupConversation('Project team', [firstGroupMemberId]);

    await expect(
      facade.createGroupConversation('Another team', [secondGroupMemberId]),
    ).rejects.toMatchObject({
      name: 'RangeError',
      message: 'Another group conversation is already being created.',
    });
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(1);
    expect(facade.creatingGroup()).toBe(true);
    expect(facade.createGroupError()).toBeNull();

    pending.next(groupDetail);
    pending.complete();
    await expect(first).resolves.toEqual(groupDetail);
  });

  it('exposes a safe group-create error and permits retry', async () => {
    const notFound = new ApiError('A group member was not found.', 404, 'not-found', 'Not found');
    groupCreateSource = throwError(() => notFound);

    await expect(
      facade.createGroupConversation('Project team', [firstGroupMemberId]),
    ).rejects.toBe(notFound);
    expect(facade.createGroupError()).toEqual({
      message: 'A group member was not found.',
      category: 'not-found',
      status: 404,
    });
    expect(facade.creatingGroup()).toBe(false);

    groupCreateSource = of(groupDetail);
    await expect(
      facade.createGroupConversation('Project team', [firstGroupMemberId]),
    ).resolves.toEqual(groupDetail);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(2);
    expect(facade.createGroupError()).toBeNull();
  });

  it('cancels group creation safely on logout and unsubscribes its source', async () => {
    let sourceFinalized = false;
    groupCreateSource = new Observable<ConversationDetail>(() => () => {
      sourceFinalized = true;
    });
    const result = facade.createGroupConversation('Project team', [firstGroupMemberId]).then(
      () => null,
      (error: unknown) => error,
    );
    expect(facade.creatingGroup()).toBe(true);

    currentUserState.set(null);
    TestBed.tick();
    const cancellation = await result;

    expect(sourceFinalized).toBe(true);
    expect(cancellation).toBeInstanceOf(ConversationOperationCancelledError);
    expect(facade.creatingGroup()).toBe(false);
    expect(facade.createGroupError()).toBeNull();
    expect(facade.selectedConversationId()).toBeNull();
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();
  });

  it('cancels group creation safely through the public reset operation', async () => {
    const pending = new Subject<ConversationDetail>();
    groupCreateSource = pending;
    const result = facade.createGroupConversation('Project team', [firstGroupMemberId]).then(
      () => null,
      (error: unknown) => error,
    );

    facade.reset();
    const cancellation = await result;

    expect(cancellation).toBeInstanceOf(ConversationOperationCancelledError);
    expect(facade.creatingGroup()).toBe(false);
    expect(facade.createGroupError()).toBeNull();
    expect(facade.selectedConversationId()).toBeNull();
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();
  });

  it('protects a newer group operation from an old user-switch cancellation finalizer', async () => {
    const requestA = new Subject<ConversationDetail>();
    const requestB = new Subject<ConversationDetail>();
    const requestC = new Subject<ConversationDetail>();
    groupCreateSource = requestA;
    const operationA = facade.createGroupConversation('User A team', [firstGroupMemberId]).then(
      () => null,
      (error: unknown) => error,
    );

    currentUserState.set(userB);
    TestBed.tick();
    groupCreateSource = requestB;
    const operationB = facade.createGroupConversation('User B team', [secondGroupMemberId]);
    const operationBJoin = facade.createGroupConversation('User B team', [secondGroupMemberId]);

    requestA.next({ ...groupDetail, id: secondConversationId });
    requestA.complete();
    expect(operationBJoin).toBe(operationB);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(2);
    await expect(operationA).resolves.toBeInstanceOf(ConversationOperationCancelledError);
    expect(facade.creatingGroup()).toBe(true);
    expect(facade.selectedConversationId()).toBeNull();
    const operationBJoinAfterFinalizer = facade.createGroupConversation('User B team', [
      secondGroupMemberId,
    ]);
    expect(operationBJoinAfterFinalizer).toBe(operationB);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(2);

    requestB.next(groupDetail);
    requestB.complete();
    await expect(
      Promise.all([operationB, operationBJoin, operationBJoinAfterFinalizer]),
    ).resolves.toEqual([groupDetail, groupDetail, groupDetail]);
    expect(facade.creatingGroup()).toBe(false);

    groupCreateSource = requestC;
    const operationC = facade.createGroupConversation('Third team', [firstGroupMemberId]);
    expect(conversationsApi.createGroupConversation).toHaveBeenCalledTimes(3);
    requestC.next(groupDetail);
    requestC.complete();
    await expect(operationC).resolves.toEqual(groupDetail);
  });

  it('offers only search results that are not active group members', async () => {
    const existingSearchResult: UserSearchResult = {
      id: firstGroupMemberId,
      username: 'existing-member',
      email: 'existing@example.test',
    };
    const groupSummary: ConversationSummary = {
      ...summaryA,
      type: 'Group',
      title: 'Project team',
      currentUserRole: 'Owner',
      activeMembers: [
        {
          ...addedMember,
          userId: firstGroupMemberId.toUpperCase(),
          username: existingSearchResult.username,
          email: existingSearchResult.email,
        },
      ],
    };
    listSource = of([groupSummary]);
    searchFactory = () => of([existingSearchResult, targetSearchResult]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);

    facade.setSearchQuery('member');
    await advanceSearchDebounce();

    expect(facade.searchResults()).toEqual([existingSearchResult, targetSearchResult]);
    expect(facade.eligibleGroupMemberSearchResults()).toEqual([targetSearchResult]);
  });

  it('adds one normalized member, updates selected members from REST, and reloads summaries', async () => {
    const initialSummary: ConversationSummary = {
      ...summaryA,
      type: 'Group',
      title: 'Project team',
      currentUserRole: 'Owner',
    };
    const updatedDetail: ConversationDetail = {
      ...groupDetail,
      activeMembers: [addedMember],
    };
    const updatedSummary: ConversationSummary = {
      ...initialSummary,
      activeMembers: [addedMember],
    };
    listSource = of([initialSummary]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    listSource = of([updatedSummary]);
    addGroupMemberSource = of(updatedDetail);

    await expect(
      facade.addGroupMember(conversationId, ` ${targetUserId.toUpperCase()} `),
    ).resolves.toEqual(updatedDetail);

    expect(conversationsApi.addGroupMember).toHaveBeenCalledOnce();
    expect(conversationsApi.addGroupMember).toHaveBeenCalledWith(conversationId, targetUserId);
    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(2);
    expect(facade.selectedConversation()?.activeMembers).toEqual([addedMember]);
    expect(facade.addingGroupMemberUserId()).toBeNull();
    expect(facade.addGroupMemberError()).toBeNull();
  });

  it('shares the same add-member operation and rejects a conflicting target', async () => {
    const pending = new Subject<ConversationDetail>();
    addGroupMemberSource = pending;

    const first = facade.addGroupMember(conversationId, targetUserId);
    const joined = facade.addGroupMember(conversationId, targetUserId.toUpperCase());

    expect(joined).toBe(first);
    expect(conversationsApi.addGroupMember).toHaveBeenCalledOnce();
    expect(facade.addingGroupMemberUserId()).toBe(targetUserId);
    await expect(
      facade.addGroupMember(conversationId, secondTargetUserId),
    ).rejects.toMatchObject({
      name: 'RangeError',
      message: 'Another group member is already being added.',
    });

    pending.next({ ...groupDetail, activeMembers: [addedMember] });
    pending.complete();
    await expect(Promise.all([first, joined])).resolves.toHaveLength(2);
    expect(facade.addingGroupMemberUserId()).toBeNull();
  });

  it('exposes a safe add-member error and permits retry', async () => {
    const forbidden = new ApiError(
      'Only the owner can add members.',
      403,
      'authorization',
      'Forbidden',
    );
    addGroupMemberSource = throwError(() => forbidden);

    await expect(facade.addGroupMember(conversationId, targetUserId)).rejects.toBe(forbidden);
    expect(facade.addGroupMemberError()).toEqual({
      message: 'Only the owner can add members.',
      category: 'authorization',
      status: 403,
    });
    expect(facade.addingGroupMemberUserId()).toBeNull();

    addGroupMemberSource = of({ ...groupDetail, activeMembers: [addedMember] });
    await expect(facade.addGroupMember(conversationId, targetUserId)).resolves.toMatchObject({
      activeMembers: [addedMember],
    });
    expect(conversationsApi.addGroupMember).toHaveBeenCalledTimes(2);
    expect(facade.addGroupMemberError()).toBeNull();
  });

  it('cancels an in-flight add-member operation safely on logout', async () => {
    let sourceFinalized = false;
    addGroupMemberSource = new Observable<ConversationDetail>(() => () => {
      sourceFinalized = true;
    });
    const result = facade.addGroupMember(conversationId, targetUserId).then(
      () => null,
      (error: unknown) => error,
    );

    currentUserState.set(null);
    TestBed.tick();

    expect(await result).toBeInstanceOf(ConversationOperationCancelledError);
    expect(sourceFinalized).toBe(true);
    expect(facade.addingGroupMemberUserId()).toBeNull();
    expect(facade.addGroupMemberError()).toBeNull();
    expect(conversationsApi.listConversations).not.toHaveBeenCalled();
  });

  it('removes one active member and replaces member state with the REST detail', async () => {
    const initial = groupSummaryWithRole('Owner', [ownerMember, managedMember]);
    const updatedDetail = groupDetailWithRole('Owner', [ownerMember]);
    listSource = of([initial]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    groupDetailSource = of(updatedDetail);
    listSource = of([{ ...initial, activeMembers: [ownerMember] }]);

    await expect(facade.removeGroupMember(conversationId, targetUserId)).resolves.toEqual(updatedDetail);

    expect(conversationsApi.removeGroupMember).toHaveBeenCalledOnce();
    expect(conversationsApi.removeGroupMember).toHaveBeenCalledWith(conversationId, targetUserId);
    expect(conversationsApi.getConversation).toHaveBeenCalledWith(conversationId);
    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(2);
    expect(facade.selectedConversation()?.activeMembers).toEqual([ownerMember]);
    expect(facade.removingUserId()).toBeNull();
  });

  it('renames an owner group, shares identical submits, and reloads REST summaries', async () => {
    const initial = groupSummaryWithRole('Owner', [ownerMember, managedMember]);
    const renamed = { ...groupDetailWithRole('Owner', [ownerMember, managedMember]), title: 'Renamed team' };
    const pending = new Subject<ConversationDetail>();
    listSource = of([initial]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    renameGroupSource = pending;

    const first = facade.renameGroup(conversationId, '  Renamed team  ');
    const joined = facade.renameGroup(conversationId, 'Renamed team');
    expect(joined).toBe(first);
    expect(facade.renameGroupLoading()).toBe(true);
    expect(conversationsApi.updateGroupTitle).toHaveBeenCalledExactlyOnceWith(conversationId, 'Renamed team');
    listSource = of([{ ...initial, title: 'Renamed team' }]);
    pending.next(renamed);
    pending.complete();

    await expect(Promise.all([first, joined])).resolves.toEqual([renamed, renamed]);
    expect(facade.selectedConversation()?.title).toBe('Renamed team');
    expect(facade.renameGroupLoading()).toBe(false);
  });

  it('shares an identical remove operation and rejects a conflicting mutation without another API call', async () => {
    const pending = new Subject<void>();
    listSource = of([groupSummaryWithRole('Owner', [ownerMember, managedMember])]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    removeMemberSource = pending;

    const first = facade.removeGroupMember(conversationId, targetUserId);
    const joined = facade.removeGroupMember(conversationId, targetUserId.toUpperCase());

    expect(joined).toBe(first);
    expect(conversationsApi.removeGroupMember).toHaveBeenCalledOnce();
    await expect(facade.transferGroupOwnership(conversationId, targetUserId)).rejects.toThrow(
      'Another group management operation is in progress.',
    );
    expect(conversationsApi.transferGroupOwnership).not.toHaveBeenCalled();
    pending.next();
    pending.complete();
    await expect(Promise.all([first, joined])).resolves.toHaveLength(2);
  });

  it.each([400, 403, 404, 409])('exposes a safe group-management error for HTTP %s', async (status) => {
    const serverError = new ApiError('The group operation was rejected.', status, 'authorization', 'Rejected');
    listSource = of([groupSummaryWithRole('Owner', [ownerMember, managedMember])]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    removeMemberSource = throwError(() => serverError);

    await expect(facade.removeGroupMember(conversationId, targetUserId)).rejects.toBe(serverError);

    expect(facade.groupManagementError()).toEqual({
      message: 'The group operation was rejected.',
      category: 'authorization',
      status,
    });
    expect(facade.removingUserId()).toBeNull();
  });

  it('transfers ownership using server roles and ordering without optimistic role mutation', async () => {
    const initial = groupSummaryWithRole('Owner', [ownerMember, managedMember]);
    const previousOwner = { ...ownerMember, role: 'Member' as const };
    const newOwner = { ...managedMember, role: 'Owner' as const };
    const serverDetail = groupDetailWithRole('Member', [newOwner, previousOwner]);
    listSource = of([initial]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    groupDetailSource = of(serverDetail);
    listSource = of([{ ...initial, currentUserRole: 'Member', activeMembers: [newOwner, previousOwner] }]);

    await expect(facade.transferGroupOwnership(conversationId, targetUserId)).resolves.toEqual(serverDetail);

    expect(conversationsApi.transferGroupOwnership).toHaveBeenCalledOnce();
    expect(conversationsApi.getConversation).toHaveBeenCalledOnce();
    expect(facade.selectedConversation()?.currentUserRole).toBe('Member');
    expect(facade.selectedConversation()?.activeMembers).toEqual([newOwner, previousOwner]);
  });

  it('lets a member leave only after server success, clears selection, and reloads the list', async () => {
    listSource = of([groupSummaryWithRole('Member', [ownerMember, managedMember])]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    listSource = of([]);

    const first = facade.leaveGroup(conversationId);
    const joined = facade.leaveGroup(conversationId);
    expect(joined).toBe(first);
    await expect(first).resolves.toBeUndefined();

    expect(conversationsApi.leaveGroup).toHaveBeenCalledOnce();
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.conversations()).toEqual([]);
  });

  it('rejects owner leave locally and cancels stale management when selection changes', async () => {
    const pending = new Subject<void>();
    listSource = of([groupSummaryWithRole('Owner', [ownerMember, managedMember])]);
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);

    await expect(facade.leaveGroup(conversationId)).rejects.toThrow(
      'Transfer ownership before leaving the group.',
    );
    expect(conversationsApi.leaveGroup).not.toHaveBeenCalled();

    removeMemberSource = pending;
    const result = facade.removeGroupMember(conversationId, targetUserId);
    facade.setSelectedConversationId(secondConversationId);
    await expect(result).rejects.toBeInstanceOf(ConversationOperationCancelledError);
    expect(facade.removingUserId()).toBeNull();
    expect(conversationsApi.getConversation).not.toHaveBeenCalled();
  });

  it('keeps conversation state when the authenticated user object changes with the same id', async () => {
    facade.loadConversations();
    facade.setSelectedConversationId(conversationId);
    facade.setSearchQuery('target');
    await advanceSearchDebounce();

    currentUserState.set({ ...userA, username: 'user-a-refreshed' });
    TestBed.tick();

    expect(facade.conversations()).toEqual([summaryA]);
    expect(facade.selectedConversationId()).toBe(conversationId);
    expect(facade.searchQuery()).toBe('target');
    expect(facade.searchResults()).toEqual([targetSearchResult]);
  });

  it('does not let the auth effect reset an operation started during a null-to-user transition', () => {
    currentUserState.set(null);
    TestBed.tick();
    const pending = new Subject<readonly ConversationSummary[]>();
    listSource = pending;

    currentUserState.set(userA);
    facade.loadConversations();
    expect(facade.conversationsLoading()).toBe(true);
    TestBed.tick();

    expect(conversationsApi.listConversations).toHaveBeenCalledTimes(1);
    expect(facade.conversationsLoading()).toBe(true);
    pending.next([summaryA]);
    pending.complete();
    expect(facade.conversations()).toEqual([summaryA]);
  });
});

async function advanceSearchDebounce(): Promise<void> {
  await vi.advanceTimersByTimeAsync(275);
}

function groupSummaryWithRole(
  currentUserRole: 'Owner' | 'Member',
  activeMembers: ConversationSummary['activeMembers'],
): ConversationSummary {
  return {
    ...summaryA,
    type: 'Group',
    title: 'Project team',
    currentUserRole,
    activeMembers,
  };
}

function groupDetailWithRole(
  currentUserRole: 'Owner' | 'Member',
  activeMembers: ConversationDetail['activeMembers'],
): ConversationDetail {
  return {
    ...groupDetail,
    currentUserRole,
    activeMembers,
  };
}
