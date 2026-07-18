import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';

import { AuthFacade } from '../../../auth/data-access/auth.facade';
import { ConversationMessagesFacade } from '../../data-access/conversation-messages.facade';
import { ConversationDetail, ConversationSummary } from '../../models/conversation.models';
import { ConversationMessage } from '../../models/message.models';
import { UserSearchResult } from '../../models/user-search.models';
import { RealtimeConnectionState } from '../../realtime/chat-realtime.service';
import {
  ConversationOperationCancelledError,
  ConversationsFacade,
} from '../../data-access/conversations.facade';
import { ConversationWorkspacePage } from './conversation-workspace-page';

const currentUser = {
  id: '00000000-0000-0000-0000-000000000701',
  username: 'workspace-user',
  email: 'workspace@example.test',
  status: 'Active',
  createdAt: '2026-07-18T00:00:00Z',
};

const peer: UserSearchResult = {
  id: '00000000-0000-0000-0000-000000000702',
  username: 'peer-user',
  email: 'peer@example.test',
};

const summary: ConversationSummary = {
  id: '00000000-0000-0000-0000-000000000703',
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T00:00:00Z',
  lastMessageAt: null,
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: peer.id,
      username: peer.username,
      email: peer.email,
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
  ],
  lastMessage: null,
  unreadCount: 0,
};

const detail: ConversationDetail = {
  id: summary.id,
  type: summary.type,
  title: summary.title,
  createdAt: summary.createdAt,
  lastMessageAt: summary.lastMessageAt,
  currentUserRole: summary.currentUserRole,
  activeMembers: summary.activeMembers,
};

const groupDetail: ConversationDetail = {
  ...detail,
  id: '00000000-0000-0000-0000-000000000704',
  type: 'Group',
  title: 'Project team',
  currentUserRole: 'Owner',
};

const groupSummary: ConversationSummary = {
  ...summary,
  id: groupDetail.id,
  type: 'Group',
  title: groupDetail.title,
  currentUserRole: 'Owner',
  activeMembers: [
    {
      userId: currentUser.id,
      username: currentUser.username,
      email: currentUser.email,
      role: 'Owner',
      joinedAt: '2026-07-18T00:00:00Z',
    },
    summary.activeMembers[0],
  ],
};

function createFacadeFake() {
  const conversations = signal<readonly ConversationSummary[]>([]);
  const conversationsLoading = signal(false);
  const conversationsError = signal<ReturnType<ConversationsFacade['conversationsError']>>(null);
  const selectedConversationId = signal<string | null>(null);
  const selectedConversation = signal<ConversationSummary | null>(null);
  const searchQuery = signal('');
  const searchResults = signal<readonly UserSearchResult[]>([]);
  const searching = signal(false);
  const searchError = signal<ReturnType<ConversationsFacade['searchError']>>(null);
  const creatingDirectForUserId = signal<string | null>(null);
  const createDirectError = signal<ReturnType<ConversationsFacade['createDirectError']>>(null);
  const creatingGroup = signal(false);
  const createGroupError = signal<ReturnType<ConversationsFacade['createGroupError']>>(null);

  return {
    conversations,
    conversationsLoading,
    conversationsError,
    selectedConversationId,
    selectedConversation,
    searchQuery,
    searchResults,
    searching,
    searchError,
    creatingDirectForUserId,
    createDirectError,
    creatingGroup,
    createGroupError,
    loadConversations: vi.fn(),
    reloadConversations: vi.fn(),
    clearSearch: vi.fn(() => {
      searchQuery.set('');
      searchResults.set([]);
    }),
    setSearchQuery: vi.fn((query: string) => searchQuery.set(query.trim())),
    setSelectedConversationId: vi.fn((id: string | null) => selectedConversationId.set(id)),
    createDirectConversation: vi.fn(async () => detail),
    createGroupConversation: vi.fn(async () => groupDetail),
  };
}

function createMessagesFacadeFake() {
  const activeConversationId = signal<string | null>(null);
  const messages = signal<readonly ConversationMessage[]>([]);
  const loading = signal(false);
  const loadingOlder = signal(false);
  const sending = signal(false);
  const loadError = signal<ReturnType<ConversationMessagesFacade['loadError']>>(null);
  const sendError = signal<ReturnType<ConversationMessagesFacade['sendError']>>(null);
  const selectedImage = signal<ReturnType<ConversationMessagesFacade['selectedImage']>>(null);
  const imageValidating = signal(false);
  const imageUploading = signal(false);
  const imageSending = signal(false);
  const imageError = signal<ReturnType<ConversationMessagesFacade['imageError']>>(null);
  const hasMore = signal(false);
  const connectionState = signal<RealtimeConnectionState>('connected');

  return {
    activeConversationId,
    messages,
    loading,
    loadingOlder,
    sending,
    loadError,
    sendError,
    selectedImage,
    imageValidating,
    imageUploading,
    imageSending,
    imageError,
    hasMore,
    connectionState,
    setActiveConversationId: vi.fn((id: string | null) => activeConversationId.set(id)),
    retryInitialLoad: vi.fn(),
    loadOlderMessages: vi.fn(),
    sendText: vi.fn(async () => undefined),
    selectImage: vi.fn(async () => undefined),
    removeSelectedImage: vi.fn(() => selectedImage.set(null)),
    sendImage: vi.fn(async () => undefined),
    clearSendError: vi.fn(() => sendError.set(null)),
    clearImageError: vi.fn(() => imageError.set(null)),
    retryConnection: vi.fn(async () => undefined),
  };
}

describe('ConversationWorkspacePage', () => {
  it('loads conversations once and renders the authenticated user', async () => {
    const facade = createFacadeFake();
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(facade.loadConversations).toHaveBeenCalledTimes(1);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('workspace-user');
  });

  it('hydrates canonical selection from the route before loading conversations', async () => {
    const facade = createFacadeFake();
    await configure(facade, undefined, summary.id);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);

    fixture.detectChanges();

    expect(facade.setSelectedConversationId).toHaveBeenCalledWith(summary.id);
    expect(facade.setSelectedConversationId.mock.invocationCallOrder[0]).toBeLessThan(
      facade.loadConversations.mock.invocationCallOrder[0],
    );
    expect(facade.selectedConversationId()).toBe(summary.id);
  });

  it('normalizes route parameter casing and ignores equivalent identity emissions', async () => {
    const facade = createFacadeFake();
    const { setRouteConversationId } = await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    facade.setSelectedConversationId.mockClear();
    const lowercaseId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';

    setRouteConversationId(lowercaseId.toUpperCase());
    setRouteConversationId(lowercaseId);
    setRouteConversationId(null);

    expect(facade.setSelectedConversationId.mock.calls).toEqual([[lowercaseId], [null]]);
    expect(facade.loadConversations).toHaveBeenCalledOnce();
  });

  it('opens and closes search while clearing facade search state', async () => {
    const facade = createFacadeFake();
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();

    fixture.componentInstance.openDirectChatSearch();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-direct-chat-search')).toBeTruthy();
    fixture.componentInstance.closeDirectChatSearch();
    fixture.detectChanges();
    expect(facade.clearSearch).toHaveBeenCalledOnce();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-direct-chat-search')).toBeNull();
  });

  it('moves focus into search and restores it to the opener when search closes', async () => {
    const facade = createFacadeFake();
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const opener = Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('New chat'),
    )!;

    opener.focus();
    opener.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(element.querySelector('#direct-chat-search-input'));

    element.querySelector<HTMLButtonElement>('.direct-search__close')?.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(opener);
    expect(facade.clearSearch).toHaveBeenCalledOnce();
  });

  it('uses one composer mode, focuses the group title, and restores the group opener', async () => {
    const facade = createFacadeFake();
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const opener = Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('New group'),
    )!;

    opener.focus();
    opener.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(fixture.componentInstance.composerMode()).toBe('group');
    expect(element.querySelector('app-group-conversation-composer')).toBeTruthy();
    expect(element.querySelector('app-direct-chat-search')).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('#group-title'));

    fixture.componentInstance.openDirectChatSearch();
    expect(fixture.componentInstance.composerMode()).toBe('group');
    element.querySelector<HTMLButtonElement>('.group-composer__close')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.composerMode()).toBe('none');
    expect(document.activeElement).toBe(opener);
    expect(facade.clearSearch).toHaveBeenCalledOnce();
  });

  it('navigates list selection to its canonical URL and lets the route own selection', async () => {
    const facade = createFacadeFake();
    facade.conversations.set([summary]);
    await configure(facade);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    facade.setSelectedConversationId.mockClear();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.conversation-item')?.click();
    expect(navigate).toHaveBeenCalledWith(['/app', 'conversations', summary.id]);
    expect(facade.setSelectedConversationId).not.toHaveBeenCalled();
  });

  it('renders no-selection, selected, and pending-summary states from facade identity', async () => {
    const facade = createFacadeFake();
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Select a conversation');

    facade.conversationsLoading.set(true);
    facade.selectedConversationId.set(summary.id);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Opening conversation');

    facade.selectedConversation.set(summary);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('peer-user');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Conversation timeline');
    expect((fixture.nativeElement as HTMLElement).querySelector('app-text-message-composer')).toBeTruthy();

    facade.selectedConversation.set(null);
    facade.conversationsLoading.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Conversation unavailable');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('syncing');
  });

  it('closes and clears search after direct-create success', async () => {
    const facade = createFacadeFake();
    const lowercaseConversationId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    facade.createDirectConversation.mockResolvedValue({
      ...detail,
      id: lowercaseConversationId.toUpperCase(),
    });
    facade.searchResults.set([peer]);
    await configure(facade);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openDirectChatSearch();
    fixture.detectChanges();

    await fixture.componentInstance.startDirectChat(peer.id);
    fixture.detectChanges();

    expect(facade.createDirectConversation).toHaveBeenCalledWith(peer.id);
    expect(navigate).toHaveBeenCalledWith([
      '/app',
      'conversations',
      lowercaseConversationId,
    ]);
    expect(facade.clearSearch).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.directChatSearchOpen()).toBe(false);
  });

  it('renders a group summary correctly when hydrated from a canonical deep link', async () => {
    const facade = createFacadeFake();
    facade.conversations.set([groupSummary]);
    facade.selectedConversation.set(groupSummary);
    await configure(facade, undefined, groupSummary.id);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(facade.setSelectedConversationId).toHaveBeenCalledWith(groupSummary.id);
    expect(element.textContent).toContain('Project team');
    expect(element.querySelector('.selection__information-panel')).toBeNull();
    element.querySelector<HTMLButtonElement>('.selection__information-button')?.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('2 members');
    expect(element.textContent).toContain('Your role: Owner');
    expect(element.textContent).not.toContain(groupSummary.id);
  });

  it('navigates to the canonical group URL and closes the composer after create success', async () => {
    const facade = createFacadeFake();
    const lowercaseConversationId = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    facade.createGroupConversation.mockResolvedValue({
      ...groupDetail,
      id: lowercaseConversationId.toUpperCase(),
    });
    await configure(facade);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openGroupConversationComposer();

    await fixture.componentInstance.startGroupConversation({
      title: 'Project team',
      memberUserIds: [peer.id],
    });
    fixture.detectChanges();

    expect(facade.createGroupConversation).toHaveBeenCalledWith('Project team', [peer.id]);
    expect(navigate).toHaveBeenCalledWith([
      '/app',
      'conversations',
      lowercaseConversationId,
    ]);
    expect(facade.clearSearch).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.composerMode()).toBe('none');
  });

  it('keeps group composer open and renders only safe state after create failure', async () => {
    const facade = createFacadeFake();
    facade.createGroupConversation.mockImplementation(async () => {
      facade.createGroupError.set({
        message: 'Unable to create group.',
        category: 'conflict',
        status: 409,
      });
      throw new Error('raw group transport detail');
    });
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openGroupConversationComposer();

    await expect(
      fixture.componentInstance.startGroupConversation({
        title: 'Project team',
        memberUserIds: [peer.id],
      }),
    ).resolves.toBeUndefined();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(fixture.componentInstance.composerMode()).toBe('group');
    expect(text).toContain('Unable to create group.');
    expect(text).not.toContain('raw group transport detail');
  });

  it('handles controlled group-create cancellation without closing or exposing it', async () => {
    const facade = createFacadeFake();
    facade.createGroupConversation.mockRejectedValue(new ConversationOperationCancelledError());
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openGroupConversationComposer();

    await expect(
      fixture.componentInstance.startGroupConversation({
        title: 'Project team',
        memberUserIds: [peer.id],
      }),
    ).resolves.toBeUndefined();
    fixture.detectChanges();

    expect(fixture.componentInstance.composerMode()).toBe('group');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('operation-cancelled');
  });

  it('restores route-owned selection and keeps search open when canonical navigation fails', async () => {
    const facade = createFacadeFake();
    facade.createDirectConversation.mockImplementation(async () => {
      facade.selectedConversationId.set(detail.id);
      return detail;
    });
    await configure(facade);
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(false);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openDirectChatSearch();
    facade.setSelectedConversationId.mockClear();

    await fixture.componentInstance.startDirectChat(peer.id);

    expect(facade.setSelectedConversationId).toHaveBeenCalledWith(null);
    expect(facade.selectedConversationId()).toBeNull();
    expect(facade.clearSearch).not.toHaveBeenCalled();
    expect(fixture.componentInstance.directChatSearchOpen()).toBe(true);
  });

  it('keeps search open for an API failure and shows only facade-safe error state', async () => {
    const facade = createFacadeFake();
    facade.createDirectConversation.mockImplementation(async () => {
      facade.createDirectError.set({ message: 'Unable to start chat.', category: 'conflict', status: 409 });
      throw new Error('raw transport detail');
    });
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openDirectChatSearch();

    await expect(fixture.componentInstance.startDirectChat(peer.id)).resolves.toBeUndefined();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(fixture.componentInstance.directChatSearchOpen()).toBe(true);
    expect(text).toContain('Unable to start chat.');
    expect(text).not.toContain('raw transport detail');
  });

  it('handles controlled cancellation without exposing or rethrowing it', async () => {
    const facade = createFacadeFake();
    facade.createDirectConversation.mockRejectedValue(new ConversationOperationCancelledError());
    await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.openDirectChatSearch();

    await expect(fixture.componentInstance.startDirectChat(peer.id)).resolves.toBeUndefined();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('operation-cancelled');
  });

  it('logs out through AuthFacade and preserves the existing login navigation', async () => {
    const facade = createFacadeFake();
    const { logout } = await configure(facade);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();

    await fixture.componentInstance.logout();
    expect(logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/auth/login');
  });

  it('guards logout and navigation against duplicate submits', async () => {
    const facade = createFacadeFake();
    let resolveLogout!: () => void;
    const logout = vi.fn(() => new Promise<void>((resolve) => (resolveLogout = resolve)));
    await configure(facade, logout);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();

    const first = fixture.componentInstance.logout();
    const duplicate = fixture.componentInstance.logout();
    expect(fixture.componentInstance.logoutInFlight()).toBe(true);
    expect(logout).toHaveBeenCalledOnce();
    resolveLogout();
    await Promise.all([first, duplicate]);

    expect(navigate).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.logoutInFlight()).toBe(false);
  });

  it('clears logout busy state and does not navigate when logout rejects', async () => {
    const facade = createFacadeFake();
    const logout = vi.fn(async () => {
      throw new Error('logout fixture failure');
    });
    await configure(facade, logout);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl');
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();

    await expect(fixture.componentInstance.logout()).rejects.toThrow('logout fixture failure');
    expect(fixture.componentInstance.logoutInFlight()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('synchronizes message identity from route changes and clears an old draft', async () => {
    const facade = createFacadeFake();
    const { messages, setRouteConversationId } = await configure(facade);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.messageDraft.set('old draft');

    setRouteConversationId(summary.id.toUpperCase());

    expect(messages.setActiveConversationId).toHaveBeenLastCalledWith(summary.id);
    expect(fixture.componentInstance.messageDraft()).toBe('');
  });

  it('preserves a draft after send failure and clears it only after server success', async () => {
    const facade = createFacadeFake();
    facade.selectedConversation.set(summary);
    const configured = await configure(facade, undefined, summary.id);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    fixture.componentInstance.messageDraft.set('Keep me');
    configured.messages.sendText.mockRejectedValueOnce(new Error('transport fixture'));

    await fixture.componentInstance.sendTextMessage('Keep me');
    expect(fixture.componentInstance.messageDraft()).toBe('Keep me');

    configured.messages.sendText.mockResolvedValueOnce(undefined);
    await fixture.componentInstance.sendTextMessage('Keep me');
    expect(fixture.componentInstance.messageDraft()).toBe('');
  });

  it('delegates image selection and clears the caption only after image-send success', async () => {
    const facade = createFacadeFake();
    facade.selectedConversation.set(summary);
    const configured = await configure(facade, undefined, summary.id);
    const fixture = TestBed.createComponent(ConversationWorkspacePage);
    fixture.detectChanges();
    const file = new File(['image'], 'photo.png', { type: 'image/png' });

    await fixture.componentInstance.selectImage(file);
    expect(configured.messages.selectImage).toHaveBeenCalledExactlyOnceWith(file);

    fixture.componentInstance.messageDraft.set('Keep caption');
    configured.messages.sendImage.mockRejectedValueOnce(new Error('send fixture'));
    await fixture.componentInstance.sendImageMessage('Keep caption');
    expect(fixture.componentInstance.messageDraft()).toBe('Keep caption');

    configured.messages.sendImage.mockResolvedValueOnce(undefined);
    await fixture.componentInstance.sendImageMessage('Keep caption');
    expect(fixture.componentInstance.messageDraft()).toBe('');
  });
});

async function configure(
  facade: ReturnType<typeof createFacadeFake>,
  logout: (() => Promise<void>) | undefined = vi.fn(async () => undefined),
  initialConversationId: string | null = null,
) {
  const messages = createMessagesFacadeFake();
  const routeParams = new BehaviorSubject(
    convertToParamMap(initialConversationId ? { conversationId: initialConversationId } : {}),
  );
  const route = {
    paramMap: routeParams.asObservable(),
    get snapshot() {
      return { paramMap: routeParams.value };
    },
  };
  const logoutOperation = logout ?? vi.fn(async () => undefined);
  await TestBed.configureTestingModule({
    imports: [ConversationWorkspacePage],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: route },
      { provide: ConversationsFacade, useValue: facade },
      { provide: ConversationMessagesFacade, useValue: messages },
      {
        provide: AuthFacade,
        useValue: {
          currentUser: signal(currentUser),
          isBusy: signal(false),
          logout: logoutOperation,
        },
      },
    ],
  }).compileComponents();
  return {
    logout: logoutOperation,
    messages,
    setRouteConversationId: (conversationId: string | null) =>
      routeParams.next(
        convertToParamMap(conversationId ? { conversationId } : {}),
      ),
  };
}
