import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { GroupManagementConfirmation } from './group-management-confirmation';

const target = {
  userId: '00000000-0000-0000-0000-000000000901',
  username: 'target-user',
  email: 'target@example.test',
  role: 'Member' as const,
  joinedAt: '2026-07-18T00:00:00Z',
};

describe('GroupManagementConfirmation', () => {
  it('names the destructive remove target, focuses Cancel, and closes with Escape', async () => {
    await TestBed.configureTestingModule({ imports: [GroupManagementConfirmation] }).compileComponents();
    const fixture = TestBed.createComponent(GroupManagementConfirmation);
    const cancelled = vi.fn();
    fixture.componentInstance.cancelled.subscribe(cancelled);
    fixture.componentRef.setInput('operation', 'remove');
    fixture.componentRef.setInput('target', target);
    fixture.detectChanges();
    await Promise.resolve();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alertdialog"]')?.getAttribute('aria-labelledby')).toBe(
      'group-confirmation-title',
    );
    expect(element.textContent).toContain('Remove member');
    expect(element.textContent).toContain('target-user');
    expect(element.textContent).toContain('target@example.test');
    expect(document.activeElement).toBe(element.querySelector('footer button'));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it('describes confirmed transfer semantics and prevents repeat submit while loading', async () => {
    await TestBed.configureTestingModule({ imports: [GroupManagementConfirmation] }).compileComponents();
    const fixture = TestBed.createComponent(GroupManagementConfirmation);
    const confirmed = vi.fn();
    fixture.componentInstance.confirmed.subscribe(confirmed);
    fixture.componentRef.setInput('operation', 'transfer');
    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('will become the Owner');
    expect(element.textContent).toContain('You will become a regular Member');
    element.querySelector<HTMLButtonElement>('.confirmation__danger')!.click();
    expect(confirmed).not.toHaveBeenCalled();
    expect(element.querySelectorAll<HTMLButtonElement>('button:disabled').length).toBe(3);
  });

  it('describes leave access loss and exposes only the safe error message', async () => {
    await TestBed.configureTestingModule({ imports: [GroupManagementConfirmation] }).compileComponents();
    const fixture = TestBed.createComponent(GroupManagementConfirmation);
    fixture.componentRef.setInput('operation', 'leave');
    fixture.componentRef.setInput('groupTitle', 'Project team');
    fixture.componentRef.setInput('error', {
      message: 'You are no longer an active member.',
      category: 'authorization',
      status: 403,
    });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Project team');
    expect(text).toContain('disappear from your conversation list');
    expect(text).toContain('You are no longer an active member.');
  });
});
