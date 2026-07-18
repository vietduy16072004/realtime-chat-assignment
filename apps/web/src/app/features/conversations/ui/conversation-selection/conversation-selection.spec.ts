import { TestBed } from '@angular/core/testing';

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
    element.querySelector('button')?.click();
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
    element.querySelector('button')?.click();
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

    element
      .querySelector<HTMLButtonElement>('.selection__information-header button')
      ?.click();
    fixture.detectChanges();
    expect(element.querySelector('.selection__information-panel')).toBeNull();
    expect(informationButton.getAttribute('aria-expanded')).toBe('false');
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

  it('uses singular member count and an explicit fallback when current membership is unavailable', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationSelection] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationSelection);
    fixture.componentRef.setInput('selectedConversationId', groupConversation.id);
    fixture.componentRef.setInput('conversation', {
      ...groupConversation,
      title: '   ',
      activeMembers: [groupConversation.activeMembers[2]],
    });
    fixture.componentRef.setInput(
      'currentUserId',
      '00000000-0000-0000-0000-000000000699',
    );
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
