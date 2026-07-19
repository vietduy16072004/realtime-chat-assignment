import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { safeReturnUrl } from '../../../../core/guards/return-url';
import { AuthFacade } from '../../data-access/auth.facade';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login-page.html',
  styleUrl: '../../ui/auth-form.scss',
})
export class LoginPage {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthFacade);
  passwordVisible = false;

  readonly form = this.formBuilder.group({
    login: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(320)]],
    password: ['', Validators.required],
  });

  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.auth.clearOperationError());
  }

  togglePasswordVisibility(): void {
    this.passwordVisible = !this.passwordVisible;
  }

  async submit(): Promise<void> {
    if (this.form.invalid || this.auth.isBusy()) {
      this.form.markAllAsTouched();
      return;
    }

    const success = await this.auth.login(this.form.getRawValue());
    if (success) {
      this.form.controls.password.reset();
      this.passwordVisible = false;
      await this.router.navigateByUrl(
        safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')),
      );
    }
  }
}
