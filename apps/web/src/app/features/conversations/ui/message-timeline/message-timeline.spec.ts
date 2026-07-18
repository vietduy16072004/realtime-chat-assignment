import { TestBed } from '@angular/core/testing';
import { ComponentFixture } from '@angular/core/testing';
import { of } from 'rxjs';

import { MessagesApi } from '../../data-access/messages-api.service';
import { ConversationMessage } from '../../models/message.models';
import { BROWSER_OBJECT_URLS } from '../../presentation/browser-object-urls';
import { MessageTimeline } from './message-timeline';

const currentUserId = '00000000-0000-0000-0000-000000000501';
const otherUserId = '00000000-0000-0000-0000-000000000502';
const conversationId = '00000000-0000-0000-0000-000000000503';

function message(overrides: Partial<ConversationMessage> = {}): ConversationMessage {
  return {
    id: '00000000-0000-0000-0000-000000000504',
    conversationId,
    clientMessageId: '00000000-0000-0000-0000-000000000505',
    type: 'Text',
    sender: { userId: otherUserId, username: 'other-user', email: 'other@example.test' },
    text: 'Hello timeline',
    replyTo: null,
    createdAt: '2026-07-18T10:00:00Z',
    editedAt: null,
    deletedAt: null,
    isDeleted: false,
    receiptSummary: { recipientCount: 1, deliveredCount: 0, readCount: 0 },
    media: null,
    ...overrides,
  };
}

describe('MessageTimeline', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MessageTimeline],
      providers: [
        {
          provide: MessagesApi,
          useValue: {
            loadImageContent: vi.fn(() =>
              of(new Blob([new Uint8Array([1])], { type: 'image/png' })),
            ),
          },
        },
        {
          provide: BROWSER_OBJECT_URLS,
          useValue: { create: vi.fn(() => 'blob:timeline-image'), revoke: vi.fn() },
        },
      ],
    }).compileComponents();
  });

  it('renders no-selection, loading, empty, and load-error states', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Select a conversation');

    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Loading messages');

    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    expect(text(fixture)).toContain('No messages yet');

    fixture.componentRef.setInput('error', {
      message: 'Timeline unavailable.',
      category: 'network',
      status: 0,
    });
    fixture.detectChanges();
    expect(text(fixture)).toContain('Timeline unavailable.');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).toBeTruthy();
  });

  it('renders own and group-peer messages with explicit sender identity', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('currentUserId', currentUserId.toUpperCase());
    fixture.componentRef.setInput('messages', [
      message(),
      message({
        id: '00000000-0000-0000-0000-000000000506',
        sender: { userId: currentUserId, username: 'current-user', email: 'me@example.test' },
        text: 'My reply',
      }),
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(text(fixture)).toContain('other-user');
    expect(text(fixture)).toContain('You');
    expect(text(fixture)).toContain('Hello timeline');
    expect(text(fixture)).toContain('My reply');
    expect(element.querySelectorAll('.timeline__message--own')).toHaveLength(1);
    expect(element.querySelector('.timeline__scroll .timeline__messages')).toBeTruthy();
  });

  it('scrolls to the newest message when the timeline receives a new message', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    const firstMessage = message();
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('messages', [firstMessage]);
    fixture.detectChanges();

    const scrollContainer = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.timeline__scroll',
    );
    expect(scrollContainer).toBeTruthy();
    Object.defineProperty(scrollContainer!, 'scrollHeight', { configurable: true, value: 720 });
    scrollContainer!.scrollTop = 80;

    fixture.componentRef.setInput('messages', [
      firstMessage,
      message({
        id: '00000000-0000-0000-0000-000000000508',
        text: 'Newest message',
        createdAt: '2026-07-18T10:01:00Z',
      }),
    ]);
    fixture.detectChanges();

    expect(scrollContainer!.scrollTop).toBe(720);
  });

  it('preserves the current scroll position when older messages are prepended', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    const newestMessage = message({
      id: '00000000-0000-0000-0000-000000000509',
      createdAt: '2026-07-18T10:01:00Z',
    });
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('messages', [newestMessage]);
    fixture.detectChanges();

    const scrollContainer = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.timeline__scroll',
    );
    expect(scrollContainer).toBeTruthy();
    scrollContainer!.scrollTop = 96;

    fixture.componentRef.setInput('messages', [
      message({
        id: '00000000-0000-0000-0000-000000000510',
        createdAt: '2026-07-18T09:59:00Z',
      }),
      newestMessage,
    ]);
    fixture.detectChanges();

    expect(scrollContainer!.scrollTop).toBe(96);
  });

  it('renders deleted and unknown message types with safe fallbacks', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('messages', [
      message({ isDeleted: true, text: null, deletedAt: '2026-07-18T11:00:00Z' }),
      message({ id: '00000000-0000-0000-0000-000000000507', type: 'FutureType', text: null }),
    ]);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Message deleted');
    expect(text(fixture)).toContain('Unsupported message type');
  });

  it('renders an image message and optional caption without exposing its content URL', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('messages', [
      message({
        type: 'Image',
        text: 'Holiday photo',
        media: {
          id: '00000000-0000-0000-0000-000000000511',
          originalFileName: 'holiday.png',
          contentType: 'image/png',
          sizeBytes: 1,
          width: 1,
          height: 1,
          contentUrl: '/api/media/images/00000000-0000-0000-0000-000000000511/content',
        },
      }),
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-message-image img')?.getAttribute('src')).toContain(
      'blob:timeline-image',
    );
    expect(element.textContent).toContain('Holiday photo');
    expect(element.innerHTML).not.toContain('/api/media/images/');
  });

  it('emits older-page, retry, and reconnect actions from accessible controls', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('hasMore', true);
    fixture.componentRef.setInput('error', {
      message: 'Partial sync failed.',
      category: 'network',
      status: 0,
    });
    fixture.componentRef.setInput('messages', [message()]);
    fixture.componentRef.setInput('connectionState', 'disconnected');
    const older = vi.fn();
    const retry = vi.fn();
    const reconnect = vi.fn();
    fixture.componentInstance.loadOlder.subscribe(older);
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentInstance.retryConnection.subscribe(reconnect);
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    );
    buttons.find((button) => button.textContent?.includes('Load older'))?.click();
    buttons.find((button) => button.textContent?.includes('Retry sync'))?.click();
    buttons.find((button) => button.textContent?.includes('Reconnect'))?.click();
    expect(older).toHaveBeenCalledOnce();
    expect(retry).toHaveBeenCalledOnce();
    expect(reconnect).toHaveBeenCalledOnce();
  });

  it('announces reconnecting without blocking the REST timeline', () => {
    const fixture = TestBed.createComponent(MessageTimeline);
    fixture.componentRef.setInput('activeConversationId', conversationId);
    fixture.componentRef.setInput('messages', [message()]);
    fixture.componentRef.setInput('connectionState', 'reconnecting');
    fixture.detectChanges();
    expect(text(fixture)).toContain('Reconnecting');
    expect(text(fixture)).toContain('Hello timeline');
  });
});

function text(fixture: ComponentFixture<MessageTimeline>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}
