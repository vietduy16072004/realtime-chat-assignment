import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Realtime Chat',
    loadComponent: () =>
      import('./features/foundation/foundation-page').then((module) => module.FoundationPage),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
