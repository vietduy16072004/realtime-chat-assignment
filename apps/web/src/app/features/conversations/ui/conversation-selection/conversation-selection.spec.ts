import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { ConversationSummary } from '../../models/conversation.models';
import { ConversationSelection } from './conversation-selection';

const conversation: ConversationSummary = {
  id: '00000000-0000-0000-0000-000000000601',
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T00:00:00Z',
  lastMessageAt: null,
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: '00000000-0000-0000-0000-000000000602',
      username: 'peer-user',
      email: 'peer@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
  ],
  lastMessage: null,
  unreadCount: 0,
};

const currentUserId = '00000000-0000-0000-0000-000000000603';
const ownerId = '00000000-0000-0000-0000-000000000604';
const groupConversation: ConversationSummary = {
  ...conversation,
  id: '00000000-0000-0000-0000-000000000605',
  type: 'Group',
  title: '  Project team  ',
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: conversation.activeMembers[0].userId,
      username: 'server-first-member',
      email: 'first@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
    {
      userId: currentUserId,
      username: 'current-user',
      email: 'current@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
    {
      userId: ownerId,
      username: 'group-owner',
      email: 'owner@example.test',
      role: 'Owner',
      joinedAt: '2026-07-18T00:00:00Z',
    },
  ],
};

describe('ConversationSelection', () => {
  it('renders the no-selection state and emits new chat', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    let opens = 0;
    fixture.componentInstance.newChat.subscribe(() => (opens += 1));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Select a conversation');
    element.querySelector('button')?.click();
    expect(opens).toBe(1);
  });

  it('renders a safe pending state when the selected summary is not loaded', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Opening conversation');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('not found');
  });

  it('keeps selected identity through list failure and emits retry', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('error', {
      message: 'List unavailable.',
      category: 'unavailable',
      status: 503,
    });
    let retries = 0;
    fixture.componentInstance.retry.subscribe(() => (retries += 1));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('List unavailable.');
    Array.from(element.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Retry conversations'))
      ?.click();
    expect(retries).toBe(1);
  });

  it('renders unavailable after a successful reload omits the selected summary and permits retry', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    let retries = 0;
    fixture.componentInstance.retry.subscribe(() => (retries += 1));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Conversation unavailable');
    expect(element.textContent).not.toContain('syncing');
    expect(fixture.componentInstance.selectedConversationId).toBe(conversation.id);
    Array.from(element.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Retry conversations'))
      ?.click();
    expect(retries).toBe(1);
  });

  it('renders selected summary metadata and no fake messages', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.componentRef.setInput('currentUserId', 'current-user');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const informationButton = element.querySelector<HTMLButtonElement>(
      '.selection__information-button',
    )!;
    expect(informationButton.getAttribute('aria-expanded')).toBe('false');
    expect(element.textContent).not.toContain('peer@example.test');
    informationButton.click();
    fixture.detectChanges();

    expect(informationButton.getAttribute('aria-expanded')).toBe('true');
    expect(element.textContent).toContain('peer-user');
    expect(element.textContent).toContain('peer@example.test');
    expect(element.textContent).not.toContain('Messaging is coming next');
    expect(element.querySelector('[data-message]')).toBeNull();
    expect(element.querySelector('.selection__group-metadata')).toBeNull();

    element.querySelector<HTMLButtonElement>('.selection__information-header button')?.click();
    fixture.detectChanges();
    expect(element.querySelector('.selection__information-panel')).toBeNull();
    expect(informationButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('moves focus into the information dialog, closes with Escape, and restores focus', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const informationButton = element.querySelector<HTMLButtonElement>(
      '.selection__information-button',
    )!;
    informationButton.focus();
    informationButton.click();
    fixture.detectChanges();
    await Promise.resolve();

    expect(document.activeElement).toBe(
      element.querySelector<HTMLButtonElement>('.selection__information-header button'),
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    await Promise.resolve();

    expect(element.querySelector('.selection__information-panel')).toBeNull();
    expect(document.activeElement).toBe(informationButton);
  });

  it('closes conversation information when canonical selection changes', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.selection__information-button')
      ?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.informationOpen()).toBe(true);

    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.detectChanges();

    expect(fixture.componentInstance.informationOpen()).toBe(false);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.selection__information-panel'),
    ).toBeNull();
  });

  it('keeps realtime recovery in the conversation header', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    let retries = 0;
    fixture.componentInstance.retryConnection.subscribe(() => (retries += 1));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__connection-action')?.click();
    expect(retries).toBe(1);

    fixture.componentRef.setInput('connectionState', 'reconnecting');
    fixture.detectChanges();
    expect(element.textContent).toContain('Reconnecting');
    expect(element.querySelector('.selection__connection-action')).toBeNull();
    expect(element.querySelector('.selection__information-button')).toBeTruthy();
  });

  it('emits mobile back navigation from active and pending conversation states', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    let backEvents = 0;
    fixture.componentInstance.back.subscribe(() => (backEvents += 1));
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.selection__back-button')
      ?.click();
    expect(backEvents).toBe(1);

    fixture.componentRef.setInput('conversation', null);
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.selection__back-button')
      ?.click();
    expect(backEvents).toBe(2);
  });

  it('renders group title, count, current role, and stable display ordering', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    const originalMemberOrder = [...groupConversation.activeMembers];
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', currentUserId.toUpperCase());
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__information-button')?.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Group conversation');
    expect(element.textContent).toContain('Project team');
    expect(element.textContent).toContain('3 members');
    expect(element.textContent).toContain('Your role: Member');
    expect(
      Array.from(element.querySelectorAll('.selection__member-identity strong')).map((node) =>
        node.textContent?.trim(),
      ),
    ).toEqual(['group-owner', 'current-user', 'server-first-member']);
    expect(
      Array.from(element.querySelectorAll('.selection__member-role')).map((node) =>
        node.textContent?.trim(),
      ),
    ).toEqual(['Owner', 'Member', 'Member']);
    expect(groupConversation.activeMembers).toEqual(originalMemberOrder);
    expect(element.textContent).not.toContain(groupConversation.id);
  });

  it('lets only the group owner open member search and forwards add-member commands', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    const candidate = {
      id: '00000000-0000-0000-0000-000000000606',
      username: 'new-member',
      email: 'new-member@example.test',
    };
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', ownerId);
    fixture.componentRef.setInput('memberSearchQuery', 'new-member');
    fixture.componentRef.setInput('memberSearchResults', [candidate]);
    const opened = vi.fn();
    const closed = vi.fn();
    const queryChanged = vi.fn();
    const addMember = vi.fn();
    fixture.componentInstance.addMemberSearchOpened.subscribe(opened);
    fixture.componentInstance.addMemberSearchClosed.subscribe(closed);
    fixture.componentInstance.memberSearchChanged.subscribe(queryChanged);
    fixture.componentInstance.addMember.subscribe(addMember);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__information-button')!.click();
    fixture.detectChanges();
    const openButton = Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Add member',
    )!;
    openButton.click();
    fixture.detectChanges();

    const input = element.querySelector<HTMLInputElement>('#group-member-add-search')!;
    input.value = 'updated search';
    input.dispatchEvent(new Event('input'));
    element.querySelector<HTMLButtonElement>('.member-adder li button')!.click();

    expect(opened).toHaveBeenCalledOnce();
    expect(queryChanged).toHaveBeenCalledWith('updated search');
    expect(addMember).toHaveBeenCalledWith(candidate.id);

    fixture.componentRef.setInput('addingMemberUserId', candidate.id);
    fixture.detectChanges();
    fixture.componentInstance.closeInformation(false);
    expect(fixture.componentInstance.addingMemberOpen()).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
  });

  it('lets the owner rename a group with a trimmed title and exposes member presence safely', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    const renamed = vi.fn();
    fixture.componentInstance.renameGroup.subscribe(renamed);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', ownerId);
    fixture.componentRef.setInput('presenceByUserId', {
      [currentUserId]: { status: 'online', occurredAt: '2026-07-18T10:00:00Z' },
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const informationButton = element.querySelector<HTMLButtonElement>(
      '.selection__information-button',
    );
    expect(informationButton).toBeTruthy();
    informationButton!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const renameButton = findButtonByAccessibleName(element, 'Rename group');
    expect(renameButton).toBeTruthy();
    renameButton!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(findButtonByAccessibleName(element, 'Rename group')).toBeUndefined();
    const input = element.querySelector<HTMLInputElement>('#group-title-rename');
    expect(input).toBeTruthy();
    const renameForm = input!.closest('form');
    expect(renameForm).toBeTruthy();
    expect(renameForm!.querySelector('button[type="button"]')).toBeTruthy();
    expect(renameForm!.querySelector('button[type="submit"]')).toBeTruthy();
    input!.value = '  Renamed team  ';
    input!.dispatchEvent(new Event('input'));
    renameForm!.requestSubmit();
    expect(renamed).toHaveBeenCalledExactlyOnceWith('Renamed team');
    fixture.componentInstance.completeRename();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('Online');
    expect(element.textContent).toContain('Presence unknown');
  });

  it('clears local rename mode when route-owned selection changes during a pending rename', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', ownerId);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const informationButton = element.querySelector<HTMLButtonElement>(
      '.selection__information-button',
    );
    expect(informationButton).toBeTruthy();
    informationButton!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const renameButton = findButtonByAccessibleName(element, 'Rename group');
    expect(renameButton).toBeTruthy();
    renameButton!.click();
    fixture.componentRef.setInput('renameGroupLoading', true);
    fixture.detectChanges();

    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.detectChanges();

    expect(fixture.componentInstance.informationOpen()).toBe(false);
    expect(fixture.componentInstance.renamingOpen()).toBe(false);
    expect(fixture.componentInstance.renameDraft()).toBe('');
  });

  it('does not expose group membership mutation to a non-owner', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__information-button')!.click();
    fixture.detectChanges();

    expect(element.textContent).not.toContain('Add member');
    expect(element.textContent).not.toContain('Remove');
    expect(element.textContent).not.toContain('Transfer');
    expect(findButtonByAccessibleName(element, 'Manage current-user')).toBeUndefined();
    expect(element.textContent).toContain('Leave group');
    expect(element.querySelector('app-group-member-adder')).toBeNull();
  });

  it('shows owner controls only on active Member rows and blocks owner leave', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', ownerId);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__information-button')!.click();
    fixture.detectChanges();

    expect(findButtonByAccessibleName(element, 'Manage group-owner')).toBeUndefined();
    const memberMenu = findButtonByAccessibleName(element, 'Manage current-user');
    expect(memberMenu).toBeTruthy();
    expect(element.querySelector(`[aria-label="Remove current-user"]`)).toBeNull();
    expect(element.querySelector(`[aria-label="Transfer ownership to current-user"]`)).toBeNull();
    memberMenu!.click();
    fixture.detectChanges();
    expect(element.querySelector(`[aria-label="Remove current-user"]`)).toBeTruthy();
    expect(element.querySelector(`[aria-label="Transfer ownership to current-user"]`)).toBeTruthy();
    const leaveButton = Array.from(element.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Leave group',
    );
    expect(leaveButton?.disabled).toBe(true);
    expect(element.textContent).toContain('Transfer ownership before leaving');
  });

  it('opens, cancels, and confirms remove using the exact target id', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    const removed = vi.fn();
    fixture.componentInstance.removeMember.subscribe(removed);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', ownerId);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__information-button')!.click();
    fixture.detectChanges();

    const opener = findButtonByAccessibleName(element, 'Manage current-user')!;
    opener.focus();
    opener.click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('[aria-label="Remove current-user"]')!.click();
    fixture.detectChanges();
    expect(element.querySelector('[role="alertdialog"]')?.textContent).toContain('current-user');
    element.querySelector<HTMLButtonElement>('.confirmation footer button')!.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(removed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);

    opener.click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('[aria-label="Remove current-user"]')!.click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.confirmation__danger')!.click();
    expect(removed).toHaveBeenCalledWith(currentUserId);
  });

  it('confirms transfer and member leave while direct conversations expose neither action', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    const transferred = vi.fn();
    const left = vi.fn();
    fixture.componentInstance.transferOwnership.subscribe(transferred);
    fixture.componentInstance.leaveGroup.subscribe(left);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', groupConversation);
    fixture.componentRef.setInput('currentUserId', ownerId);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.selection__information-button')!.click();
    fixture.detectChanges();
    findButtonByAccessibleName(element, 'Manage current-user')!.click();
    fixture.detectChanges();
    element
      .querySelector<HTMLButtonElement>('[aria-label="Transfer ownership to current-user"]')!
      .click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.confirmation__danger')!.click();
    expect(transferred).toHaveBeenCalledWith(currentUserId);

    fixture.componentInstance.completeManagementOperation();
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.detectChanges();
    Array.from(element.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'Leave group')!
      .click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.confirmation__danger')!.click();
    expect(left).toHaveBeenCalledOnce();

    fixture.componentInstance.completeManagementOperation();
    fixture.componentRef.setInput('selectedConversationId', conversation.id);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.detectChanges();
    expect(element.textContent).not.toContain('Leave group');
    expect(element.textContent).not.toContain('Transfer ownership');
  });

  it('uses singular member count and an explicit fallback when current membership is unavailable', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', {
      ...groupConversation,
      title: '   ',
      activeMembers: [groupConversation.activeMembers[2]],
    });
    fixture.componentRef.setInput('currentUserId', '00000000-0000-0000-0000-000000000699');
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.selection__information-button')
      ?.click();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Group conversation');
    expect(text).toContain('1 member');
    expect(text).not.toContain('1 members');
    expect(text).toContain('Your role is unavailable');
  });
});

describe('ConversationSelection AI Assistant presentation', () => {
  it('shows the active chip, information dialog, robot member badge, and preserved role', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    const assistantConversation: ConversationSummary = {
      ...groupConversation,
      activeMembers: [
        ...groupConversation.activeMembers,
        {
          userId: '00000000-0000-0000-0000-000000000699',
          username: 'ChatGPT Assistant',
          email: 'assistant@example.test',
          role: 'Member',
          joinedAt: '2026-07-20T00:00:00Z',
          isAiAssistant: true,
        },
      ],
    };
    fixture.componentRef.setInput('selectedConversationId', assistantConversation.id);
    fixture.componentRef.setInput('conversation', assistantConversation);
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chip = element.querySelector<HTMLButtonElement>('.selection__ai-chip')!;
    expect(chip.textContent).toContain('AI Assistant active');
    chip.click();
    fixture.detectChanges();
    expect(element.querySelector('.selection__ai-information')?.textContent).toContain(
      'authorized MCP client',
    );

    element.querySelector<HTMLButtonElement>('.selection__information-button')!.click();
    fixture.detectChanges();
    const assistantRow = element.querySelector('[aria-label="AI Assistant: ChatGPT Assistant"]')!;
    expect(assistantRow.textContent).toContain('AI Assistant');
    expect(assistantRow.textContent).toContain('Member');
  });
});

function findButtonByAccessibleName(
  element: HTMLElement,
  accessibleName: string,
): HTMLButtonElement | undefined {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) =>
      button.getAttribute('aria-label') === accessibleName ||
      button.textContent?.trim() === accessibleName,
  );
}
