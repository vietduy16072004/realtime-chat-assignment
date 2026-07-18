import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import { normalizeConversationId } from '../models/conversation-id';
import {
  ConversationMessage,
  MessagePage,
  SendTextMessageRequest,
} from '../models/message.models';

export const defaultMessagePageSize = 50;
export const maximumMessagePageSize = 100;
export const maximumTextMessageLength = 4_000;

@Injectable({ providedIn: 'root' })
export class MessagesApi {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlBuilder);

  loadMessages(
    conversationId: string,
    cursor: string | null = null,
    limit = defaultMessagePageSize,
  ): Observable<MessagePage> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidRequest('A valid conversation id is required.');
    }

    if (!Number.isInteger(limit) || limit < 1 || limit > maximumMessagePageSize) {
      return invalidRequest('Message limit must be between 1 and 100.');
    }

    const normalizedCursor = cursor?.trim() || null;
    let params = new HttpParams().set('limit', limit);
    if (normalizedCursor) {
      params = params.set('cursor', normalizedCursor);
    }

    return this.http.get<MessagePage>(
      this.urls.build(`/conversations/${normalizedConversationId}/messages`),
      { params },
    );
  }

  sendTextMessage(
    conversationId: string,
    clientMessageId: string,
    text: string,
  ): Observable<ConversationMessage> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidRequest('A valid conversation id is required.');
    }

    const normalizedClientMessageId = normalizeConversationId(clientMessageId);
    if (!normalizedClientMessageId) {
      return invalidRequest('A valid client message id is required.');
    }

    const normalizedText = text.trim();
    if (!normalizedText) {
      return invalidRequest('Text messages require content.');
    }
    if (normalizedText.length > maximumTextMessageLength) {
      return invalidRequest(`Message text cannot exceed ${maximumTextMessageLength} characters.`);
    }

    const request: SendTextMessageRequest = {
      clientMessageId: normalizedClientMessageId,
      text: normalizedText,
      replyToMessageId: null,
    };
    return this.http.post<ConversationMessage>(
      this.urls.build(`/conversations/${normalizedConversationId}/messages`),
      request,
    );
  }

  markMessageDelivered(conversationId: string, messageId: string): Observable<void> {
    return this.postReceipt(conversationId, messageId, 'delivered');
  }

  markMessageRead(conversationId: string, messageId: string): Observable<void> {
    return this.postReceipt(conversationId, messageId, 'read');
  }

  private postReceipt(
    conversationId: string,
    messageId: string,
    receipt: 'delivered' | 'read',
  ): Observable<void> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidRequest('A valid conversation id is required.');
    }

    const normalizedMessageId = normalizeConversationId(messageId);
    if (!normalizedMessageId) {
      return invalidRequest('A valid message id is required.');
    }

    return this.http.post<void>(
      this.urls.build(
        `/conversations/${normalizedConversationId}/messages/${normalizedMessageId}/${receipt}`,
      ),
      null,
    );
  }
}

function invalidRequest(message: string): Observable<never> {
  return throwError(() => new RangeError(message));
}
