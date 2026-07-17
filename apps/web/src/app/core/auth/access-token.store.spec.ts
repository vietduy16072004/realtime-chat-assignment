import { TestBed } from '@angular/core/testing';

import { AccessTokenStore } from './access-token.store';

describe('AccessTokenStore', () => {
  it('sets, reads, and clears the in-memory access token', () => {
    const store = TestBed.inject(AccessTokenStore);

    expect(store.readAccessToken()).toBeNull();
    store.setAccessToken('access-token');
    expect(store.readAccessToken()).toBe('access-token');
    store.clearAccessToken();
    expect(store.readAccessToken()).toBeNull();
  });
});
