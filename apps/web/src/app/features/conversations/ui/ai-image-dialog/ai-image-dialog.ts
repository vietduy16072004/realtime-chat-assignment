import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  OnInit,
  Output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ApiError } from '../../../../core/http/api-error';
import { MessagesApi, maximumAiImagePromptLength } from '../../data-access/messages-api.service';
import {
  AiImageGenerationStatus,
  AiImageStatusResponse,
  ConversationMessage,
  MediaAssetResponse,
  MessageMedia,
} from '../../models/message.models';
import { MessageImage } from '../message-image/message-image';

@Component({
  selector: 'app-ai-image-dialog',
  imports: [MessageImage],
  templateUrl: './ai-image-dialog.html',
  styleUrl: './ai-image-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiImageDialog implements OnInit, OnDestroy {
  @Input({ required: true }) conversationId = '';
  @Input() replyToMessageId: string | null = null;
  @Output() readonly sent = new EventEmitter<ConversationMessage>();
  @Output() readonly closed = new EventEmitter<void>();

  private readonly api = inject(MessagesApi);
  private cleanupAssetId: string | null = null;
  private attached = false;

  readonly maximumPromptLength = maximumAiImagePromptLength;
  readonly prompt = signal('');
  readonly generated = signal<MediaAssetResponse | null>(null);
  readonly generating = signal(false);
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  readonly status = signal<AiImageStatusResponse | null>(null);
  readonly statusLoading = signal(false);
  readonly statusError = signal<string | null>(null);

  ngOnInit(): void {
    void this.checkStatus();
  }

  ngOnDestroy(): void {
    const asset = this.generated();
    if (asset && !this.attached) void this.cleanup(asset.id);
  }

  updatePrompt(event: Event): void {
    this.prompt.set((event.target as HTMLTextAreaElement).value);
    this.error.set(null);
  }

  canGenerate(): boolean {
    const length = this.prompt().trim().length;
    const status = this.status();
    return (
      !this.busy() &&
      !this.statusLoading() &&
      status?.connectionStatus === 'connected' &&
      status.modelStatus === 'available' &&
      length > 0 &&
      length <= this.maximumPromptLength
    );
  }

  busy(): boolean {
    return this.generating() || this.sending();
  }

  previewMedia(): MessageMedia | null {
    const asset = this.generated();
    return asset
      ? {
          id: asset.id,
          originalFileName: asset.originalFileName,
          contentType: asset.contentType,
          sizeBytes: asset.sizeBytes,
          width: asset.width,
          height: asset.height,
          contentUrl: asset.contentUrl,
          mediaOrigin: asset.mediaOrigin,
          isAiGenerated: true,
        }
      : null;
  }

  async generate(): Promise<void> {
    if (!this.canGenerate()) return;
    this.generating.set(true);
    this.error.set(null);
    const previous = this.generated();
    try {
      const replacement = await firstValueFrom(this.api.generateAiImage(this.prompt()));
      this.updateGenerationStatus('available');
      this.generated.set(replacement);
      if (previous && previous.id !== replacement.id) await this.cleanup(previous.id);
    } catch (error: unknown) {
      const safe = safeGenerationError(error);
      this.updateGenerationStatus(safe.status);
      this.error.set(safe.message);
    } finally {
      this.generating.set(false);
    }
  }

  async checkStatus(): Promise<void> {
    if (this.statusLoading()) return;
    this.statusLoading.set(true);
    this.statusError.set(null);
    try {
      this.status.set(await firstValueFrom(this.api.getAiImageStatus()));
    } catch {
      this.status.set(null);
      this.statusError.set('OpenAI is temporarily unavailable.');
    } finally {
      this.statusLoading.set(false);
    }
  }

  statusMessage(): string {
    const status = this.status();
    if (!status) return this.statusError() ?? '';
    if (
      !status.enabled ||
      !status.configured ||
      status.connectionStatus === 'disabled' ||
      status.connectionStatus === 'notConfigured'
    ) {
      return 'AI image generation is not configured on the server.';
    }
    if (status.connectionStatus === 'invalidCredential') {
      return 'OpenAI authentication failed. Check the server configuration.';
    }
    if (status.connectionStatus === 'rateLimited') {
      return 'OpenAI connection checking is temporarily rate limited.';
    }
    if (status.connectionStatus === 'providerUnavailable') {
      return 'OpenAI is temporarily unavailable.';
    }
    if (status.modelStatus === 'unavailable') {
      return 'OpenAI connection succeeded, but the configured image model is not available to this project.';
    }
    if (status.modelStatus === 'unknown') {
      return 'OpenAI connection succeeded, but model visibility could not be checked.';
    }
    return 'OpenAI connection succeeded. Image generation has not been verified.';
  }

  async send(): Promise<void> {
    const asset = this.generated();
    if (!asset || this.busy()) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      const message = await firstValueFrom(
        this.api.sendImageMessage(
          this.conversationId,
          globalThis.crypto.randomUUID(),
          asset.id,
          '',
          this.replyToMessageId,
        ),
      );
      this.attached = true;
      this.generated.set(null);
      this.sent.emit(message);
      this.closed.emit();
    } catch {
      this.error.set(
        'The generated image could not be sent. Your preview is still available to retry.',
      );
    } finally {
      this.sending.set(false);
    }
  }

  async cancel(): Promise<void> {
    if (this.busy()) return;
    const asset = this.generated();
    this.generated.set(null);
    if (asset) await this.cleanup(asset.id);
    this.closed.emit();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.busy()) void this.cancel();
  }

  private async cleanup(assetId: string): Promise<void> {
    if (this.attached || this.cleanupAssetId === assetId) return;
    this.cleanupAssetId = assetId;
    try {
      await firstValueFrom(this.api.deleteUnattachedImage(assetId));
    } catch {
      // Cleanup is best effort; the server-side orphan policy remains the fallback.
    } finally {
      if (this.cleanupAssetId === assetId) this.cleanupAssetId = null;
    }
  }

  private updateGenerationStatus(generationStatus: AiImageGenerationStatus): void {
    const current = this.status();
    if (current) this.status.set({ ...current, generationStatus });
  }
}

function safeGenerationError(error: unknown): {
  readonly status: AiImageGenerationStatus;
  readonly message: string;
} {
  if (error instanceof RangeError) return { status: 'notVerified', message: error.message };
  const code = error instanceof ApiError ? error.problemDetails?.code : undefined;
  if (code === 'ai_image_quota_unavailable') {
    return {
      status: 'quotaUnavailable',
      message:
        'OpenAI connection succeeded, but this project has no available quota for image generation.',
    };
  }
  if (code === 'ai_image_verification_required') {
    return {
      status: 'verificationRequired',
      message:
        'OpenAI connection succeeded, but this project is not currently authorized to generate images.',
    };
  }
  if (code === 'ai_image_rate_limited') {
    return {
      status: 'rateLimited',
      message:
        'OpenAI image generation is temporarily rate limited. Please retry explicitly later.',
    };
  }
  return {
    status: 'providerUnavailable',
    message: 'OpenAI is temporarily unavailable. No automatic retry was made.',
  };
}
