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
    expect(element.textContent).toContain('peer-user');
    expect(element.textContent).toContain('peer@example.test');
    expect(element.textContent).toContain('Phase 3.5');
    expect(element.querySelector('[data-message]')).toBeNull();
  });
});
