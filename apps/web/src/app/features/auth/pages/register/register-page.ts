import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { safeReturnUrl } from '../../../../core/guards/return-url';
import { AuthFacade } from '../../data-access/auth.facade';

const passwordRules = /^(?=.*\p{Ll})(?=.*\p{Lu})(?=.*\p{Nd})[\s\S]{8,}$/u;

@Component({
  selector: 'app-register-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './register-page.html',
  styleUrl: '../../ui/auth-form.scss',
})
export class RegisterPage {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthFacade);
  passwordVisible = false;
  confirmPasswordVisible = false;

  readonly form = this.formBuilder.group(
    {
      email: ['', [Validators.required, trimmedEmail(), Validators.maxLength(320)]],
      username: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
      password: ['', [Validators.required, Validators.pattern(passwordRules)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: matchingPasswords() },
  );

  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.auth.clearOperationError());
  }

  togglePasswordVisibility(): void {
    this.passwordVisible = !this.passwordVisible;
  }

  toggleConfirmPasswordVisibility(): void {
    this.confirmPasswordVisible = !this.confirmPasswordVisible;
  }

  async submit(): Promise<void> {
    if (this.form.invalid || this.auth.isBusy()) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const success = await this.auth.register({
      email: value.email,
      username: value.username,
      password: value.password,
    });
    if (success) {
      this.form.controls.password.reset();
      this.form.controls.confirmPassword.reset();
      this.passwordVisible = false;
      this.confirmPasswordVisible = false;
      await this.router.navigateByUrl(
        safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')),
      );
    }
  }
}

function matchingPasswords(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null =>
    control.get('password')?.value === control.get('confirmPassword')?.value
      ? null
      : { passwordMismatch: true };
}

function trimmedEmail(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (typeof control.value !== 'string') {
      return { email: true };
    }

    return Validators.email(new FormControl(control.value.trim(), { nonNullable: true }));
  };
}
