import { TestBed } from '@angular/core/testing';

import { SelectedImageAttachment } from '../../data-access/conversation-messages.facade';
import { TextMessageComposer } from './text-message-composer';
import { ConversationMessage } from '../../models/message.models';

const selectedImage: SelectedImageAttachment = {
  file: new File(['image'], 'photo.png', { type: 'image/png' }),
  previewUrl: 'blob:preview',
  uploadedAsset: null,
  clientMessageId: null,
};

describe('TextMessageComposer', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TextMessageComposer] }).compileComponents();
  });

  it('opens the AI image flow without submitting the message form', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const requested = vi.fn();
    fixture.componentInstance.aiImageRequested.subscribe(requested);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[aria-label="Generate an AI image"]',
    )!;
    button.click();
    expect(requested).toHaveBeenCalledOnce();
  });

  it('uses a typed textarea handler and emits a valid trimmed submission', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const drafts: string[] = [];
    const submissions: string[] = [];
    fixture.componentInstance.draftChanged.subscribe((value) => drafts.push(value));
    fixture.componentInstance.submitted.subscribe((value) => submissions.push(value));
    fixture.detectChanges();

    const textarea = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      '#text-message-draft',
    )!;
    textarea.value = '  Hello  ';
    textarea.dispatchEvent(new Event('input'));
    fixture.componentRef.setInput('draft', drafts[0]);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLFormElement>('form')?.requestSubmit();

    expect(drafts).toEqual(['  Hello  ']);
    expect(submissions).toEqual(['Hello']);
    expect(textarea.getAttribute('aria-describedby')).toBe('text-message-hint');
  });

  it.each(['', '   ', '\n\t'])('blocks whitespace-only draft %j', (draft) => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentRef.setInput('draft', draft);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )!;
    expect(button.disabled).toBe(true);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLFormElement>('form')?.requestSubmit();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('disables editing and submission while a send is active', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    fixture.componentRef.setInput('draft', 'Hello');
    fixture.componentRef.setInput('sending', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLTextAreaElement>('textarea')?.disabled).toBe(true);
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(element.textContent).toContain('Sending');
  });

  it('submits with Enter and reserves Shift+Enter for a new line', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentRef.setInput('draft', '  Keyboard message  ');
    fixture.detectChanges();
    const textarea = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      '#text-message-draft',
    )!;

    const shiftEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(shiftEnter);
    expect(shiftEnter.defaultPrevented).toBe(false);
    expect(submitted).not.toHaveBeenCalled();

    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(submitted).toHaveBeenCalledExactlyOnceWith('Keyboard message');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Shift+Enter');
  });

  it('keeps the parent-owned draft and renders a safe dismissible send error', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    fixture.componentRef.setInput('draft', 'Keep this draft');
    fixture.componentRef.setInput('error', {
      message: 'Message could not be sent.',
      category: 'network',
      status: 0,
    });
    const dismissed = vi.fn();
    fixture.componentInstance.errorDismissed.subscribe(dismissed);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('Keep this draft');
    expect(element.textContent).toContain('Message could not be sent.');
    element.querySelector<HTMLButtonElement>('.message-composer__error button')?.click();
    expect(dismissed).toHaveBeenCalledOnce();
  });

  it('renders and cancels a reply target without changing the draft', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const cancelled = vi.fn();
    fixture.componentInstance.replyCancelled.subscribe(cancelled);
    fixture.componentRef.setInput('draft', 'Keep draft');
    fixture.componentRef.setInput('replyTarget', {
      id: '00000000-0000-0000-0000-000000000601',
      conversationId: '00000000-0000-0000-0000-000000000602',
      clientMessageId: '00000000-0000-0000-0000-000000000603',
      type: 'Text',
      sender: {
        userId: '00000000-0000-0000-0000-000000000604',
        username: 'peer',
        email: 'peer@example.test',
      },
      text: 'Earlier',
      replyTo: null,
      createdAt: '2026-07-18T10:00:00Z',
      editedAt: null,
      deletedAt: null,
      isDeleted: false,
      receiptSummary: { recipientCount: 1, deliveredCount: 0, readCount: 0 },
      media: null,
    } satisfies ConversationMessage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('peer: Earlier');
    element.querySelector<HTMLButtonElement>('.message-composer__reply button')?.click();
    expect(cancelled).toHaveBeenCalledOnce();
    expect(element.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('Keep draft');
  });

  it('offers an explicit retry action only for an ambiguous text send', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const retry = vi.fn();
    fixture.componentInstance.retryRequested.subscribe(retry);
    fixture.componentRef.setInput('draft', 'Retry draft');
    fixture.componentRef.setInput('canRetryText', true);
    fixture.componentRef.setInput('error', { message: 'Offline.', category: 'network', status: 0 });
    fixture.detectChanges();
    const retryButton = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.message-composer__error button',
      ),
    ).find((button) => button.textContent?.includes('Retry'));
    retryButton?.click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('exposes an accessible JPEG/PNG picker and emits the selected file', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const emitted = vi.fn();
    fixture.componentInstance.imageSelected.subscribe(emitted);
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[type="file"]',
    )!;
    const attachmentButton = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.message-composer__attachment',
    )!;
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: { 0: file, length: 1, item: () => file },
    });
    input.dispatchEvent(new Event('change'));

    expect(input.accept).toBe('image/jpeg,image/png');
    expect(input.getAttribute('aria-label')).toContain('JPEG or PNG');
    expect(attachmentButton.getAttribute('aria-label')).toBe('Attach image');
    expect(attachmentButton.querySelector('svg')).toBeTruthy();
    expect(emitted).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('renders selected image metadata, removes it, and submits an optional caption', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const removed = vi.fn();
    const submitted = vi.fn();
    fixture.componentInstance.imageRemoved.subscribe(removed);
    fixture.componentInstance.imageSubmitted.subscribe(submitted);
    fixture.componentRef.setInput('selectedImage', selectedImage);
    fixture.componentRef.setInput('draft', '  Caption  ');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(
      element.querySelector<HTMLImageElement>('.message-composer__preview img')?.src,
    ).toContain('blob:preview');
    expect(element.textContent).toContain('photo.png');
    element.querySelector<HTMLButtonElement>('.message-composer__preview button')?.click();
    element.querySelector<HTMLFormElement>('form')?.requestSubmit();

    expect(removed).toHaveBeenCalledOnce();
    expect(submitted).toHaveBeenCalledExactlyOnceWith('Caption');
  });

  it('allows an image without caption and disables all composer actions while uploading', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const submitted = vi.fn();
    fixture.componentInstance.imageSubmitted.subscribe(submitted);
    fixture.componentRef.setInput('selectedImage', selectedImage);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLFormElement>('form')?.requestSubmit();
    expect(submitted).toHaveBeenCalledExactlyOnceWith('');

    fixture.componentRef.setInput('imageUploading', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLTextAreaElement>('textarea')?.disabled).toBe(true);
    expect(element.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(true);
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(element.textContent).toContain('Uploading');
  });

  it('renders safe image validation errors and emits the image dismissal action', () => {
    const fixture = TestBed.createComponent(TextMessageComposer);
    const dismissed = vi.fn();
    fixture.componentInstance.imageErrorDismissed.subscribe(dismissed);
    fixture.componentRef.setInput('imageError', {
      message: 'Only JPEG and PNG images are supported.',
      category: 'validation',
      status: null,
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('JPEG and PNG');
    element.querySelector<HTMLButtonElement>('.message-composer__error button')?.click();
    expect(dismissed).toHaveBeenCalledOnce();
  });
});
