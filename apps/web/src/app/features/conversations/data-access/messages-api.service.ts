import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import { normalizeConversationId } from '../models/conversation-id';
import { acceptedImageMimeTypes, maximumImageUploadBytes } from '../models/image-file-validation';
import {
  ConversationMessage,
  AiImageStatusResponse,
  EditTextMessageRequest,
  MediaAssetResponse,
  MessagePage,
  SendImageMessageRequest,
  SendTextMessageRequest,
  GenerateAiImageRequest,
} from '../models/message.models';

export const defaultMessagePageSize = 50;
export const maximumMessagePageSize = 100;
export const maximumTextMessageLength = 4_000;
export const maximumAiImagePromptLength = 1_000;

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
    replyToMessageId: string | null = null,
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

    const normalizedReplyToMessageId = normalizeOptionalId(
      replyToMessageId,
      'A valid reply message id is required.',
    );
    if (normalizedReplyToMessageId instanceof RangeError) {
      return throwError(() => normalizedReplyToMessageId);
    }

    const request: SendTextMessageRequest = {
      clientMessageId: normalizedClientMessageId,
      text: normalizedText,
      replyToMessageId: normalizedReplyToMessageId,
    };
    return this.http.post<ConversationMessage>(
      this.urls.build(`/conversations/${normalizedConversationId}/messages`),
      request,
    );
  }

  uploadImage(file: File): Observable<MediaAssetResponse> {
    if (file.size <= 0) {
      return invalidRequest('Choose a non-empty image file.');
    }
    if (file.size > maximumImageUploadBytes) {
      return invalidRequest('Images cannot exceed 10 MiB.');
    }
    if (!acceptedImageMimeTypes.some((contentType) => contentType === file.type)) {
      return invalidRequest('Only JPEG and PNG images are supported.');
    }

    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<MediaAssetResponse>(this.urls.build('/media/images'), form);
  }

  generateAiImage(prompt: string): Observable<MediaAssetResponse> {
    const normalizedPrompt = prompt.trim();
    if (!normalizedPrompt || normalizedPrompt.length > maximumAiImagePromptLength) {
      return invalidRequest(
        `AI image prompts must contain 1-${maximumAiImagePromptLength} characters.`,
      );
    }
    const request: GenerateAiImageRequest = { prompt: normalizedPrompt };
    return this.http.post<MediaAssetResponse>(this.urls.build('/ai-images/generations'), request);
  }

  getAiImageStatus(): Observable<AiImageStatusResponse> {
    return this.http.get<AiImageStatusResponse>(this.urls.build('/ai-images/status'));
  }

  sendImageMessage(
    conversationId: string,
    clientMessageId: string,
    mediaAssetId: string,
    caption: string,
    replyToMessageId: string | null = null,
  ): Observable<ConversationMessage> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    const normalizedClientMessageId = normalizeConversationId(clientMessageId);
    const normalizedMediaAssetId = normalizeConversationId(mediaAssetId);
    if (!normalizedConversationId) {
      return invalidRequest('A valid conversation id is required.');
    }
    if (!normalizedClientMessageId) {
      return invalidRequest('A valid client message id is required.');
    }
    if (!normalizedMediaAssetId) {
      return invalidRequest('A valid media asset id is required.');
    }

    const normalizedCaption = caption.trim();
    if (normalizedCaption.length > maximumTextMessageLength) {
      return invalidRequest(`Image captions cannot exceed ${maximumTextMessageLength} characters.`);
    }

    const normalizedReplyToMessageId = normalizeOptionalId(
      replyToMessageId,
      'A valid reply message id is required.',
    );
    if (normalizedReplyToMessageId instanceof RangeError) {
      return throwError(() => normalizedReplyToMessageId);
    }

    const request: SendImageMessageRequest = {
      clientMessageId: normalizedClientMessageId,
      mediaAssetId: normalizedMediaAssetId,
      caption: normalizedCaption || null,
      replyToMessageId: normalizedReplyToMessageId,
    };
    return this.http.post<ConversationMessage>(
      this.urls.build(`/conversations/${normalizedConversationId}/messages/image`),
      request,
    );
  }

  loadImageContent(mediaAssetId: string): Observable<Blob> {
    const normalizedMediaAssetId = normalizeConversationId(mediaAssetId);
    if (!normalizedMediaAssetId) {
      return invalidRequest('A valid media asset id is required.');
    }

    return this.http.get(this.urls.build(`/media/images/${normalizedMediaAssetId}/content`), {
      responseType: 'blob',
    });
  }

  editTextMessage(
    conversationId: string,
    messageId: string,
    text: string,
  ): Observable<ConversationMessage> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    const normalizedMessageId = normalizeConversationId(messageId);
    const normalizedText = text.trim();
    if (!normalizedConversationId) {
      return invalidRequest('A valid conversation id is required.');
    }
    if (!normalizedMessageId) {
      return invalidRequest('A valid message id is required.');
    }
    if (!normalizedText || normalizedText.length > maximumTextMessageLength) {
      return invalidRequest('Edited text must contain between 1 and 4000 characters.');
    }

    const request: EditTextMessageRequest = { text: normalizedText };
    return this.http.patch<ConversationMessage>(
      this.urls.build(`/conversations/${normalizedConversationId}/messages/${normalizedMessageId}`),
      request,
    );
  }

  deleteMessage(conversationId: string, messageId: string): Observable<void> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    const normalizedMessageId = normalizeConversationId(messageId);
    if (!normalizedConversationId) {
      return invalidRequest('A valid conversation id is required.');
    }
    if (!normalizedMessageId) {
      return invalidRequest('A valid message id is required.');
    }

    return this.http.delete<void>(
      this.urls.build(`/conversations/${normalizedConversationId}/messages/${normalizedMessageId}`),
    );
  }

  deleteUnattachedImage(mediaAssetId: string): Observable<void> {
    const normalizedMediaAssetId = normalizeConversationId(mediaAssetId);
    if (!normalizedMediaAssetId) {
      return invalidRequest('A valid media asset id is required.');
    }

    return this.http.delete<void>(this.urls.build(`/media/images/${normalizedMediaAssetId}`));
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

function normalizeOptionalId(value: string | null, message: string): string | null | RangeError {
  if (value === null) {
    return null;
  }
  return normalizeConversationId(value) ?? new RangeError(message);
}
