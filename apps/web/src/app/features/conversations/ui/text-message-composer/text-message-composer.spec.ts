import { TestBed } from '@angular/core/testing';

import { TextMessageComposer } from './text-message-composer';

describe('TextMessageComposer', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TextMessageComposer] }).compileComponents();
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

  it.each(['', '   ', '\n\t'])(
    'blocks whitespace-only draft %j',
    (draft) => {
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
    },
  );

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
});
