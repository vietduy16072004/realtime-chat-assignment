import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { AuthFacade } from '../../data-access/auth.facade';
import { AuthHomePage } from './auth-home-page';

describe('AuthHomePage', () => {
  it('shows current-user data and logs out through the facade', async () => {
    const logout = vi.fn(async () => undefined);
    await TestBed.configureTestingModule({
      imports: [AuthHomePage],
      providers: [
        provideRouter([]),
        {
          provide: AuthFacade,
          useValue: {
            currentUser: signal({ username: 'user', email: 'user@example.test', status: 'Active' }),
            isBusy: signal(false),
            logout,
          },
        },
      ],
    }).compileComponents();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AuthHomePage);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Welcome, user');
    await fixture.componentInstance.logout();
    expect(logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/auth/login');
  });
});
