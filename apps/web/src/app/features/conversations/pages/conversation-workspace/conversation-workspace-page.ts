import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ViewChild,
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
import { ConversationMessage } from '../../models/message.models';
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
import { AiImageDialog } from '../../ui/ai-image-dialog/ai-image-dialog';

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
    AiImageDialog,
  ],
  templateUrl: './conversation-workspace-page.html',
  styleUrl: './conversation-workspace-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationWorkspacePage implements OnInit {
  @ViewChild(ConversationSelection)
  private conversationSelection?: ConversationSelection;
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
  readonly aiImageDialogOpen = signal(false);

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
        this.aiImageDialogOpen.set(false);
      });
    this.conversationState.loadConversations();

    this.messageState.conversationRemoved
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.messageDraft.set('');
        this.conversationSelection?.closeInformation(false);
        void this.router.navigate(['/app']);
      });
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

  returnToConversationList(): void {
    void this.router.navigate(['/app']);
  }

  retrySearch(query: string): void {
    this.conversationState.setSearchQuery(query);
  }

  openAddMemberSearch(): void {
    this.conversationState.clearSearch();
    this.conversationState.clearAddGroupMemberError();
  }

  closeAddMemberSearch(): void {
    this.conversationState.clearSearch();
    this.conversationState.clearAddGroupMemberError();
  }

  async addGroupMember(userId: string): Promise<void> {
    const conversationId = this.conversationState.selectedConversationId();
    if (conversationId === null) {
      return;
    }

    try {
      await this.conversationState.addGroupMember(conversationId, userId);
      this.conversationState.clearSearch();
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) {
        return;
      }
      // Safe validation, authorization, and transport failures are exposed by the facade.
    }
  }

  async removeGroupMember(userId: string): Promise<void> {
    const conversationId = this.conversationState.selectedConversationId();
    if (conversationId === null) return;

    try {
      await this.conversationState.removeGroupMember(conversationId, userId);
      this.conversationSelection?.completeManagementOperation();
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) return;
    }
  }

  async transferGroupOwnership(userId: string): Promise<void> {
    const conversationId = this.conversationState.selectedConversationId();
    if (conversationId === null) return;

    try {
      await this.conversationState.transferGroupOwnership(conversationId, userId);
      this.conversationSelection?.completeManagementOperation();
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) return;
    }
  }

  async leaveGroup(): Promise<void> {
    const conversationId = this.conversationState.selectedConversationId();
    if (conversationId === null) return;

    try {
      await this.conversationState.leaveGroup(conversationId);
      this.conversationSelection?.completeManagementOperation();
      this.conversationSelection?.closeInformation(false);
      this.messageState.setActiveConversationId(null);
      this.messageDraft.set('');
      await this.router.navigate(['/app']);
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) return;
    }
  }

  async renameGroup(title: string): Promise<void> {
    const conversationId = this.conversationState.selectedConversationId();
    if (!conversationId) return;
    try {
      await this.conversationState.renameGroup(conversationId, title);
      this.conversationSelection?.completeRename();
    } catch (error: unknown) {
      if (error instanceof ConversationOperationCancelledError) return;
    }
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

  async retryTextMessage(): Promise<void> {
    try {
      await this.messageState.retryText();
      this.messageDraft.set('');
    } catch (error: unknown) {
      if (error instanceof MessageOperationCancelledError) return;
    }
  }

  startReply(message: ConversationMessage): void {
    this.messageState.startReply(message);
  }

  async saveMessageEdit(): Promise<void> {
    try {
      await this.messageState.saveEdit();
    } catch (error: unknown) {
      if (error instanceof MessageOperationCancelledError) return;
    }
  }

  async confirmMessageDelete(): Promise<void> {
    try {
      await this.messageState.confirmDelete();
    } catch (error: unknown) {
      if (error instanceof MessageOperationCancelledError) return;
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

  openAiImageDialog(): void {
    if (this.messageState.activeConversationId()) this.aiImageDialogOpen.set(true);
  }

  closeAiImageDialog(): void {
    this.aiImageDialogOpen.set(false);
  }

  acceptAiImageMessage(message: ConversationMessage): void {
    this.messageState.acceptSentImage(message);
    this.aiImageDialogOpen.set(false);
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
