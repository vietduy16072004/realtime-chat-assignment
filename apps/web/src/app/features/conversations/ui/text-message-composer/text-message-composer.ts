import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import {
  MessagesFeatureError,
  SelectedImageAttachment,
} from '../../data-access/conversation-messages.facade';
import { maximumTextMessageLength } from '../../data-access/messages-api.service';
import { acceptedImageTypes } from '../../models/image-file-validation';
import { ConversationMessage } from '../../models/message.models';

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
  @Input() selectedImage: SelectedImageAttachment | null = null;
  @Input() imageValidating = false;
  @Input() imageUploading = false;
  @Input() imageSending = false;
  @Input() imageError: MessagesFeatureError | null = null;
  @Input() replyTarget: ConversationMessage | null = null;
  @Input() canRetryText = false;

  @Output() readonly draftChanged = new EventEmitter<string>();
  @Output() readonly submitted = new EventEmitter<string>();
  @Output() readonly imageSelected = new EventEmitter<File>();
  @Output() readonly aiImageRequested = new EventEmitter<void>();
  @Output() readonly imageRemoved = new EventEmitter<void>();
  @Output() readonly imageSubmitted = new EventEmitter<string>();
  @Output() readonly errorDismissed = new EventEmitter<void>();
  @Output() readonly imageErrorDismissed = new EventEmitter<void>();
  @Output() readonly replyCancelled = new EventEmitter<void>();
  @Output() readonly retryRequested = new EventEmitter<void>();

  readonly maximumLength = maximumTextMessageLength;
  readonly acceptedImageTypes = acceptedImageTypes;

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

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (file) {
      this.imageSelected.emit(file);
    }
  }

  canSubmit(): boolean {
    const normalizedLength = this.draft.trim().length;
    if (this.busy()) {
      return false;
    }
    return this.selectedImage
      ? normalizedLength <= this.maximumLength
      : normalizedLength > 0 && normalizedLength <= this.maximumLength;
  }

  busy(): boolean {
    return this.sending || this.imageValidating || this.imageUploading || this.imageSending;
  }

  formatFileSize(sizeBytes: number): string {
    return sizeBytes < 1024 * 1024
      ? `${Math.max(1, Math.round(sizeBytes / 1024))} KB`
      : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  replyLabel(): string {
    const target = this.replyTarget;
    if (!target) return '';
    const sender = target.sender.username.trim() || target.sender.email.trim() || 'Unknown sender';
    if (target.isDeleted) return `${sender}: Message deleted`;
    if (target.type === 'Image') return `${sender}: Photo${target.text ? ` — ${target.text}` : ''}`;
    return `${sender}: ${target.text ?? 'Message'}`;
  }

  dismissError(): void {
    if (this.imageError) {
      this.imageErrorDismissed.emit();
    } else {
      this.errorDismissed.emit();
    }
  }

  submit(event: Event): void {
    event.preventDefault();
    this.emitSubmission();
  }

  private emitSubmission(): void {
    if (this.canSubmit()) {
      const normalizedDraft = this.draft.trim();
      if (this.selectedImage) {
        this.imageSubmitted.emit(normalizedDraft);
      } else {
        this.submitted.emit(normalizedDraft);
      }
    }
  }
}
