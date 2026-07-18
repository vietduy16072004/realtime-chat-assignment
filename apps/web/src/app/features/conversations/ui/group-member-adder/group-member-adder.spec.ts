import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { UserSearchResult } from '../../models/user-search.models';
import { GroupMemberAdder } from './group-member-adder';

const candidate: UserSearchResult = {
  id: '00000000-0000-0000-0000-000000000951',
  username: 'candidate',
  email: 'candidate@example.test',
};

describe('GroupMemberAdder', () => {
  it('emits search and add commands for an eligible user', async () => {
    const fixture = TestBed.createComponent(GroupMemberAdder);
    fixture.componentRef.setInput('query', 'candidate');
    fixture.componentRef.setInput('results', [candidate]);
    const queryChanged = vi.fn();
    const addMember = vi.fn();
    fixture.componentInstance.queryChanged.subscribe(queryChanged);
    fixture.componentInstance.addMember.subscribe(addMember);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('#group-member-add-search')!;
    input.value = 'candidate updated';
    input.dispatchEvent(new Event('input'));
    element.querySelector<HTMLButtonElement>('li button')!.click();

    expect(queryChanged).toHaveBeenCalledWith('candidate updated');
    expect(addMember).toHaveBeenCalledWith(candidate.id);
    expect(element.textContent).toContain(candidate.username);
    expect(element.textContent).toContain(candidate.email);
  });

  it('shows pending state without a false empty result and disables mutation controls', async () => {
    const fixture = TestBed.createComponent(GroupMemberAdder);
    fixture.componentRef.setInput('query', 'candidate');
    fixture.componentRef.setInput('results', []);
    fixture.componentRef.setInput('searching', true);
    fixture.componentRef.setInput('addingUserId', candidate.id);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Searching');
    expect(element.textContent).not.toContain('No eligible users found');
    expect(
      Array.from(element.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button'))
        .every((control) => control.disabled),
    ).toBe(true);
  });

  it('renders safe search and add errors and supports retry and cancel', async () => {
    const fixture = TestBed.createComponent(GroupMemberAdder);
    fixture.componentRef.setInput('query', 'candidate');
    fixture.componentRef.setInput('searchError', {
      message: 'Search is unavailable.',
      category: 'unavailable',
      status: 503,
    });
    fixture.componentRef.setInput('addError', {
      message: 'Only the owner can add members.',
      category: 'authorization',
      status: 403,
    });
    const retry = vi.fn();
    const closed = vi.fn();
    fixture.componentInstance.retrySearch.subscribe(retry);
    fixture.componentInstance.closed.subscribe(closed);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(element.querySelectorAll<HTMLButtonElement>('button'));
    buttons.find((button) => button.textContent?.includes('Try again'))!.click();
    buttons.find((button) => button.textContent?.includes('Cancel'))!.click();

    expect(element.textContent).toContain('Search is unavailable.');
    expect(element.textContent).toContain('Only the owner can add members.');
    expect(retry).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });
});
