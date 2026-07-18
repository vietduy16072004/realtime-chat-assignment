import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import { UserSearchResult } from '../models/user-search.models';

const defaultSearchLimit = 20;
const minimumQueryLength = 2;
const maximumQueryLength = 100;
const minimumSearchLimit = 1;
const maximumSearchLimit = 50;

@Injectable({ providedIn: 'root' })
export class UserSearchApi {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlBuilder);

  searchUsers(
    query: string,
    limit: number = defaultSearchLimit,
  ): Observable<readonly UserSearchResult[]> {
    const normalizedQuery = query.trim();
    if (
      normalizedQuery.length < minimumQueryLength ||
      normalizedQuery.length > maximumQueryLength
    ) {
      return validationError('Search query must contain between 2 and 100 characters.');
    }

    if (!Number.isInteger(limit) || limit < minimumSearchLimit || limit > maximumSearchLimit) {
      return validationError('Search limit must be an integer between 1 and 50.');
    }

    const params = new HttpParams()
      .set('query', normalizedQuery)
      .set('limit', limit.toString());

    return this.http.get<readonly UserSearchResult[]>(this.urls.build('/users/search'), { params });
  }
}

function validationError(message: string): Observable<never> {
  return throwError(() => new RangeError(message));
}
