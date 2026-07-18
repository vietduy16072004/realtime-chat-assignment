import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { distinctUntilChanged, map } from 'rxjs';

import { AuthFacade } from '../../../auth/data-access/auth.facade';
import {
  ConversationMessagesFacade,
  MessageOperationCancelledError,
} from '../../data-access/conversation-messages.facade';
import {
  ConversationOperationCancelledError,
  ConversationsFacade,
} from '../../data-access/conversations.facade';
import { normalizeConversationId } from '../../models/conversation-id';
import {
  conversationIdRouteParam,
  conversationRouteCommands,
} from '../../routing/conversation-workspace-route';
import { ConversationList } from '../../ui/conversation-list/conversation-list';
import { ConversationSelection } from '../../ui/conversation-selection/conversation-selection';
import { DirectChatSearch } from '../../ui/direct-chat-search/direct-chat-search';
import {
  GroupConversationComposer,
  GroupConversationFormValue,
} from '../../ui/group-conversation-composer/group-conversation-composer';
import { MessageTimeline } from '../../ui/message-timeline/message-timeline';
import { TextMessageComposer } from '../../ui/text-message-composer/text-message-composer';

type ConversationComposerMode = 'none' | 'direct' | 'group';

@Component({
  selector: 'app-conversation-workspace-page',
  imports: [
    ConversationList,
    ConversationSelection,
    DirectChatSearch,
    GroupConversationComposer,
    MessageTimeline,
    TextMessageComposer,
  ],
  templateUrl: './conversation-workspace-page.html',
  styleUrl: './conversation-workspace-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationWorkspacePage implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private returnFocusElement: HTMLElement | null = null;
  readonly auth = inject(AuthFacade);
  readonly conversationState = inject(ConversationsFacade);
  readonly messageState = inject(ConversationMessagesFacade);
  readonly currentUserId = computed(() => this.auth.currentUser()?.id ?? null);
  readonly messageDraft = signal('');
  readonly composerMode = signal<ConversationComposerMode>('none');
  readonly directChatSearchOpen = computed(() => this.composerMode() === 'direct');
  readonly groupConversationComposerOpen = computed(() => this.composerMode() === 'group');
  readonly logoutInFlight = signal(false);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => {
          const conversationId = params.get(conversationIdRouteParam);
          return conversationId === null ? null : normalizeConversationId(conversationId);
        }),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((conversationId) => {
        this.conversationState.setSelectedConversationId(conversationId);
        this.messageState.setActiveConversationId(conversationId);
        this.messageDraft.set('');
        this.messageState.clearSendError();
      });
    this.conversationState.loadConversations();
  }

  openDirectChatSearch(): void {
    this.openComposer('direct');
  }

  closeDirectChatSearch(): void {
    this.closeComposer('direct');
  }

  openGroupConversationComposer(): void {
    this.openComposer('group');
  }

  closeGroupConversationComposer(): void {
    this.closeComposer('group');
  }

  selectConversation(conversationId: string): void {
    void this.navigateToConversation(conversationId);
  }

  retrySearch(query: string): void {
    this.conversationState.setSearchQuery(query);
  }

  async startDirectChat(userId: string): Promise<void> {
    try {
      const conversation = await this.conversationState.createDirectConversation(userId);
      const navigated = await this.navigateToConversation(conversation.id);
      if (!navigated) {
        this.synchronizeSelectionFromRoute();
        return;
      }
      this.closeDirectChatSearch();
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) {
        return;
      }
      // API and validation failures are exposed through the facade's safe feature error state.
    }
  }

  async startGroupConversation(value: GroupConversationFormValue): Promise<void> {
    try {
      const conversation = await this.conversationState.createGroupConversation(
        value.title,
        value.memberUserIds,
      );
      const navigated = await this.navigateToConversation(conversation.id);
      if (!navigated) {
        this.synchronizeSelectionFromRoute();
        return;
      }
      this.closeGroupConversationComposer();
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) {
        return;
      }
      // API and validation failures are exposed through the facade's safe feature error state.
    }
  }

  async sendTextMessage(text: string): Promise<void> {
    try {
      await this.messageState.sendText(text);
      this.messageDraft.set('');
    } catch (error: unknown) {
      if (error instanceof MessageOperationCancelledError) {
        return;
      }
      // Safe validation and transport errors are exposed by the messaging facade.
    }
  }

  async selectImage(file: File): Promise<void> {
    try {
      await this.messageState.selectImage(file);
    } catch {
      // Safe validation failures are exposed by the messaging facade.
    }
  }

  removeSelectedImage(): void {
    this.messageState.removeSelectedImage();
  }

  async sendImageMessage(caption: string): Promise<void> {
    try {
      await this.messageState.sendImage(caption);
      this.messageDraft.set('');
    } catch (error: unknown) {
      if (error instanceof MessageOperationCancelledError) {
        return;
      }
      // Safe upload and send failures are exposed by the messaging facade.
    }
  }

  async logout(): Promise<void> {
    if (this.logoutInFlight()) {
      return;
    }

    this.logoutInFlight.set(true);
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/auth/login');
    } finally {
      this.logoutInFlight.set(false);
    }
  }

  private async navigateToConversation(conversationId: string): Promise<boolean> {
    try {
      return await this.router.navigate(conversationRouteCommands(conversationId));
    } catch {
      return false;
    }
  }

  private openComposer(mode: Exclude<ConversationComposerMode, 'none'>): void {
    if (this.composerMode() !== 'none') {
      return;
    }

    const activeElement = this.document.activeElement;
    this.returnFocusElement = activeElement instanceof HTMLElement ? activeElement : null;
    this.composerMode.set(mode);
  }

  private closeComposer(mode: Exclude<ConversationComposerMode, 'none'>): void {
    if (this.composerMode() !== mode) {
      return;
    }

    const returnFocusElement = this.returnFocusElement;
    this.returnFocusElement = null;
    this.composerMode.set('none');
    this.conversationState.clearSearch();
    returnFocusElement?.focus();
  }

  private synchronizeSelectionFromRoute(): void {
    this.conversationState.setSelectedConversationId(
      this.route.snapshot.paramMap.get(conversationIdRouteParam),
    );
  }
}
