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

import { ConversationsFeatureError } from '../../data-access/conversations.facade';
import { UserSearchResult } from '../../models/user-search.models';

@Component({
  selector: 'app-direct-chat-search',
  templateUrl: './direct-chat-search.html',
  styleUrl: './direct-chat-search.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DirectChatSearch implements AfterViewInit {
  @ViewChild('searchInput', { static: true }) private searchInput?: ElementRef<HTMLInputElement>;
  @Input() query = '';
  @Input() results: readonly UserSearchResult[] = [];
  @Input() searching = false;
  @Input() searchError: ConversationsFeatureError | null = null;
  @Input() creatingTargetUserId: string | null = null;
  @Input() createError: ConversationsFeatureError | null = null;
  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly queryChanged = new EventEmitter<string>();
  @Output() readonly retrySearch = new EventEmitter<string>();
  @Output() readonly startChat = new EventEmitter<string>();

  ngAfterViewInit(): void {
    this.searchInput?.nativeElement.focus();
  }

  onQueryInput(event: Event): void {
    this.queryChanged.emit((event.target as HTMLInputElement).value);
  }

  queryIsSearchable(): boolean {
    return this.query.trim().length >= 2;
  }

  createIsBusy(): boolean {
    return this.creatingTargetUserId !== null;
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (!this.createIsBusy()) {
      this.closed.emit();
    }
  }
}
