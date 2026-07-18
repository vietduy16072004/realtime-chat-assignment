import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/guards/auth.guards';
import {
  conversationWorkspaceMatcher,
} from './features/conversations/routing/conversation-workspace-route';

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
    matcher: conversationWorkspaceMatcher,
    title: 'Realtime Chat',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/conversations/pages/conversation-workspace/conversation-workspace-page').then(
        (module) => module.ConversationWorkspacePage,
      ),
  },
  {
    path: '**',
    redirectTo: 'app',
  },
];
