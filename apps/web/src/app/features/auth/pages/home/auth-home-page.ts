import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';

import { AuthFacade } from '../../data-access/auth.facade';

@Component({
  selector: 'app-auth-home-page',
  templateUrl: './auth-home-page.html',
  styleUrl: './auth-home-page.scss',
})
export class AuthHomePage {
  private readonly router = inject(Router);
  readonly auth = inject(AuthFacade);

  async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/auth/login');
  }
}
