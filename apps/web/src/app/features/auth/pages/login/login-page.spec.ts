import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { ApiError } from '../../../../core/http/api-error';
import { AuthFacade } from '../../data-access/auth.facade';
import { LoginPage } from './login-page';

describe('LoginPage', () => {
  let fixture: ComponentFixture<LoginPage>;
  let login: ReturnType<typeof vi.fn>;
  const busy = signal(false);
  const error = signal<ApiError | null>(null);

  beforeEach(async () => {
    busy.set(false);
    error.set(null);
    login = vi.fn(async () => false);
    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ returnUrl: '/app' }) } },
        },
        {
          provide: AuthFacade,
          useValue: {
            login,
            isBusy: busy,
            operationError: error,
            clearOperationError: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
  });

  it('renders accessible labels and autocomplete attributes', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('label[for="login"]')).toBeTruthy();
    expect(element.querySelector('label[for="password"]')).toBeTruthy();
    expect(element.querySelector<HTMLInputElement>('#login')?.autocomplete).toBe('username');
    expect(element.querySelector<HTMLInputElement>('#password')?.autocomplete).toBe(
      'current-password',
    );
  });

  it('toggles password visibility with an accessible icon button', () => {
    const element = fixture.nativeElement as HTMLElement;
    const password = element.querySelector<HTMLInputElement>('#password');
    const show = element.querySelector<HTMLButtonElement>('[aria-label="Show password"]');

    expect(password?.type).toBe('password');
    expect(show?.type).toBe('button');
    expect(show?.getAttribute('aria-pressed')).toBe('false');
    show?.click();
    fixture.detectChanges();

    expect(password?.type).toBe('text');
    const hide = element.querySelector<HTMLButtonElement>('[aria-label="Hide password"]');
    expect(hide?.getAttribute('aria-pressed')).toBe('true');
    hide?.click();
    fixture.detectChanges();
    expect(password?.type).toBe('password');
  });

  it('associates validation messages with both login controls', () => {
    fixture.componentInstance.form.markAllAsTouched();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('#login')?.getAttribute('aria-describedby')).toBe('login-error');
    expect(element.querySelector('#login-error')?.textContent).toContain(
      'email address or username',
    );
    expect(element.querySelector('#password')?.getAttribute('aria-describedby')).toBe(
      'login-password-error',
    );
    expect(element.querySelector('#login-password-error')?.textContent).toContain('password');
  });

  it('does not submit an invalid form', async () => {
    await fixture.componentInstance.submit();
    expect(login).not.toHaveBeenCalled();
  });

  it('passes the password without trimming it', async () => {
    fixture.componentInstance.form.setValue({ login: ' user ', password: ' Password1 ' });
    await fixture.componentInstance.submit();

    expect(login).toHaveBeenCalledWith({ login: ' user ', password: ' Password1 ' });
  });

  it('disables submit while authentication is pending', () => {
    fixture.componentInstance.form.setValue({ login: 'user', password: 'Password1' });
    busy.set(true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  });

  it('does not submit twice while the first authentication request is pending', async () => {
    let finishLogin: ((result: boolean) => void) | undefined;
    login.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          busy.set(true);
          finishLogin = resolve;
        }),
    );
    fixture.componentInstance.form.setValue({ login: 'user', password: 'Password1' });

    const firstSubmit = fixture.componentInstance.submit();
    const secondSubmit = fixture.componentInstance.submit();
    expect(login).toHaveBeenCalledOnce();

    finishLogin?.(false);
    await firstSubmit;
    await secondSubmit;
  });

  it('does not navigate when an invalidated login operation resolves as stale', async () => {
    let finishLogin: ((result: boolean) => void) | undefined;
    login.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          finishLogin = resolve;
        }),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance.form.setValue({ login: 'user', password: 'Password1' });

    const submission = fixture.componentInstance.submit();
    finishLogin?.(false);
    await submission;

    expect(navigate).not.toHaveBeenCalled();
  });

  it('renders a safe server error in a live region', () => {
    error.set(new ApiError('Invalid login or password.', 401, 'authentication', 'Unauthorized'));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const region = element.querySelector<HTMLElement>('[aria-live="polite"]');

    expect(region?.textContent).toContain('Invalid login or password.');
  });

  it('clears the password and redirects to the validated internal URL after success', async () => {
    login.mockResolvedValue(true);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance.form.setValue({ login: 'user', password: 'Password1' });
    fixture.componentInstance.passwordVisible = true;

    await fixture.componentInstance.submit();

    expect(fixture.componentInstance.form.controls.password.value).toBe('');
    expect(fixture.componentInstance.passwordVisible).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/app');
  });
});
