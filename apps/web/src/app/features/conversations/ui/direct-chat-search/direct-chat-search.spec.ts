import { TestBed } from '@angular/core/testing';

import { UserSearchResult } from '../../models/user-search.models';
import { DirectChatSearch } from './direct-chat-search';

const result: UserSearchResult = {
  id: '00000000-0000-0000-0000-000000000501',
  username: 'search-user',
  email: 'search@example.test',
};

describe('DirectChatSearch', () => {
  it('focuses the accessible search input, renders a short-query hint, and emits input values', async () => {
    await TestBed.configureTestingModule({ imports: [DirectChatSearch] }).compileComponents();
    const fixture = TestBed.createComponent(DirectChatSearch);
    const queries: string[] = [];
    fixture.componentInstance.queryChanged.subscribe((query) => queries.push(query));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector('input')!;
    expect(document.activeElement).toBe(input);
    input.value = 'al';
    input.dispatchEvent(new Event('input'));
    expect(element.querySelector('label')?.textContent).toContain('Search by username or email');
    expect(element.textContent).toContain('Enter at least 2 characters');
    expect(queries).toEqual(['al']);
    expect(element.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true');
  });

  it('closes with Escape when idle and remains open while direct creation is pending', async () => {
    await TestBed.configureTestingModule({ imports: [DirectChatSearch] }).compileComponents();
    const fixture = TestBed.createComponent(DirectChatSearch);
    let closes = 0;
    fixture.componentInstance.closed.subscribe(() => (closes += 1));
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closes).toBe(1);

    fixture.componentRef.setInput('creatingTargetUserId', result.id);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closes).toBe(1);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '.direct-search__close',
      )?.disabled,
    ).toBe(true);
  });

  it('does not render no-result while pending and only renders it after successful completion', async () => {
    await TestBed.configureTestingModule({ imports: [DirectChatSearch] }).compileComponents();
    const fixture = TestBed.createComponent(DirectChatSearch);
    fixture.componentRef.setInput('query', 'alice');
    fixture.componentRef.setInput('searching', true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Searching users');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('No users found');

    fixture.componentRef.setInput('searching', false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No users found');
  });

  it('renders a safe error and retries the current query', async () => {
    await TestBed.configureTestingModule({ imports: [DirectChatSearch] }).compileComponents();
    const fixture = TestBed.createComponent(DirectChatSearch);
    fixture.componentRef.setInput('query', 'alice');
    fixture.componentRef.setInput('searchError', {
      message: 'Search is unavailable.',
      category: 'unavailable',
      status: 503,
    });
    const retries: string[] = [];
    fixture.componentInstance.retrySearch.subscribe((query) => retries.push(query));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Search is unavailable.');
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Retry search'),
    )?.click();
    expect(retries).toEqual(['alice']);
  });

  it('renders user metadata and emits start-chat actions', async () => {
    await TestBed.configureTestingModule({ imports: [DirectChatSearch] }).compileComponents();
    const fixture = TestBed.createComponent(DirectChatSearch);
    fixture.componentRef.setInput('query', 'search');
    fixture.componentRef.setInput('results', [result]);
    const targets: string[] = [];
    fixture.componentInstance.startChat.subscribe((id) => targets.push(id));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('search-user');
    expect(element.textContent).toContain('search@example.test');
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Start chat'),
    )?.click();
    expect(targets).toEqual([result.id]);
  });

  it('disables all create actions while one target is being created', async () => {
    await TestBed.configureTestingModule({ imports: [DirectChatSearch] }).compileComponents();
    const fixture = TestBed.createComponent(DirectChatSearch);
    fixture.componentRef.setInput('results', [result, { ...result, id: `${result.id.slice(0, -1)}2` }]);
    fixture.componentRef.setInput('creatingTargetUserId', result.id);
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('li button'),
    );
    expect(buttons.every((button) => button.disabled)).toBe(true);
    expect(buttons[0].textContent).toContain('Starting');
  });
});
