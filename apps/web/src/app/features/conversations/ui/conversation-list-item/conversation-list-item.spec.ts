import { TestBed } from '@angular/core/testing';

import { ConversationSummary } from '../../models/conversation.models';
import { ConversationListItem } from './conversation-list-item';

const currentUserId = '00000000-0000-0000-0000-000000000401';
const conversation: ConversationSummary = {
  id: '00000000-0000-0000-0000-000000000402',
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T00:00:00Z',
  lastMessageAt: '2026-07-18T01:00:00Z',
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: '00000000-0000-0000-0000-000000000403',
      username: 'peer-user',
      email: 'peer@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
  ],
  lastMessage: {
    id: '00000000-0000-0000-0000-000000000404',
    senderId: '00000000-0000-0000-0000-000000000403',
    senderUsername: 'peer-user',
    type: 'Text',
    text: 'Hello there',
    createdAt: '2026-07-18T01:00:00Z',
    isDeleted: false,
  },
  unreadCount: 3,
};

describe('ConversationListItem', () => {
  it('renders title, preview, unread label, and selected state', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationListItem] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationListItem);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.componentRef.setInput('selected', true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('peer-user');
    expect(element.textContent).toContain('Hello there');
    expect(element.querySelector('button')?.getAttribute('aria-current')).toBe('true');
    expect(element.querySelector('.conversation-item__unread')?.getAttribute('aria-label')).toBe(
      '3 unread messages',
    );
  });

  it('emits the conversation id from its semantic button', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationListItem] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationListItem);
    fixture.componentRef.setInput('conversation', conversation);
    fixture.componentRef.setInput('currentUserId', currentUserId);
    const selected: string[] = [];
    fixture.componentInstance.selectedConversation.subscribe((id) => selected.push(id));
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    expect(selected).toEqual([conversation.id]);
  });

  it('renders message text as text rather than raw HTML', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationListItem] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationListItem);
    fixture.componentRef.setInput('conversation', {
      ...conversation,
      lastMessage: { ...conversation.lastMessage!, text: '<img src=x onerror=alert(1)>' },
    });
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.conversation-item__preview')?.textContent).toContain('<img');
    expect(element.querySelector('.conversation-item__preview img')).toBeNull();
  });

  it('renders group title, preview, timestamp, and unread state without deriving a member title', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationListItem] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationListItem);
    fixture.componentRef.setInput('conversation', {
      ...conversation,
      type: 'Group',
      title: '  Project team  ',
    });
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.conversation-item__title')?.textContent?.trim()).toBe(
      'Project team',
    );
    expect(element.querySelector('.conversation-item__preview')?.textContent).toContain(
      'Hello there',
    );
    expect(element.querySelector('.conversation-item__time')?.textContent?.trim()).not.toBe('');
    expect(element.querySelector('.conversation-item__unread')?.textContent?.trim()).toBe('3');
    expect(element.querySelector('.conversation-item__title')?.textContent).not.toContain(
      'peer-user',
    );

    fixture.componentRef.setInput('conversation', {
      ...conversation,
      type: 'Group',
      title: '   ',
    });
    fixture.detectChanges();
    expect(element.querySelector('.conversation-item__title')?.textContent?.trim()).toBe(
      'Group conversation',
    );
  });
});

describe('ConversationListItem AI Assistant presentation', () => {
  it('shows an AI indicator only for groups containing an assistant member', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationListItem] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationListItem);
    fixture.componentRef.setInput('currentUserId', currentUserId);
    fixture.componentRef.setInput('conversation', {
      ...conversation,
      type: 'Group',
      title: 'AI team',
      activeMembers: [{ ...conversation.activeMembers[0], isAiAssistant: true }],
    });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label="AI Assistant active"]')).toBeTruthy();

    fixture.componentRef.setInput('conversation', { ...conversation, type: 'Group', title: 'People' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label="AI Assistant active"]')).toBeNull();
  });
});
