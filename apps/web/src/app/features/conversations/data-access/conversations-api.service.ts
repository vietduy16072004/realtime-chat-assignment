import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import {
  ConversationDetail,
  ConversationSummary,
  CreateDirectConversationRequest,
} from '../models/conversation.models';

const guidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emptyGuid = '00000000-0000-0000-0000-000000000000';

@Injectable({ providedIn: 'root' })
export class ConversationsApi {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlBuilder);

  listConversations(): Observable<readonly ConversationSummary[]> {
    return this.http.get<readonly ConversationSummary[]>(this.urls.build('/conversations'));
  }

  getConversation(conversationId: string): Observable<ConversationDetail> {
    const normalizedId = normalizeGuid(conversationId);
    if (!normalizedId) {
      return invalidId('A valid conversation id is required.');
    }

    return this.http.get<ConversationDetail>(
      this.urls.build(`/conversations/${encodeURIComponent(normalizedId)}`),
    );
  }

  createDirectConversation(otherUserId: string): Observable<ConversationDetail> {
    const normalizedId = normalizeGuid(otherUserId);
    if (!normalizedId) {
      return invalidId('A valid target user id is required.');
    }

    const request: CreateDirectConversationRequest = { otherUserId: normalizedId };
    return this.http.post<ConversationDetail>(this.urls.build('/conversations/direct'), request);
  }
}

function normalizeGuid(value: string): string | null {
  const normalized = value.trim();
  return guidPattern.test(normalized) && normalized.toLowerCase() !== emptyGuid ? normalized : null;
}

function invalidId(message: string): Observable<never> {
  return throwError(() => new RangeError(message));
}
