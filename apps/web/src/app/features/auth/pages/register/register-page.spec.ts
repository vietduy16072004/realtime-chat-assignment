import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { ApiError } from '../../../../core/http/api-error';
import { AuthFacade } from '../../data-access/auth.facade';
import { RegisterPage } from './register-page';

describe('RegisterPage', () => {
  let fixture: ComponentFixture<RegisterPage>;
  let register: ReturnType<typeof vi.fn>;
  const busy = signal(false);
  const operationError = signal<ApiError | null>(null);

  beforeEach(async () => {
    busy.set(false);
    operationError.set(null);
    register = vi.fn(async () => false);
    await TestBed.configureTestingModule({
      imports: [RegisterPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        {
          provide: AuthFacade,
          useValue: {
            register,
            isBusy: busy,
            operationError,
            clearOperationError: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RegisterPage);
    fixture.detectChanges();
  });

  it('enforces email, identity limits, password rules, and confirmation matching', () => {
    const form = fixture.componentInstance.form;
    form.setValue({
      email: 'invalid',
      username: 'u'.repeat(101),
      password: 'weak',
      confirmPassword: 'different',
    });

    expect(form.invalid).toBe(true);
    expect(form.controls.email.hasError('email')).toBe(true);
    expect(form.controls.username.hasError('maxlength')).toBe(true);
    expect(form.controls.password.hasError('pattern')).toBe(true);
    expect(form.hasError('passwordMismatch')).toBe(true);
  });

  it('matches backend lowercase, uppercase, digit, and minimum-length password rules', () => {
    const password = fixture.componentInstance.form.controls.password;

    password.setValue('Password1');
    expect(password.valid).toBe(true);

    for (const invalidPassword of ['PASSWORD1', 'password1', 'PasswordOnly', 'Pass1']) {
      password.setValue(invalidPassword);
      expect(password.hasError('pattern')).toBe(true);
    }
  });

  it('accepts Unicode lowercase, uppercase, and decimal-digit categories', () => {
    const password = fixture.componentInstance.form.controls.password;

    password.setValue('Äbcdefg１');

    expect(password.valid).toBe(true);
  });

  it('validates the trimmed email while preserving the raw form value for the facade', async () => {
    fixture.componentInstance.form.setValue({
      email: ' user@example.test ',
      username: 'user',
      password: 'Password1',
      confirmPassword: 'Password1',
    });

    expect(fixture.componentInstance.form.controls.email.valid).toBe(true);
    await fixture.componentInstance.submit();
    expect(register).toHaveBeenCalledWith({
      email: ' user@example.test ',
      username: 'user',
      password: 'Password1',
    });

    fixture.componentInstance.form.controls.email.setValue(' invalid ');
    expect(fixture.componentInstance.form.controls.email.hasError('email')).toBe(true);
  });

  it('does not submit an invalid form', async () => {
    await fixture.componentInstance.submit();
    expect(register).not.toHaveBeenCalled();
  });

  it('submits only backend fields and never trims the password', async () => {
    fixture.componentInstance.form.setValue({
      email: 'user@example.test',
      username: 'user',
      password: ' Password1 ',
      confirmPassword: ' Password1 ',
    });
    await fixture.componentInstance.submit();

    expect(register).toHaveBeenCalledWith({
      email: 'user@example.test',
      username: 'user',
      password: ' Password1 ',
    });
  });

  it('renders accessible registration fields with expected autocomplete values', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('label[for="email"]')).toBeTruthy();
    expect(element.querySelector<HTMLInputElement>('#email')?.autocomplete).toBe('email');
    expect(element.querySelector<HTMLInputElement>('#username')?.autocomplete).toBe('username');
    expect(element.querySelector<HTMLInputElement>('#new-password')?.autocomplete).toBe(
      'new-password',
    );
    expect(element.querySelector<HTMLInputElement>('#confirm-password')?.autocomplete).toBe(
      'new-password',
    );
  });

  it('toggles password and confirmation visibility independently', () => {
    const element = fixture.nativeElement as HTMLElement;
    const password = element.querySelector<HTMLInputElement>('#new-password');
    const confirmation = element.querySelector<HTMLInputElement>('#confirm-password');

    expect(password?.type).toBe('password');
    expect(confirmation?.type).toBe('password');
    element.querySelector<HTMLButtonElement>('[aria-label="Show password"]')?.click();
    fixture.detectChanges();
    expect(password?.type).toBe('text');
    expect(confirmation?.type).toBe('password');

    element.querySelector<HTMLButtonElement>('[aria-label="Show confirm password"]')?.click();
    fixture.detectChanges();
    expect(password?.type).toBe('text');
    expect(confirmation?.type).toBe('text');
    expect(
      element
        .querySelector<HTMLButtonElement>('[aria-label="Hide confirm password"]')
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('associates touched invalid fields with stable accessible error and hint IDs', () => {
    fixture.componentInstance.form.setValue({
      email: 'invalid',
      username: '',
      password: 'weak',
      confirmPassword: 'different',
    });
    fixture.componentInstance.form.markAllAsTouched();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('#email')?.getAttribute('aria-invalid')).toBe('true');
    expect(element.querySelector('#email')?.getAttribute('aria-describedby')).toBe('email-error');
    expect(element.querySelector('#username')?.getAttribute('aria-describedby')).toBe(
      'username-error',
    );
    expect(element.querySelector('#new-password')?.getAttribute('aria-describedby')).toBe(
      'password-hint password-error',
    );
    expect(element.querySelector('#confirm-password')?.getAttribute('aria-describedby')).toBe(
      'confirm-password-error',
    );
  });

  it('disables submit while registration is pending', () => {
    fixture.componentInstance.form.setValue({
      email: 'user@example.test',
      username: 'user',
      password: 'Password1',
      confirmPassword: 'Password1',
    });
    busy.set(true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  });

  it('renders a safe conflict error in a live region', () => {
    operationError.set(new ApiError('Email is already registered.', 409, 'conflict', 'Conflict'));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLElement>('[aria-live="polite"]')?.textContent).toContain(
      'Email is already registered.',
    );
  });

  it('clears password fields and redirects to protected home after success', async () => {
    register.mockResolvedValue(true);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance.form.setValue({
      email: 'user@example.test',
      username: 'user',
      password: 'Password1',
      confirmPassword: 'Password1',
    });
    fixture.componentInstance.passwordVisible = true;
    fixture.componentInstance.confirmPasswordVisible = true;

    await fixture.componentInstance.submit();

    expect(fixture.componentInstance.form.controls.password.value).toBe('');
    expect(fixture.componentInstance.form.controls.confirmPassword.value).toBe('');
    expect(fixture.componentInstance.passwordVisible).toBe(false);
    expect(fixture.componentInstance.confirmPasswordVisible).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/app');
  });
});
