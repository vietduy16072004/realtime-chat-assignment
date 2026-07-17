import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/guards/auth.guards';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'app',
  },
  {
    path: 'auth/login',
    title: 'Sign in | Realtime Chat',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/pages/login/login-page').then((module) => module.LoginPage),
  },
  {
    path: 'auth/register',
    title: 'Create account | Realtime Chat',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/pages/register/register-page').then((module) => module.RegisterPage),
  },
  {
    path: 'app',
    title: 'Realtime Chat',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/auth/pages/home/auth-home-page').then((module) => module.AuthHomePage),
  },
  {
    path: '**',
    redirectTo: 'app',
  },
];
