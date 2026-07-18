import { TestBed } from '@angular/core/testing';

import { ConversationSummary } from '../../models/conversation.models';
import { ConversationList } from './conversation-list';

const conversation = (id: string, username: string): ConversationSummary => ({
  id,
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T00:00:00Z',
  lastMessageAt: null,
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: `${id.slice(0, -1)}9`,
      username,
      email: `${username}@example.test`,
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
  ],
  lastMessage: null,
  unreadCount: 0,
});

describe('ConversationList', () => {
  it('renders a clear loading state without an endless error spinner', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationList] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationList);
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading conversations');
  });

  it('renders an empty-state CTA that emits new chat', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationList] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationList);
    const events: void[] = [];
    fixture.componentInstance.newChat.subscribe(() => events.push(undefined));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('No conversations yet');
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Start a direct chat'),
    )?.click();
    expect(events).toHaveLength(1);
  });

  it('emits new-group actions from the header and empty state', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationList] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationList);
    let events = 0;
    fixture.componentInstance.newGroup.subscribe(() => (events += 1));
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    );
    buttons.find((button) => button.textContent?.includes('New group'))?.click();
    buttons.find((button) => button.textContent?.includes('Create a group'))?.click();
    expect(events).toBe(2);
  });

  it('renders a safe error and emits retry', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationList] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationList);
    fixture.componentRef.setInput('error', {
      message: 'Conversations are unavailable.',
      category: 'unavailable',
      status: 503,
    });
    let retries = 0;
    fixture.componentInstance.retry.subscribe(() => (retries += 1));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Conversations are unavailable.');
    Array.from(element.querySelectorAll('button')).find((button) => button.textContent === 'Retry')?.click();
    expect(retries).toBe(1);
  });

  it('preserves server order and emits selected conversation ids', async () => {
    await TestBed.configureTestingModule({ imports: [ConversationList] }).compileComponents();
    const fixture = TestBed.createComponent(ConversationList);
    const first = conversation('00000000-0000-0000-0000-000000000411', 'first');
    const second = conversation('00000000-0000-0000-0000-000000000412', 'second');
    fixture.componentRef.setInput('conversations', [second, first]);
    fixture.componentRef.setInput('currentUserId', 'current-user');
    fixture.componentRef.setInput('selectedConversationId', second.id);
    const selected: string[] = [];
    fixture.componentInstance.selectedConversation.subscribe((id) => selected.push(id));
    fixture.detectChanges();

    const items = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.conversation-item__title'),
    ).map((item) => item.textContent?.trim());
    expect(items).toEqual(['second', 'first']);
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.conversation-item')[1].click();
    expect(selected).toEqual([first.id]);
  });
});
