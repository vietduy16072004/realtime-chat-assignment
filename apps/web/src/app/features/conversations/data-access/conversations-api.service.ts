import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { ApiUrlBuilder } from '../../../core/http/api-url-builder';
import {
  AddGroupMemberRequest,
  ConversationDetail,
  ConversationSummary,
  CreateDirectConversationRequest,
  CreateGroupConversationRequest,
  TransferGroupOwnershipRequest,
  UpdateGroupTitleRequest,
} from '../models/conversation.models';
import { normalizeConversationId } from '../models/conversation-id';

const maximumGroupTitleLength = 200;

@Injectable({ providedIn: 'root' })
export class ConversationsApi {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlBuilder);

  listConversations(): Observable<readonly ConversationSummary[]> {
    return this.http.get<readonly ConversationSummary[]>(this.urls.build('/conversations'));
  }

  getConversation(conversationId: string): Observable<ConversationDetail> {
    const normalizedId = normalizeConversationId(conversationId);
    if (!normalizedId) {
      return invalidId('A valid conversation id is required.');
    }

    return this.http.get<ConversationDetail>(
      this.urls.build(`/conversations/${encodeURIComponent(normalizedId)}`),
    );
  }

  createDirectConversation(otherUserId: string): Observable<ConversationDetail> {
    const normalizedId = normalizeConversationId(otherUserId);
    if (!normalizedId) {
      return invalidId('A valid target user id is required.');
    }

    const request: CreateDirectConversationRequest = { otherUserId: normalizedId };
    return this.http.post<ConversationDetail>(this.urls.build('/conversations/direct'), request);
  }

  createGroupConversation(
    title: string,
    memberUserIds: readonly string[],
  ): Observable<ConversationDetail> {
    const normalizedTitle = normalizeGroupTitle(title);
    if (!normalizedTitle) {
      return validationError('A group title containing at most 200 characters is required.');
    }

    if (memberUserIds.length === 0) {
      return validationError('At least one group member is required.');
    }

    const normalizedMemberIds: string[] = [];
    const uniqueMemberIds = new Set<string>();
    for (const memberUserId of memberUserIds) {
      const normalizedId = normalizeConversationId(memberUserId);
      if (!normalizedId) {
        return invalidId('Every group member must have a valid user id.');
      }

      if (!uniqueMemberIds.has(normalizedId)) {
        uniqueMemberIds.add(normalizedId);
        normalizedMemberIds.push(normalizedId);
      }
    }

    const request: CreateGroupConversationRequest = {
      title: normalizedTitle,
      memberUserIds: normalizedMemberIds,
    };
    return this.http.post<ConversationDetail>(this.urls.build('/conversations/groups'), request);
  }

  updateGroupTitle(conversationId: string, title: string): Observable<ConversationDetail> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidId('A valid conversation id is required.');
    }

    const normalizedTitle = normalizeGroupTitle(title);
    if (!normalizedTitle) {
      return validationError('A group title containing at most 200 characters is required.');
    }

    const request: UpdateGroupTitleRequest = { title: normalizedTitle };
    return this.http.patch<ConversationDetail>(
      this.urls.build(`/conversations/${normalizedConversationId}/title`),
      request,
    );
  }

  addGroupMember(conversationId: string, userId: string): Observable<ConversationDetail> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidId('A valid conversation id is required.');
    }

    const normalizedUserId = normalizeConversationId(userId);
    if (!normalizedUserId) {
      return invalidId('A valid user id is required.');
    }

    const request: AddGroupMemberRequest = { userId: normalizedUserId };
    return this.http.post<ConversationDetail>(
      this.urls.build(`/conversations/${normalizedConversationId}/members`),
      request,
    );
  }

  removeGroupMember(conversationId: string, userId: string): Observable<void> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidId('A valid conversation id is required.');
    }

    const normalizedUserId = normalizeConversationId(userId);
    if (!normalizedUserId) {
      return invalidId('A valid user id is required.');
    }

    return this.http.delete<void>(
      this.urls.build(`/conversations/${normalizedConversationId}/members/${normalizedUserId}`),
    );
  }

  transferGroupOwnership(
    conversationId: string,
    newOwnerUserId: string,
  ): Observable<void> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidId('A valid conversation id is required.');
    }

    const normalizedNewOwnerUserId = normalizeConversationId(newOwnerUserId);
    if (!normalizedNewOwnerUserId) {
      return invalidId('A valid new owner user id is required.');
    }

    const request: TransferGroupOwnershipRequest = {
      newOwnerUserId: normalizedNewOwnerUserId,
    };
    return this.http.post<void>(
      this.urls.build(`/conversations/${normalizedConversationId}/transfer-ownership`),
      request,
    );
  }

  leaveGroup(conversationId: string): Observable<void> {
    const normalizedConversationId = normalizeConversationId(conversationId);
    if (!normalizedConversationId) {
      return invalidId('A valid conversation id is required.');
    }

    return this.http.post<void>(
      this.urls.build(`/conversations/${normalizedConversationId}/leave`),
      null,
    );
  }
}

function normalizeGroupTitle(title: string): string | null {
  const normalizedTitle = title.trim();
  return normalizedTitle && normalizedTitle.length <= maximumGroupTitleLength
    ? normalizedTitle
    : null;
}

function invalidId(message: string): Observable<never> {
  return throwError(() => new RangeError(message));
}

function validationError(message: string): Observable<never> {
  return throwError(() => new RangeError(message));
}
