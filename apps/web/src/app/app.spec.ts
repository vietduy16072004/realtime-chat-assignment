import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { App } from './app';
import { routes } from './app.routes';
import { AuthSessionService } from './core/auth/auth-session.service';
import { AuthFacade } from './features/auth/data-access/auth.facade';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        {
          provide: AuthSessionService,
          useValue: { initialize: vi.fn(async () => undefined), isAuthenticated: signal(true) },
        },
        {
          provide: AuthFacade,
          useValue: {
            currentUser: signal({ username: 'user', email: 'user@example.test', status: 'Active' }),
            isBusy: signal(false),
            logout: vi.fn(async () => undefined),
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders the application shell and protected home page', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/');
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.shell__brand')?.textContent).toContain('Realtime Chat');
    expect(compiled.querySelector('main')).toBeTruthy();
    expect(compiled.querySelector('h1')?.textContent).toContain('Welcome, user');
  });

  it('redirects an unknown route to protected home', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/unknown-route');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/app');
    expect((fixture.nativeElement as HTMLElement).querySelector('app-auth-home-page')).toBeTruthy();
  });
});
