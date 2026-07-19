import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  ViewChild,
} from '@angular/core';

import { ConversationsFeatureError } from '../../data-access/conversations.facade';
import { UserSearchResult } from '../../models/user-search.models';

@Component({
  selector: 'app-group-member-adder',
  templateUrl: './group-member-adder.html',
  styleUrl: './group-member-adder.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupMemberAdder implements AfterViewInit {
  @ViewChild('searchInput', { static: true })
  private searchInput?: ElementRef<HTMLInputElement>;

  @Input() query = '';
  @Input() results: readonly UserSearchResult[] = [];
  @Input() searching = false;
  @Input() searchError: ConversationsFeatureError | null = null;
  @Input() addingUserId: string | null = null;
  @Input() addError: ConversationsFeatureError | null = null;

  @Output() readonly queryChanged = new EventEmitter<string>();
  @Output() readonly retrySearch = new EventEmitter<void>();
  @Output() readonly addMember = new EventEmitter<string>();
  @Output() readonly closed = new EventEmitter<void>();

  ngAfterViewInit(): void {
    queueMicrotask(() => this.searchInput?.nativeElement.focus());
  }

  onQueryInput(event: Event): void {
    this.queryChanged.emit((event.target as HTMLInputElement).value);
  }

  queryIsSearchable(): boolean {
    return this.query.trim().length >= 2;
  }

  adding(): boolean {
    return this.addingUserId !== null;
  }
}
