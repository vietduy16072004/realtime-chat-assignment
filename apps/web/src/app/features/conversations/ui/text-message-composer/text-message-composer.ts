import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { MessagesFeatureError } from '../../data-access/conversation-messages.facade';
import { maximumTextMessageLength } from '../../data-access/messages-api.service';

@Component({
  selector: 'app-text-message-composer',
  templateUrl: './text-message-composer.html',
  styleUrl: './text-message-composer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextMessageComposer {
  @Input() draft = '';
  @Input() sending = false;
  @Input() error: MessagesFeatureError | null = null;

  @Output() readonly draftChanged = new EventEmitter<string>();
  @Output() readonly submitted = new EventEmitter<string>();
  @Output() readonly errorDismissed = new EventEmitter<void>();

  readonly maximumLength = maximumTextMessageLength;

  onDraftInput(event: Event): void {
    this.draftChanged.emit((event.target as HTMLTextAreaElement).value);
  }

  onDraftKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
      return;
    }

    event.preventDefault();
    this.emitSubmission();
  }

  canSubmit(): boolean {
    const normalizedLength = this.draft.trim().length;
    return !this.sending && normalizedLength > 0 && normalizedLength <= this.maximumLength;
  }

  submit(event: Event): void {
    event.preventDefault();
    this.emitSubmission();
  }

  private emitSubmission(): void {
    if (this.canSubmit()) {
      this.submitted.emit(this.draft.trim());
    }
  }
}
