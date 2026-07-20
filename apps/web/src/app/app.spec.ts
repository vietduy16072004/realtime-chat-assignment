import { Location, PlatformLocation } from '@angular/common';
import { MockPlatformLocation } from '@angular/common/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { EMPTY, filter, firstValueFrom, take } from 'rxjs';
import { vi } from 'vitest';

import { App } from './app';
import { routes } from './app.routes';
import { AuthSessionService } from './core/auth/auth-session.service';
import { AuthFacade } from './features/auth/data-access/auth.facade';
import { ConversationMessagesFacade } from './features/conversations/data-access/conversation-messages.facade';
import { ConversationsFacade } from './features/conversations/data-access/conversations.facade';

describe('App', () => {
  let conversationsFacade: {
    loadConversations: ReturnType<typeof vi.fn>;
    setSelectedConversationId: ReturnType<typeof vi.fn>;
    [key: string]: unknown;
  };
  let messagesFacade: {
    setActiveConversationId: ReturnType<typeof vi.fn>;
    [key: string]: unknown;
  };
  let authFacade: {
    currentUser: ReturnType<typeof signal>;
    isAuthenticated: ReturnType<typeof signal<boolean>>;
    isBusy: ReturnType<typeof signal<boolean>>;
    logout: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    conversationsFacade = {
      conversations: signal([]),
      conversationsLoading: signal(false),
      conversationsError: signal(null),
      selectedConversationId: signal(null),
      selectedConversation: signal(null),
      searchQuery: signal(''),
      searchResults: signal([]),
      eligibleGroupMemberSearchResults: signal([]),
      searching: signal(false),
      searchError: signal(null),
      creatingDirectForUserId: signal(null),
      createDirectError: signal(null),
      creatingGroup: signal(false),
      createGroupError: signal(null),
      addingGroupMemberUserId: signal(null),
      addGroupMemberError: signal(null),
      removingUserId: signal(null),
      transferTargetUserId: signal(null),
      leaveGroupLoading: signal(false),
      groupManagementError: signal(null),
      renameGroupLoading: signal(false),
      loadConversations: vi.fn(),
      reloadConversations: vi.fn(),
      clearSearch: vi.fn(),
      setSearchQuery: vi.fn(),
      setSelectedConversationId: vi.fn(),
      createDirectConversation: vi.fn(),
      createGroupConversation: vi.fn(),
      addGroupMember: vi.fn(),
      clearAddGroupMemberError: vi.fn(),
      removeGroupMember: vi.fn(),
      transferGroupOwnership: vi.fn(),
      leaveGroup: vi.fn(),
      clearGroupManagementError: vi.fn(),
      renameGroup: vi.fn(),
    };
    messagesFacade = {
      activeConversationId: signal(null),
      messages: signal([]),
      loading: signal(false),
      loadingOlder: signal(false),
      sending: signal(false),
      loadError: signal(null),
      sendError: signal(null),
      hasMore: signal(false),
      connectionState: signal('connected'),
      presenceByUserId: signal({}),
      conversationRemoved: EMPTY,
      setActiveConversationId: vi.fn(),
      retryInitialLoad: vi.fn(),
      loadOlderMessages: vi.fn(),
      sendText: vi.fn(),
      clearSendError: vi.fn(),
      retryConnection: vi.fn(),
    };
    authFacade = {
      currentUser: signal({
        id: '00000000-0000-0000-0000-000000000801',
        username: 'user',
        email: 'user@example.test',
        status: 'Active',
        createdAt: '2026-07-18T00:00:00Z',
      }),
      isAuthenticated: signal(true),
      isBusy: signal(false),
      logout: vi.fn(async () => undefined),
    };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: PlatformLocation, useClass: MockPlatformLocation },
        {
          provide: AuthSessionService,
          useValue: { initialize: vi.fn(async () => undefined), isAuthenticated: signal(true) },
        },
        {
          provide: AuthFacade,
          useValue: authFacade,
        },
        {
          provide: ConversationsFacade,
          useValue: conversationsFacade,
        },
        {
          provide: ConversationMessagesFacade,
          useValue: messagesFacade,
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders the application shell and protected conversation workspace', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/');
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.shell__brand')?.textContent).toContain('Realtime Chat');
    expect(compiled.querySelector('main')).toBeTruthy();
    expect(compiled.querySelector('h1')?.textContent).toContain('Realtime conversations');
  });

  it('signs out from the icon in the global header', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '.shell__header [aria-label="Sign out"]',
    );

    expect(button).toBeTruthy();
    expect(button!.textContent?.trim()).toBe('');
    button!.click();
    await fixture.whenStable();

    expect(authFacade.logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/auth/login');
  });

  it('redirects an unknown route to protected home', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/unknown-route');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/app');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-conversation-workspace-page'),
    ).toBeTruthy();
  });

  it('hydrates a direct canonical URL into workspace selection', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const conversationId = '00000000-0000-0000-0000-000000000901';

    await router.navigateByUrl(`/app/conversations/${conversationId}`);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe(`/app/conversations/${conversationId}`);
    expect(conversationsFacade.setSelectedConversationId).toHaveBeenCalledWith(conversationId);
    expect(messagesFacade.setActiveConversationId).toHaveBeenCalledWith(conversationId);
    expect(conversationsFacade.loadConversations).toHaveBeenCalledOnce();
  });

  it.each(['conversation-123', 'not-a-guid', '00000000-0000-0000-0000-000000000000'])(
    'redirects an invalid conversation route to the unselected workspace: %s',
    async (invalidId) => {
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);

      await router.navigateByUrl(`/app/conversations/${invalidId}`);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(router.url).toBe('/app');
      expect(conversationsFacade.setSelectedConversationId).toHaveBeenLastCalledWith(null);
    },
  );

  it('synchronizes browser back and forward history without recreating the workspace', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    const history = TestBed.inject(PlatformLocation);
    const firstId = 'abcdefab-cdef-abcd-efab-cdefabcdefa1';
    const secondId = 'abcdefab-cdef-abcd-efab-cdefabcdefa2';

    router.initialNavigation();
    await fixture.whenStable();
    await router.navigateByUrl('/app');
    await fixture.whenStable();
    fixture.detectChanges();
    await router.navigateByUrl(`/app/conversations/${firstId}`);
    await router.navigateByUrl(`/app/conversations/${secondId}`);
    expect(history).toBeInstanceOf(MockPlatformLocation);
    expect((history as MockPlatformLocation).url).toBe(`/app/conversations/${secondId}`);
    expect(conversationsFacade.loadConversations).toHaveBeenCalledOnce();
    expect(conversationsFacade.setSelectedConversationId).toHaveBeenLastCalledWith(secondId);

    await navigateHistory(router, () => location.back());
    expect(router.url).toBe(`/app/conversations/${firstId}`);
    expect(conversationsFacade.setSelectedConversationId).toHaveBeenLastCalledWith(firstId);

    await navigateHistory(router, () => location.back());
    expect(router.url).toBe('/app');
    expect(conversationsFacade.setSelectedConversationId).toHaveBeenLastCalledWith(null);

    await navigateHistory(router, () => location.forward());
    expect(router.url).toBe(`/app/conversations/${firstId}`);
    expect(conversationsFacade.setSelectedConversationId).toHaveBeenLastCalledWith(firstId);
    expect(conversationsFacade.loadConversations).toHaveBeenCalledOnce();
  });
});

async function navigateHistory(router: Router, action: () => void): Promise<void> {
  const navigationCompleted = firstValueFrom(
    router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      take(1),
    ),
  );
  action();
  await navigationCompleted;
}
