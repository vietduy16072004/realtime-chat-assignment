import { TestBed } from '@angular/core/testing';

import { UserSearchResult } from '../../models/user-search.models';
import {
  GroupConversationComposer,
  GroupConversationFormValue,
} from './group-conversation-composer';

const alice: UserSearchResult = {
  id: '00000000-0000-0000-0000-000000000801',
  username: 'alice',
  email: 'alice@example.test',
};

const bob: UserSearchResult = {
  id: '00000000-0000-0000-0000-000000000802',
  username: 'bob',
  email: 'bob@example.test',
};

describe('GroupConversationComposer', () => {
  it('focuses the group title and emits member-search queries', async () => {
    await TestBed.configureTestingModule({ imports: [GroupConversationComposer] }).compileComponents();
    const fixture = TestBed.createComponent(GroupConversationComposer);
    const queries: string[] = [];
    fixture.componentInstance.queryChanged.subscribe((query) => queries.push(query));
    fixture.detectChanges();
    await Promise.resolve();

    const element = fixture.nativeElement as HTMLElement;
    expect(document.activeElement).toBe(element.querySelector('#group-title'));
    const search = element.querySelector<HTMLInputElement>('#group-member-search')!;
    search.value = 'al';
    search.dispatchEvent(new Event('input'));
    expect(queries).toEqual(['al']);
    expect(element.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true');
  });

  it('closes with Escape when idle and ignores Escape while creation is pending', async () => {
    await TestBed.configureTestingModule({ imports: [GroupConversationComposer] }).compileComponents();
    const fixture = TestBed.createComponent(GroupConversationComposer);
    let closes = 0;
    fixture.componentInstance.closed.subscribe(() => (closes += 1));
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closes).toBe(1);

    fixture.componentRef.setInput('creating', true);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closes).toBe(1);
  });

  it('selects and removes multiple members without duplicates', async () => {
    await TestBed.configureTestingModule({ imports: [GroupConversationComposer] }).compileComponents();
    const fixture = TestBed.createComponent(GroupConversationComposer);
    fixture.componentRef.setInput('query', 'member');
    fixture.componentRef.setInput('results', [alice, bob]);
    fixture.detectChanges();

    let addButtons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.group-composer__result-list button',
      ),
    );
    addButtons[0].click();
    fixture.detectChanges();
    addButtons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.group-composer__result-list button',
      ),
    );
    addButtons[0].click();
    addButtons[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedMembers()).toEqual([alice, bob]);
    const removeAlice = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[aria-label="Remove alice"]',
    )!;
    removeAlice.click();
    expect(fixture.componentInstance.selectedMembers()).toEqual([bob]);
  });

  it('emits a trimmed title and selected IDs only for a valid form', async () => {
    await TestBed.configureTestingModule({ imports: [GroupConversationComposer] }).compileComponents();
    const fixture = TestBed.createComponent(GroupConversationComposer);
    const submissions: GroupConversationFormValue[] = [];
    fixture.componentInstance.createGroup.subscribe((value) => submissions.push(value));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.group-composer__submit')!.click();
    expect(submissions).toEqual([]);

    const title = element.querySelector<HTMLInputElement>('#group-title')!;
    title.value = '  Project team  ';
    title.dispatchEvent(new Event('input'));
    fixture.componentInstance.selectMember(alice);
    fixture.componentInstance.selectMember(bob);
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.group-composer__submit')!.click();

    expect(submissions).toEqual([
      { title: 'Project team', memberUserIds: [alice.id, bob.id] },
    ]);
  });

  it('does not show no-result while search is pending and supports a safe retry', async () => {
    await TestBed.configureTestingModule({ imports: [GroupConversationComposer] }).compileComponents();
    const fixture = TestBed.createComponent(GroupConversationComposer);
    fixture.componentRef.setInput('query', 'alice');
    fixture.componentRef.setInput('searching', true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Searching');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('No users found');

    fixture.componentRef.setInput('searching', false);
    fixture.componentRef.setInput('searchError', {
      message: 'Search is unavailable.',
      category: 'unavailable',
      status: 503,
    });
    let retries = 0;
    fixture.componentInstance.retrySearch.subscribe(() => (retries += 1));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Search is unavailable.');
    expect(element.textContent).not.toContain('No users found');
    Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('Try again'),
    )?.click();
    expect(retries).toBe(1);
  });

  it('locks mutable actions while creating and renders only the facade-safe create error', async () => {
    await TestBed.configureTestingModule({ imports: [GroupConversationComposer] }).compileComponents();
    const fixture = TestBed.createComponent(GroupConversationComposer);
    fixture.componentInstance.title.set('Project team');
    fixture.componentInstance.selectMember(alice);
    fixture.componentRef.setInput('creating', true);
    fixture.componentRef.setInput('createError', {
      message: 'Unable to create group.',
      category: 'conflict',
      status: 409,
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Unable to create group.');
    expect(element.textContent).toContain('Creating');
    expect(Array.from(element.querySelectorAll<HTMLInputElement>('input')).every((input) => input.disabled)).toBe(
      true,
    );
    expect(element.querySelector<HTMLButtonElement>('.group-composer__close')?.disabled).toBe(true);
    expect(element.querySelector<HTMLButtonElement>('.group-composer__submit')?.disabled).toBe(true);
  });
});
