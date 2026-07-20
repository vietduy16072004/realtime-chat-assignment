import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';

import {
  ConversationsFeatureError,
  GroupManagementOperationType,
} from '../../data-access/conversations.facade';
import { ConversationMember, ConversationSummary } from '../../models/conversation.models';
import { normalizeConversationId } from '../../models/conversation-id';
import {
  conversationDisplayTitle,
  getConversationMemberCount,
  getConversationMemberRoleLabel,
  getCurrentUserConversationRole,
  getDisplayedConversationMembers,
} from '../../presentation/conversation-display';
import { RealtimeConnectionState, UserPresenceState } from '../../realtime/chat-realtime.service';
import { UserSearchResult } from '../../models/user-search.models';
import { GroupMemberAdder } from '../group-member-adder/group-member-adder';
import { GroupManagementConfirmation } from '../group-management-confirmation/group-management-confirmation';

@Component({
  selector: 'app-conversation-selection',
  imports: [GroupMemberAdder, GroupManagementConfirmation],
  templateUrl: './conversation-selection.html',
  styleUrl: './conversation-selection.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationSelection implements OnChanges {
  @ViewChild('informationButton')
  private informationButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('informationClose')
  private informationClose?: ElementRef<HTMLButtonElement>;
  @ViewChild('renameButton') private renameButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('renameInput') private renameInput?: ElementRef<HTMLInputElement>;

  @Input() selectedConversationId: string | null = null;
  @Input() conversation: ConversationSummary | null = null;
  @Input() currentUserId: string | null = null;
  @Input() loading = false;
  @Input() error: ConversationsFeatureError | null = null;
  @Input() connectionState: RealtimeConnectionState = 'disconnected';
  @Input() memberSearchQuery = '';
  @Input() memberSearchResults: readonly UserSearchResult[] = [];
  @Input() memberSearching = false;
  @Input() memberSearchError: ConversationsFeatureError | null = null;
  @Input() addingMemberUserId: string | null = null;
  @Input() addMemberError: ConversationsFeatureError | null = null;
  @Input() removingUserId: string | null = null;
  @Input() transferTargetUserId: string | null = null;
  @Input() leaveGroupLoading = false;
  @Input() groupManagementError: ConversationsFeatureError | null = null;
  @Input() renameGroupLoading = false;
  @Input() presenceByUserId: Readonly<Record<string, UserPresenceState>> = {};
  @Output() readonly retry = new EventEmitter<void>();
  @Output() readonly newChat = new EventEmitter<void>();
  @Output() readonly back = new EventEmitter<void>();
  @Output() readonly retryConnection = new EventEmitter<void>();
  @Output() readonly addMemberSearchOpened = new EventEmitter<void>();
  @Output() readonly addMemberSearchClosed = new EventEmitter<void>();
  @Output() readonly memberSearchChanged = new EventEmitter<string>();
  @Output() readonly retryMemberSearch = new EventEmitter<void>();
  @Output() readonly addMember = new EventEmitter<string>();
  @Output() readonly removeMember = new EventEmitter<string>();
  @Output() readonly transferOwnership = new EventEmitter<string>();
  @Output() readonly leaveGroup = new EventEmitter<void>();
  @Output() readonly groupManagementCancelled = new EventEmitter<void>();
  @Output() readonly renameGroup = new EventEmitter<string>();

  readonly informationOpen = signal(false);
  readonly aiInformationOpen = signal(false);
  readonly addingMemberOpen = signal(false);
  readonly renamingOpen = signal(false);
  readonly renameDraft = signal('');
  readonly memberMenuUserId = signal<string | null>(null);
  readonly confirmation = signal<{
    readonly type: GroupManagementOperationType;
    readonly target: ConversationMember | null;
  } | null>(null);
  private confirmationReturnFocus: HTMLElement | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    const selectedIdChange = changes['selectedConversationId'];
    if (selectedIdChange && !selectedIdChange.firstChange) {
      this.closeRename(true, false);
      this.closeInformation(false);
      this.aiInformationOpen.set(false);
    }
    if (changes['conversation'] && !this.canAddMembers()) {
      this.memberMenuUserId.set(null);
      this.closeAddMemberSearch();
      if (this.confirmation()?.type !== 'leave') {
        this.closeConfirmation(false);
      }
    }
  }

  toggleInformation(): void {
    if (this.informationOpen()) {
      this.closeInformation();
      return;
    }

    this.informationOpen.set(true);
    queueMicrotask(() => this.informationClose?.nativeElement.focus());
  }

  closeInformation(restoreFocus = true): void {
    if (!this.informationOpen()) {
      return;
    }

    this.informationOpen.set(false);
    this.closeAddMemberSearch();
    this.closeConfirmation(false);
    this.closeRename(true);
    this.memberMenuUserId.set(null);
    if (restoreFocus) {
      queueMicrotask(() => this.informationButton?.nativeElement.focus());
    }
  }

  @HostListener('document:keydown.escape')
  closeInformationOnEscape(): void {
    if (this.memberMenuUserId() !== null) {
      this.memberMenuUserId.set(null);
      return;
    }
    if (this.renamingOpen()) {
      this.closeRename();
      return;
    }
    if (this.confirmation()) {
      return;
    }
    if (this.aiInformationOpen()) {
      this.aiInformationOpen.set(false);
      return;
    }
    this.closeInformation();
  }

  title(): string {
    return this.conversation
      ? conversationDisplayTitle(this.conversation, this.currentUserId)
      : 'Conversation';
  }

  memberCountLabel(): string {
    const count = this.conversation ? getConversationMemberCount(this.conversation) : 0;
    return `${count} ${count === 1 ? 'member' : 'members'}`;
  }

  currentUserRoleLabel(): string | null {
    return this.conversation
      ? getCurrentUserConversationRole(this.conversation, this.currentUserId)
      : null;
  }

  displayedMembers(): readonly ConversationMember[] {
    if (this.conversation === null) {
      return [];
    }

    return this.conversation.type === 'Group'
      ? getDisplayedConversationMembers(this.conversation, this.currentUserId)
      : this.conversation.activeMembers;
  }

  memberRoleLabel(member: ConversationMember): string {
    return getConversationMemberRoleLabel(member.role);
  }

  hasAiAssistant(): boolean {
    return (
      this.conversation?.type === 'Group' &&
      this.conversation.activeMembers.some((member) => member.isAiAssistant === true)
    );
  }

  toggleAiInformation(): void {
    this.aiInformationOpen.update((open) => !open);
  }

  canAddMembers(): boolean {
    return this.conversation?.type === 'Group' && this.currentUserRoleLabel() === 'Owner';
  }

  openRename(): void {
    if (!this.canAddMembers() || this.renamingOpen()) return;
    this.renamingOpen.set(true);
    this.renameDraft.set(this.conversation?.title ?? '');
    queueMicrotask(() => this.renameInput?.nativeElement.focus());
  }

  closeRename(force = false, restoreFocus = true): void {
    if (this.renameGroupLoading && !force) return;
    this.renamingOpen.set(false);
    this.renameDraft.set('');
    if (restoreFocus) queueMicrotask(() => this.renameButton?.nativeElement.focus());
  }

  submitRename(event: Event): void {
    event.preventDefault();
    const title = this.renameDraft().trim();
    if (title && title.length <= 200 && title !== this.conversation?.title?.trim()) {
      this.renameGroup.emit(title);
    }
  }

  onRenameInput(event: Event): void {
    this.renameDraft.set((event.target as HTMLInputElement).value);
  }

  completeRename(): void {
    this.renamingOpen.set(false);
    this.renameDraft.set('');
    queueMicrotask(() => this.renameButton?.nativeElement.focus());
  }

  presenceLabel(member: ConversationMember): string {
    const userId = normalizeConversationId(member.userId);
    const presence = userId ? this.presenceByUserId[userId] : undefined;
    return presence ? (presence.status === 'online' ? 'Online' : 'Offline') : 'Presence unknown';
  }

  directPresenceLabel(): string | null {
    if (this.conversation?.type !== 'Direct') return null;
    const currentUserId = normalizeConversationId(this.currentUserId ?? '');
    const peer = this.conversation.activeMembers.find(
      (member) => normalizeConversationId(member.userId) !== currentUserId,
    );
    return peer ? this.presenceLabel(peer) : 'Presence unknown';
  }

  openAddMemberSearch(): void {
    if (!this.canAddMembers() || this.addingMemberOpen()) {
      return;
    }

    this.addingMemberOpen.set(true);
    this.addMemberSearchOpened.emit();
  }

  closeAddMemberSearch(): void {
    if (!this.addingMemberOpen()) {
      return;
    }

    this.addingMemberOpen.set(false);
    this.addMemberSearchClosed.emit();
  }

  canManageMember(member: ConversationMember): boolean {
    return this.canAddMembers() && member.role === 'Member';
  }

  isMemberMenuOpen(member: ConversationMember): boolean {
    return this.memberMenuUserId() === normalizeConversationId(member.userId);
  }

  toggleMemberMenu(member: ConversationMember, event: Event): void {
    event.stopPropagation();
    if (!this.canManageMember(member)) return;
    const userId = normalizeConversationId(member.userId);
    this.memberMenuUserId.update((openUserId) => (openUserId === userId ? null : userId));
  }

  @HostListener('document:click')
  closeMemberMenu(): void {
    this.memberMenuUserId.set(null);
  }

  openConfirmation(
    type: GroupManagementOperationType,
    target: ConversationMember | null,
    event: Event,
  ): void {
    if (type !== 'leave' && (!target || !this.canManageMember(target))) return;
    if (type === 'leave' && this.currentUserRoleLabel() !== 'Member') return;
    this.memberMenuUserId.set(null);
    const currentTarget = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.confirmationReturnFocus =
      currentTarget
        ?.closest('.selection__member-menu')
        ?.querySelector<HTMLButtonElement>('.selection__member-menu-trigger') ?? currentTarget;
    this.confirmation.set({ type, target });
  }

  confirmManagementOperation(): void {
    const confirmation = this.confirmation();
    if (!confirmation || this.managementLoading()) return;
    if (confirmation.type === 'remove' && confirmation.target) {
      this.removeMember.emit(confirmation.target.userId);
    } else if (confirmation.type === 'transfer' && confirmation.target) {
      this.transferOwnership.emit(confirmation.target.userId);
    } else if (confirmation.type === 'leave') {
      this.leaveGroup.emit();
    }
  }

  closeConfirmation(restoreFocus = true): void {
    if (!this.confirmation() || this.managementLoading()) return;
    this.confirmation.set(null);
    this.groupManagementCancelled.emit();
    if (restoreFocus) queueMicrotask(() => this.confirmationReturnFocus?.focus());
  }

  completeManagementOperation(): void {
    this.confirmation.set(null);
    this.confirmationReturnFocus = null;
  }

  managementLoading(): boolean {
    const type = this.confirmation()?.type;
    return type === 'remove'
      ? this.removingUserId !== null
      : type === 'transfer'
        ? this.transferTargetUserId !== null
        : type === 'leave' && this.leaveGroupLoading;
  }
}
