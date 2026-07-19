import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  catchError,
  debounce,
  defaultIfEmpty,
  EMPTY,
  finalize,
  firstValueFrom,
  Observable,
  of,
  Subject,
  Subscription,
  switchMap,
  takeUntil,
  tap,
  timer,
} from 'rxjs';

import { ApiError, ApiErrorCategory } from '../../../core/http/api-error';
import { AuthFacade } from '../../auth/data-access/auth.facade';
import { normalizeConversationId } from '../models/conversation-id';
import { ConversationDetail, ConversationSummary } from '../models/conversation.models';
import { UserSearchResult } from '../models/user-search.models';
import { ConversationsApi } from './conversations-api.service';
import { UserSearchApi } from './user-search-api.service';

const searchDebounceMilliseconds = 275;
const maximumGroupTitleLength = 200;
const createOperationCancelled = Symbol('create-operation-cancelled');
const managementOperationCancelled = Symbol('management-operation-cancelled');

export type GroupManagementOperationType = 'rename' | 'remove' | 'transfer' | 'leave';

export class ConversationOperationCancelledError extends Error {
  override readonly name = 'ConversationOperationCancelledError';
  readonly code = 'operation-cancelled';

  constructor() {
    super('The conversation operation was cancelled.');
  }
}

export interface ConversationsFeatureError {
  readonly message: string;
  readonly category: ApiErrorCategory;
  readonly status: number | null;
}

export type ConversationSearchStatus = 'idle' | 'pending' | 'success' | 'error';

interface SearchCommand {
  readonly query: string;
  readonly generation: number;
  readonly sessionUserId: string;
}

interface ActiveCreateOperation {
  readonly targetKey: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationDetail>;
}

interface ActiveGroupCreateOperation {
  readonly operationKey: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationDetail>;
}

interface ActiveAddGroupMemberOperation {
  readonly conversationId: string;
  readonly userId: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationDetail>;
}

interface ActiveGroupManagementOperation {
  readonly type: GroupManagementOperationType;
  readonly conversationId: string;
  readonly targetUserId: string | null;
  readonly operationKey: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationDetail | void>;
}

interface NormalizedGroupCreateInput {
  readonly title: string;
  readonly memberUserIds: readonly string[];
  readonly operationKey: string;
}

@Injectable({ providedIn: 'root' })
export class ConversationsFacade {
  private readonly conversationsApi = inject(ConversationsApi);
  private readonly userSearchApi = inject(UserSearchApi);
  private readonly auth = inject(AuthFacade);
  private readonly destroyRef = inject(DestroyRef);

  private readonly conversationsState = signal<readonly ConversationSummary[]>([]);
  private readonly conversationsLoadingState = signal(false);
  private readonly conversationsErrorState = signal<ConversationsFeatureError | null>(null);
  private readonly selectedConversationIdState = signal<string | null>(null);

  private readonly searchQueryState = signal('');
  private readonly searchResultsState = signal<readonly UserSearchResult[]>([]);
  private readonly searchStatusState = signal<ConversationSearchStatus>('idle');
  private readonly searchErrorState = signal<ConversationsFeatureError | null>(null);

  private readonly creatingDirectForUserIdState = signal<string | null>(null);
  private readonly createDirectErrorState = signal<ConversationsFeatureError | null>(null);
  private readonly creatingGroupState = signal(false);
  private readonly createGroupErrorState = signal<ConversationsFeatureError | null>(null);
  private readonly addingGroupMemberUserIdState = signal<string | null>(null);
  private readonly addGroupMemberErrorState = signal<ConversationsFeatureError | null>(null);
  private readonly removingUserIdState = signal<string | null>(null);
  private readonly transferTargetUserIdState = signal<string | null>(null);
  private readonly leaveGroupLoadingState = signal(false);
  private readonly renameGroupLoadingState = signal(false);
  private readonly groupManagementErrorState = signal<ConversationsFeatureError | null>(null);

  private readonly operationCancellation = new Subject<void>();
  private readonly managementCancellation = new Subject<void>();
  private readonly searchCommands = new Subject<SearchCommand | null>();
  private searchPipelineSubscription: Subscription | null = null;
  private listSubscription: Subscription | null = null;
  private activeListToken: object | null = null;
  private activeCreate: ActiveCreateOperation | null = null;
  private activeGroupCreate: ActiveGroupCreateOperation | null = null;
  private activeAddGroupMember: ActiveAddGroupMemberOperation | null = null;
  private activeGroupManagement: ActiveGroupManagementOperation | null = null;
  private searchGeneration = 0;
  private sessionUserId = this.currentAuthUserId();

  readonly conversations = this.conversationsState.asReadonly();
  readonly conversationsLoading = this.conversationsLoadingState.asReadonly();
  readonly conversationsError = this.conversationsErrorState.asReadonly();
  readonly selectedConversationId = this.selectedConversationIdState.asReadonly();
  readonly selectedConversation = computed(() => {
    const selectedId = this.selectedConversationIdState();
    return selectedId === null
      ? null
      : (this.conversationsState().find(
          (conversation) => normalizeConversationId(conversation.id) === selectedId,
        ) ?? null);
  });

  readonly searchQuery = this.searchQueryState.asReadonly();
  readonly searchResults = this.searchResultsState.asReadonly();
  readonly searchStatus = this.searchStatusState.asReadonly();
  readonly searching = computed(() => this.searchStatusState() === 'pending');
  readonly searchError = this.searchErrorState.asReadonly();
  readonly eligibleGroupMemberSearchResults = computed(() => {
    const selectedConversation = this.selectedConversation();
    if (selectedConversation?.type !== 'Group') {
      return [];
    }

    const activeMemberIds = new Set(
      selectedConversation.activeMembers
        .map((member) => normalizeConversationId(member.userId))
        .filter((memberId): memberId is string => memberId !== null),
    );
    return this.searchResultsState().filter((result) => {
      const resultId = normalizeConversationId(result.id);
      return resultId !== null && !activeMemberIds.has(resultId);
    });
  });

  readonly creatingDirectForUserId = this.creatingDirectForUserIdState.asReadonly();
  readonly createDirectError = this.createDirectErrorState.asReadonly();
  readonly creatingGroup = this.creatingGroupState.asReadonly();
  readonly createGroupError = this.createGroupErrorState.asReadonly();
  readonly addingGroupMemberUserId = this.addingGroupMemberUserIdState.asReadonly();
  readonly addGroupMemberError = this.addGroupMemberErrorState.asReadonly();
  readonly removingUserId = this.removingUserIdState.asReadonly();
  readonly transferTargetUserId = this.transferTargetUserIdState.asReadonly();
  readonly leaveGroupLoading = this.leaveGroupLoadingState.asReadonly();
  readonly renameGroupLoading = this.renameGroupLoadingState.asReadonly();
  readonly groupManagementError = this.groupManagementErrorState.asReadonly();

  constructor() {
    this.searchPipelineSubscription = this.searchCommands
      .pipe(
        debounce((command) => (command === null ? of(0) : timer(searchDebounceMilliseconds))),
        switchMap((command) => (command === null ? EMPTY : this.executeSearch(command))),
      )
      .subscribe();

    effect(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      untracked(() => this.synchronizeSession(userId));
    });

    this.destroyRef.onDestroy(() => {
      this.invalidateOperations();
      this.searchCommands.complete();
      this.searchPipelineSubscription?.unsubscribe();
      this.searchPipelineSubscription = null;
      this.operationCancellation.complete();
      this.managementCancellation.complete();
    });
  }

  loadConversations(): void {
    this.startConversationLoad(false);
  }

  reloadConversations(): void {
    this.startConversationLoad(true);
  }

  setSelectedConversationId(conversationId: string | null): void {
    const normalizedId = conversationId === null ? null : normalizeConversationId(conversationId);
    if (normalizedId !== this.selectedConversationIdState()) {
      this.cancelGroupManagement();
    }
    this.selectedConversationIdState.set(normalizedId);
  }

  reset(): void {
    this.invalidateOperations();
    this.clearState();
  }

  setSearchQuery(query: string): void {
    const sessionUserId = this.ensureSessionSynchronized();
    if (sessionUserId === null) {
      return;
    }

    const normalizedQuery = query.trim();
    const isSameQuery = normalizedQuery === this.searchQueryState();
    if (isSameQuery && this.searchStatusState() !== 'error') {
      return;
    }

    this.searchGeneration += 1;
    this.searchCommands.next(null);
    this.searchQueryState.set(normalizedQuery);
    this.searchResultsState.set([]);
    this.searchErrorState.set(null);

    if (normalizedQuery.length < 2) {
      this.searchStatusState.set('idle');
      return;
    }

    this.searchStatusState.set('pending');
    this.searchCommands.next({
      query: normalizedQuery,
      generation: this.searchGeneration,
      sessionUserId,
    });
  }

  clearSearch(): void {
    this.searchGeneration += 1;
    this.searchCommands.next(null);
    this.searchQueryState.set('');
    this.searchResultsState.set([]);
    this.searchStatusState.set('idle');
    this.searchErrorState.set(null);
  }

  createDirectConversation(otherUserId: string): Promise<ConversationDetail> {
    const sessionUserId = this.ensureSessionSynchronized();
    if (sessionUserId === null) {
      return Promise.reject(new RangeError('An authenticated session is required.'));
    }

    const normalizedTargetId = otherUserId.trim();
    const targetKey = normalizedTargetId.toLowerCase();
    if (this.activeCreate) {
      return this.activeCreate.targetKey === targetKey
        ? this.activeCreate.result
        : Promise.reject(new RangeError('Another direct conversation is already being created.'));
    }

    const token = {};
    this.creatingDirectForUserIdState.set(normalizedTargetId);
    this.createDirectErrorState.set(null);

    const result = firstValueFrom(
      this.conversationsApi
        .createDirectConversation(normalizedTargetId)
        .pipe(
          takeUntil(this.operationCancellation),
          defaultIfEmpty(createOperationCancelled),
        ),
    )
      .then((outcome) => {
        if (outcome === createOperationCancelled) {
          throw new ConversationOperationCancelledError();
        }

        const conversation = outcome;
        if (this.isCreateCurrent(token, sessionUserId)) {
          this.setSelectedConversationId(conversation.id);
          this.reloadConversations();
        }
        return conversation;
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof ConversationOperationCancelledError) &&
          this.isCreateCurrent(token, sessionUserId)
        ) {
          this.createDirectErrorState.set(
            toFeatureError(error, 'The direct conversation could not be created.'),
          );
        }
        throw error;
      })
      .finally(() => {
        if (this.isCreateCurrent(token, sessionUserId)) {
          this.activeCreate = null;
          this.creatingDirectForUserIdState.set(null);
        }
      });

    this.activeCreate = { targetKey, sessionUserId, token, result };
    return result;
  }

  createGroupConversation(
    title: string,
    memberUserIds: readonly string[],
  ): Promise<ConversationDetail> {
    const sessionUserId = this.ensureSessionSynchronized();
    if (sessionUserId === null) {
      return this.rejectGroupCreateValidation('An authenticated session is required.');
    }

    const normalizedInput = normalizeGroupCreateInput(title, memberUserIds, sessionUserId);
    if (normalizedInput instanceof RangeError) {
      return this.rejectGroupCreateValidation(normalizedInput.message);
    }

    if (this.activeGroupCreate) {
      return this.activeGroupCreate.operationKey === normalizedInput.operationKey
        ? this.activeGroupCreate.result
        : Promise.reject(new RangeError('Another group conversation is already being created.'));
    }

    const token = {};
    this.creatingGroupState.set(true);
    this.createGroupErrorState.set(null);

    const result = firstValueFrom(
      this.conversationsApi
        .createGroupConversation(normalizedInput.title, normalizedInput.memberUserIds)
        .pipe(
          takeUntil(this.operationCancellation),
          defaultIfEmpty(createOperationCancelled),
        ),
    )
      .then((outcome) => {
        if (outcome === createOperationCancelled) {
          throw new ConversationOperationCancelledError();
        }

        const conversation = outcome;
        if (this.isGroupCreateCurrent(token, sessionUserId)) {
          this.setSelectedConversationId(conversation.id);
          this.reloadConversations();
        }
        return conversation;
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof ConversationOperationCancelledError) &&
          this.isGroupCreateCurrent(token, sessionUserId)
        ) {
          this.createGroupErrorState.set(
            toFeatureError(error, 'The group conversation could not be created.'),
          );
        }
        throw error;
      })
      .finally(() => {
        if (this.isGroupCreateCurrent(token, sessionUserId)) {
          this.activeGroupCreate = null;
          this.creatingGroupState.set(false);
        }
      });

    this.activeGroupCreate = {
      operationKey: normalizedInput.operationKey,
      sessionUserId,
      token,
      result,
    };
    return result;
  }

  addGroupMember(conversationId: string, userId: string): Promise<ConversationDetail> {
    const sessionUserId = this.ensureSessionSynchronized();
    if (sessionUserId === null) {
      return this.rejectAddGroupMemberValidation('An authenticated session is required.');
    }
    if (this.activeGroupManagement) {
      return Promise.reject(new RangeError('Another group management operation is in progress.'));
    }

    const normalizedConversationId = normalizeConversationId(conversationId);
    if (normalizedConversationId === null) {
      return this.rejectAddGroupMemberValidation('A valid conversation id is required.');
    }

    const normalizedUserId = normalizeConversationId(userId);
    if (normalizedUserId === null) {
      return this.rejectAddGroupMemberValidation('A valid user id is required.');
    }
    if (normalizedUserId === normalizeConversationId(sessionUserId)) {
      return this.rejectAddGroupMemberValidation('The owner is already an active member.');
    }

    if (this.activeAddGroupMember) {
      return this.activeAddGroupMember.conversationId === normalizedConversationId &&
        this.activeAddGroupMember.userId === normalizedUserId
        ? this.activeAddGroupMember.result
        : Promise.reject(new RangeError('Another group member is already being added.'));
    }

    const selectedConversation = this.selectedConversation();
    if (
      normalizeConversationId(selectedConversation?.id ?? '') === normalizedConversationId &&
      selectedConversation?.activeMembers.some(
        (member) => normalizeConversationId(member.userId) === normalizedUserId,
      )
    ) {
      return this.rejectAddGroupMemberValidation('This user is already an active member.');
    }

    const token = {};
    this.addingGroupMemberUserIdState.set(normalizedUserId);
    this.addGroupMemberErrorState.set(null);

    const result = firstValueFrom(
      this.conversationsApi
        .addGroupMember(normalizedConversationId, normalizedUserId)
        .pipe(
          takeUntil(this.operationCancellation),
          defaultIfEmpty(createOperationCancelled),
        ),
    )
      .then((outcome) => {
        if (outcome === createOperationCancelled) {
          throw new ConversationOperationCancelledError();
        }

        const conversation = outcome;
        if (this.isAddGroupMemberCurrent(token, sessionUserId)) {
          this.applyConversationDetail(conversation);
          this.reloadConversations();
        }
        return conversation;
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof ConversationOperationCancelledError) &&
          this.isAddGroupMemberCurrent(token, sessionUserId)
        ) {
          this.addGroupMemberErrorState.set(
            toFeatureError(error, 'The group member could not be added.'),
          );
        }
        throw error;
      })
      .finally(() => {
        if (this.isAddGroupMemberCurrent(token, sessionUserId)) {
          this.activeAddGroupMember = null;
          this.addingGroupMemberUserIdState.set(null);
        }
      });

    this.activeAddGroupMember = {
      conversationId: normalizedConversationId,
      userId: normalizedUserId,
      sessionUserId,
      token,
      result,
    };
    return result;
  }

  clearAddGroupMemberError(): void {
    if (this.activeAddGroupMember === null) {
      this.addGroupMemberErrorState.set(null);
    }
  }

  removeGroupMember(conversationId: string, userId: string): Promise<ConversationDetail> {
    const validation = this.validateGroupManagementTarget(conversationId, userId, true);
    if (validation instanceof RangeError) {
      return this.rejectGroupManagementValidation(validation.message);
    }
    return this.startGroupManagement(
      'remove',
      validation.conversationId,
      validation.userId,
      validation.userId,
      () => this.conversationsApi.removeGroupMember(validation.conversationId, validation.userId),
      true,
    ) as Promise<ConversationDetail>;
  }

  transferGroupOwnership(conversationId: string, userId: string): Promise<ConversationDetail> {
    const validation = this.validateGroupManagementTarget(conversationId, userId, true);
    if (validation instanceof RangeError) {
      return this.rejectGroupManagementValidation(validation.message);
    }
    return this.startGroupManagement(
      'transfer',
      validation.conversationId,
      validation.userId,
      validation.userId,
      () => this.conversationsApi.transferGroupOwnership(validation.conversationId, validation.userId),
      true,
    ) as Promise<ConversationDetail>;
  }

  leaveGroup(conversationId: string): Promise<void> {
    const sessionUserId = this.ensureSessionSynchronized();
    const normalizedId = normalizeConversationId(conversationId);
    const conversation = this.selectedConversation();
    if (!sessionUserId || !normalizedId || normalizeConversationId(conversation?.id ?? '') !== normalizedId) {
      return this.rejectGroupManagementValidation('A current group conversation is required.');
    }
    if (conversation?.type !== 'Group') {
      return this.rejectGroupManagementValidation('This operation is only valid for group conversations.');
    }
    if (conversation.currentUserRole === 'Owner') {
      return this.rejectGroupManagementValidation('Transfer ownership before leaving the group.');
    }

    return this.startGroupManagement(
      'leave', normalizedId, null, 'leave', () => this.conversationsApi.leaveGroup(normalizedId), false,
    ) as Promise<void>;
  }

  renameGroup(conversationId: string, title: string): Promise<ConversationDetail> {
    const sessionUserId = this.ensureSessionSynchronized();
    const normalizedId = normalizeConversationId(conversationId);
    const normalizedTitle = title.trim();
    const conversation = this.selectedConversation();
    if (!sessionUserId || !normalizedId || normalizeConversationId(conversation?.id ?? '') !== normalizedId) {
      return this.rejectGroupManagementValidation('A current group conversation is required.');
    }
    if (conversation?.type !== 'Group' || conversation.currentUserRole !== 'Owner') {
      return this.rejectGroupManagementValidation('Only the group owner can rename this conversation.');
    }
    if (!normalizedTitle || normalizedTitle.length > maximumGroupTitleLength) {
      return this.rejectGroupManagementValidation(
        'A group title containing at most 200 characters is required.',
      );
    }

    return this.startGroupManagement(
      'rename',
      normalizedId,
      null,
      normalizedTitle,
      () => this.conversationsApi.updateGroupTitle(normalizedId, normalizedTitle),
      false,
    ) as Promise<ConversationDetail>;
  }

  clearGroupManagementError(): void {
    if (this.activeGroupManagement === null) {
      this.groupManagementErrorState.set(null);
    }
  }

  private startGroupManagement(
    type: GroupManagementOperationType,
    conversationId: string,
    targetUserId: string | null,
    operationKey: string,
    mutationFactory: () => Observable<void | ConversationDetail>,
    reloadDetail: boolean,
  ): Promise<ConversationDetail | void> {
    const sessionUserId = this.ensureSessionSynchronized();
    if (sessionUserId === null) {
      return this.rejectGroupManagementValidation('An authenticated session is required.');
    }
    if (this.activeGroupManagement) {
      const active = this.activeGroupManagement;
      return active.type === type && active.conversationId === conversationId &&
        active.targetUserId === targetUserId && active.operationKey === operationKey
        ? active.result
        : Promise.reject(new RangeError('Another group management operation is in progress.'));
    }
    if (this.activeAddGroupMember) {
      return Promise.reject(new RangeError('Another group member operation is in progress.'));
    }

    const token = {};
    this.groupManagementErrorState.set(null);
    if (type === 'remove') this.removingUserIdState.set(targetUserId);
    if (type === 'transfer') this.transferTargetUserIdState.set(targetUserId);
    if (type === 'leave') this.leaveGroupLoadingState.set(true);
    if (type === 'rename') this.renameGroupLoadingState.set(true);

    const result = (async () => {
      const mutationResult = await firstValueFrom(mutationFactory().pipe(
        takeUntil(this.operationCancellation),
        takeUntil(this.managementCancellation),
        defaultIfEmpty(managementOperationCancelled),
      ));
      if (mutationResult === managementOperationCancelled) {
        throw new ConversationOperationCancelledError();
      }

      let detail: ConversationDetail | null = mutationResult ?? null;
      if (reloadDetail) {
        const detailResult = await firstValueFrom(this.conversationsApi.getConversation(conversationId).pipe(
          takeUntil(this.operationCancellation),
          takeUntil(this.managementCancellation),
          defaultIfEmpty(managementOperationCancelled),
        ));
        if (detailResult === managementOperationCancelled) {
          throw new ConversationOperationCancelledError();
        }
        detail = detailResult;
      }

      if (this.isGroupManagementCurrent(token, sessionUserId, conversationId)) {
        if (detail) this.applyConversationDetail(detail);
        if (type === 'leave') this.selectedConversationIdState.set(null);
        this.reloadConversations();
      }
      return type === 'leave' ? undefined : (detail as ConversationDetail);
    })()
      .catch((error: unknown) => {
        if (!(error instanceof ConversationOperationCancelledError) &&
          this.isGroupManagementCurrent(token, sessionUserId, conversationId)) {
          this.groupManagementErrorState.set(
            toFeatureError(error, 'The group operation could not be completed.'),
          );
        }
        throw error;
      })
      .finally(() => {
        if (this.isGroupManagementCurrent(token, sessionUserId, conversationId)) {
          this.activeGroupManagement = null;
          this.clearGroupManagementLoading();
        }
      });

    this.activeGroupManagement = {
      type,
      conversationId,
      targetUserId,
      operationKey,
      sessionUserId,
      token,
      result,
    };
    return result;
  }

  private validateGroupManagementTarget(
    conversationId: string,
    userId: string,
    ownerRequired: boolean,
  ): { conversationId: string; userId: string } | RangeError {
    const normalizedConversationId = normalizeConversationId(conversationId);
    const normalizedUserId = normalizeConversationId(userId);
    const conversation = this.selectedConversation();
    if (!normalizedConversationId || !normalizedUserId ||
      normalizeConversationId(conversation?.id ?? '') !== normalizedConversationId) {
      return new RangeError('A current group conversation and valid member are required.');
    }
    if (conversation?.type !== 'Group' || (ownerRequired && conversation.currentUserRole !== 'Owner')) {
      return new RangeError('Only the group owner can perform this operation.');
    }
    const target = conversation.activeMembers.find(
      (member) => normalizeConversationId(member.userId) === normalizedUserId,
    );
    if (!target || target.role !== 'Member') {
      return new RangeError('The target must be an active group member.');
    }
    return { conversationId: normalizedConversationId, userId: normalizedUserId };
  }

  private isGroupManagementCurrent(token: object, sessionUserId: string, conversationId: string): boolean {
    return this.activeGroupManagement?.token === token &&
      this.selectedConversationIdState() === conversationId && this.isSessionCurrent(sessionUserId);
  }

  private rejectGroupManagementValidation(message: string): Promise<never> {
    const error = new RangeError(message);
    if (this.activeGroupManagement === null) {
      this.groupManagementErrorState.set(toFeatureError(error, message));
    }
    return Promise.reject(error);
  }

  private cancelGroupManagement(): void {
    if (this.activeGroupManagement) this.managementCancellation.next();
    this.activeGroupManagement = null;
    this.clearGroupManagementLoading();
    this.groupManagementErrorState.set(null);
  }

  private clearGroupManagementLoading(): void {
    this.removingUserIdState.set(null);
    this.transferTargetUserIdState.set(null);
    this.leaveGroupLoadingState.set(false);
    this.renameGroupLoadingState.set(false);
  }

  private startConversationLoad(forceReload: boolean): void {
    const sessionUserId = this.ensureSessionSynchronized();
    if (sessionUserId === null) {
      return;
    }

    if (this.activeListToken !== null) {
      if (!forceReload) {
        return;
      }
      this.cancelConversationLoad();
    }

    const token = {};
    this.activeListToken = token;
    this.conversationsLoadingState.set(true);
    this.conversationsErrorState.set(null);

    const subscription = this.conversationsApi
      .listConversations()
      .pipe(
        takeUntil(this.operationCancellation),
        finalize(() => {
          if (this.isListCurrent(token, sessionUserId)) {
            this.activeListToken = null;
            this.listSubscription = null;
            this.conversationsLoadingState.set(false);
          }
        }),
      )
      .subscribe({
        next: (conversations) => {
          if (this.isListCurrent(token, sessionUserId)) {
            this.conversationsState.set(conversations);
          }
        },
        error: (error: unknown) => {
          if (this.isListCurrent(token, sessionUserId)) {
            this.conversationsErrorState.set(
              toFeatureError(error, 'Conversations could not be loaded.'),
            );
          }
        },
      });

    if (this.activeListToken === token && !subscription.closed) {
      this.listSubscription = subscription;
    }
  }

  private executeSearch(command: SearchCommand): Observable<readonly UserSearchResult[]> {
    if (!this.isSearchCurrent(command)) {
      return EMPTY;
    }

    return this.userSearchApi.searchUsers(command.query).pipe(
      takeUntil(this.operationCancellation),
      tap({
        next: (results) => {
          if (this.isSearchCurrent(command)) {
            this.searchResultsState.set(
              results.filter((result) => result.id !== command.sessionUserId),
            );
          }
        },
        complete: () => {
          if (this.isSearchCurrent(command)) {
            this.searchStatusState.set('success');
          }
        },
      }),
      catchError((error: unknown) => {
        if (this.isSearchCurrent(command)) {
          this.searchResultsState.set([]);
          this.searchErrorState.set(toFeatureError(error, 'Users could not be searched.'));
          this.searchStatusState.set('error');
        }
        return EMPTY;
      }),
    );
  }

  private synchronizeSession(userId: string | null): void {
    if (userId === this.sessionUserId) {
      return;
    }

    this.sessionUserId = userId;
    this.reset();
  }

  private ensureSessionSynchronized(): string | null {
    const userId = this.currentAuthUserId();
    this.synchronizeSession(userId);
    return userId;
  }

  private currentAuthUserId(): string | null {
    return this.auth.currentUser()?.id ?? null;
  }

  private isSessionCurrent(sessionUserId: string): boolean {
    return this.sessionUserId === sessionUserId && this.currentAuthUserId() === sessionUserId;
  }

  private isListCurrent(token: object, sessionUserId: string): boolean {
    return this.activeListToken === token && this.isSessionCurrent(sessionUserId);
  }

  private isSearchCurrent(command: SearchCommand): boolean {
    return (
      command.generation === this.searchGeneration &&
      this.searchQueryState() === command.query &&
      this.isSessionCurrent(command.sessionUserId)
    );
  }

  private isCreateCurrent(token: object, sessionUserId: string): boolean {
    return this.activeCreate?.token === token && this.isSessionCurrent(sessionUserId);
  }

  private isGroupCreateCurrent(token: object, sessionUserId: string): boolean {
    return this.activeGroupCreate?.token === token && this.isSessionCurrent(sessionUserId);
  }

  private isAddGroupMemberCurrent(token: object, sessionUserId: string): boolean {
    return this.activeAddGroupMember?.token === token && this.isSessionCurrent(sessionUserId);
  }

  private rejectGroupCreateValidation(message: string): Promise<never> {
    const error = new RangeError(message);
    if (this.activeGroupCreate === null) {
      this.createGroupErrorState.set(toFeatureError(error, message));
    }
    return Promise.reject(error);
  }

  private rejectAddGroupMemberValidation(message: string): Promise<never> {
    const error = new RangeError(message);
    if (this.activeAddGroupMember === null) {
      this.addGroupMemberErrorState.set(toFeatureError(error, message));
    }
    return Promise.reject(error);
  }

  private applyConversationDetail(detail: ConversationDetail): void {
    const detailId = normalizeConversationId(detail.id);
    if (detailId === null) {
      return;
    }

    this.conversationsState.update((conversations) =>
      conversations.map((conversation) =>
        normalizeConversationId(conversation.id) === detailId
          ? {
              ...conversation,
              type: detail.type,
              title: detail.title,
              createdAt: detail.createdAt,
              lastMessageAt: detail.lastMessageAt,
              currentUserRole: detail.currentUserRole,
              activeMembers: detail.activeMembers,
            }
          : conversation,
      ),
    );
  }

  private cancelConversationLoad(): void {
    const subscription = this.listSubscription;
    this.activeListToken = null;
    this.listSubscription = null;
    subscription?.unsubscribe();
    this.conversationsLoadingState.set(false);
  }

  private invalidateOperations(): void {
    this.operationCancellation.next();
    this.cancelConversationLoad();
    this.searchGeneration += 1;
    this.searchCommands.next(null);
    this.activeCreate = null;
    this.activeGroupCreate = null;
    this.activeAddGroupMember = null;
    this.activeGroupManagement = null;
    this.clearGroupManagementLoading();
  }

  private clearState(): void {
    this.conversationsState.set([]);
    this.conversationsLoadingState.set(false);
    this.conversationsErrorState.set(null);
    this.selectedConversationIdState.set(null);
    this.searchQueryState.set('');
    this.searchResultsState.set([]);
    this.searchStatusState.set('idle');
    this.searchErrorState.set(null);
    this.creatingDirectForUserIdState.set(null);
    this.createDirectErrorState.set(null);
    this.creatingGroupState.set(false);
    this.createGroupErrorState.set(null);
    this.addingGroupMemberUserIdState.set(null);
    this.addGroupMemberErrorState.set(null);
    this.removingUserIdState.set(null);
    this.transferTargetUserIdState.set(null);
    this.leaveGroupLoadingState.set(false);
    this.renameGroupLoadingState.set(false);
    this.groupManagementErrorState.set(null);
  }
}

function normalizeGroupCreateInput(
  title: string,
  memberUserIds: readonly string[],
  creatorUserId: string,
): NormalizedGroupCreateInput | RangeError {
  const normalizedTitle = title.trim();
  if (!normalizedTitle || normalizedTitle.length > maximumGroupTitleLength) {
    return new RangeError('A group title containing at most 200 characters is required.');
  }

  const normalizedCreatorId = normalizeConversationId(creatorUserId);
  if (normalizedCreatorId === null) {
    return new RangeError('The authenticated user id is invalid.');
  }

  const normalizedMemberIds: string[] = [];
  const uniqueMemberIds = new Set<string>();
  for (const memberUserId of memberUserIds) {
    const normalizedMemberId = normalizeConversationId(memberUserId);
    if (normalizedMemberId === null) {
      return new RangeError('Every group member must have a valid user id.');
    }
    if (normalizedMemberId === normalizedCreatorId || uniqueMemberIds.has(normalizedMemberId)) {
      continue;
    }

    uniqueMemberIds.add(normalizedMemberId);
    normalizedMemberIds.push(normalizedMemberId);
  }

  if (normalizedMemberIds.length === 0) {
    return new RangeError('At least one group member besides the creator is required.');
  }

  return {
    title: normalizedTitle,
    memberUserIds: normalizedMemberIds,
    operationKey: JSON.stringify([normalizedTitle, [...normalizedMemberIds].sort()]),
  };
}

function toFeatureError(error: unknown, fallbackMessage: string): ConversationsFeatureError {
  if (error instanceof ApiError) {
    return { message: error.message, category: error.category, status: error.status };
  }

  if (error instanceof RangeError) {
    return { message: error.message, category: 'validation', status: null };
  }

  return { message: fallbackMessage, category: 'unexpected', status: null };
}
