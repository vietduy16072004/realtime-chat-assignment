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
} from '@angular/core';

import {
  ConversationsFeatureError,
  GroupManagementOperationType,
} from '../../data-access/conversations.facade';
import { ConversationMember } from '../../models/conversation.models';

@Component({
  selector: 'app-group-management-confirmation',
  templateUrl: './group-management-confirmation.html',
  styleUrl: './group-management-confirmation.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupManagementConfirmation implements AfterViewInit {
  @ViewChild('cancelButton', { static: true })
  private cancelButton?: ElementRef<HTMLButtonElement>;

  @Input({ required: true }) operation!: GroupManagementOperationType;
  @Input() target: ConversationMember | null = null;
  @Input() groupTitle = 'Group conversation';
  @Input() loading = false;
  @Input() error: ConversationsFeatureError | null = null;
  @Output() readonly cancelled = new EventEmitter<void>();
  @Output() readonly confirmed = new EventEmitter<void>();

  ngAfterViewInit(): void {
    queueMicrotask(() => this.cancelButton?.nativeElement.focus());
  }

  heading(): string {
    if (this.operation === 'remove') return 'Remove member';
    if (this.operation === 'transfer') return 'Transfer ownership';
    return 'Leave group';
  }

  confirmLabel(): string {
    if (this.loading) return 'Working...';
    if (this.operation === 'remove') return 'Remove member';
    if (this.operation === 'transfer') return 'Transfer ownership';
    return 'Leave group';
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (!this.loading) this.cancelled.emit();
  }
}
