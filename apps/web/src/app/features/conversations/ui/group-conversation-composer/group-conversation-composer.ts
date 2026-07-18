import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  signal,
} from '@angular/core';

import { ConversationsFeatureError } from '../../data-access/conversations.facade';
import { UserSearchResult } from '../../models/user-search.models';

export interface GroupConversationFormValue {
  readonly title: string;
  readonly memberUserIds: readonly string[];
}

@Component({
  selector: 'app-group-conversation-composer',
  imports: [],
  templateUrl: './group-conversation-composer.html',
  styleUrl: './group-conversation-composer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupConversationComposer implements AfterViewInit {
  @ViewChild('titleInput', { static: true })
  private readonly titleInput?: ElementRef<HTMLInputElement>;

  @Input() query = '';
  @Input() results: readonly UserSearchResult[] = [];
  @Input() searching = false;
  @Input() searchError: ConversationsFeatureError | null = null;
  @Input() creating = false;
  @Input() createError: ConversationsFeatureError | null = null;

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly queryChanged = new EventEmitter<string>();
  @Output() readonly retrySearch = new EventEmitter<void>();
  @Output() readonly createGroup = new EventEmitter<GroupConversationFormValue>();

  readonly title = signal('');
  readonly selectedMembers = signal<readonly UserSearchResult[]>([]);

  ngAfterViewInit(): void {
    queueMicrotask(() => this.titleInput?.nativeElement.focus());
  }

  onTitleInput(event: Event): void {
    this.title.set((event.target as HTMLInputElement).value);
  }

  onQueryInput(event: Event): void {
    this.queryChanged.emit((event.target as HTMLInputElement).value);
  }

  selectMember(user: UserSearchResult): void {
    if (this.creating || this.isSelected(user.id)) {
      return;
    }

    this.selectedMembers.update((members) => [...members, user]);
  }

  removeMember(userId: string): void {
    if (this.creating) {
      return;
    }

    const target = this.memberKey(userId);
    this.selectedMembers.update((members) =>
      members.filter((member) => this.memberKey(member.id) !== target),
    );
  }

  isSelected(userId: string): boolean {
    const target = this.memberKey(userId);
    return this.selectedMembers().some((member) => this.memberKey(member.id) === target);
  }

  queryIsSearchable(): boolean {
    return this.query.trim().length >= 2;
  }

  canSubmit(): boolean {
    const titleLength = this.title().trim().length;
    return !this.creating && titleLength >= 1 && titleLength <= 200 && this.selectedMembers().length > 0;
  }

  submit(event: Event): void {
    event.preventDefault();

    if (!this.canSubmit()) {
      return;
    }

    this.createGroup.emit({
      title: this.title().trim(),
      memberUserIds: this.selectedMembers().map((member) => member.id),
    });
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (!this.creating) {
      this.closed.emit();
    }
  }

  private memberKey(userId: string): string {
    return userId.trim().toLowerCase();
  }
}
