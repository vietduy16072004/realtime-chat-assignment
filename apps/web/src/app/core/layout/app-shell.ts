import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';

import { AuthFacade } from '../../features/auth/data-access/auth.facade';

@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterOutlet],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
})
export class AppShell {
  private readonly router = inject(Router);
  readonly auth = inject(AuthFacade);
  readonly logoutInFlight = signal(false);

  async logout(): Promise<void> {
    if (this.logoutInFlight()) return;
    this.logoutInFlight.set(true);
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/auth/login');
    } finally {
      this.logoutInFlight.set(false);
    }
  }
}
