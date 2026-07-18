import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { MessagesApi } from '../../data-access/messages-api.service';
import { MessageMedia } from '../../models/message.models';
import { BROWSER_OBJECT_URLS } from '../../presentation/browser-object-urls';

@Component({
  selector: 'app-message-image',
  templateUrl: './message-image.html',
  styleUrl: './message-image.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageImage implements OnChanges, OnDestroy {
  @ViewChild('viewerClose') private viewerClose?: ElementRef<HTMLButtonElement>;

  @Input({ required: true }) media: MessageMedia | null = null;

  private readonly messagesApi = inject(MessagesApi);
  private readonly objectUrls = inject(BROWSER_OBJECT_URLS);
  private loadSubscription: Subscription | null = null;
  private loadedMediaId: string | null = null;
  private returnFocusElement: HTMLElement | null = null;

  readonly imageUrl = signal<string | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly viewerOpen = signal(false);

  ngOnChanges(_changes: SimpleChanges): void {
    const mediaId = this.media?.id ?? null;
    if (mediaId === this.loadedMediaId) {
      return;
    }

    this.loadedMediaId = mediaId;
    this.cancelLoadAndReleaseUrl();
    this.failed.set(false);
    this.closeViewer(false);
    if (!mediaId) {
      return;
    }

    this.loading.set(true);
    this.loadSubscription = this.messagesApi.loadImageContent(mediaId).subscribe({
      next: (content) => {
        if (mediaId !== this.loadedMediaId || content.size <= 0) {
          this.failed.set(content.size <= 0);
          return;
        }
        this.imageUrl.set(this.objectUrls.create(content));
      },
      error: () => {
        if (mediaId === this.loadedMediaId) {
          this.failed.set(true);
          this.loading.set(false);
        }
      },
      complete: () => {
        if (mediaId === this.loadedMediaId) {
          this.loading.set(false);
        }
      },
    });
  }

  ngOnDestroy(): void {
    this.cancelLoadAndReleaseUrl();
  }

  altText(): string {
    return this.media?.originalFileName
      ? `Image attachment: ${this.media.originalFileName}`
      : 'Image attachment';
  }

  openViewer(event: Event): void {
    if (!this.imageUrl()) {
      return;
    }
    this.returnFocusElement = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.viewerOpen.set(true);
    queueMicrotask(() => this.viewerClose?.nativeElement.focus());
  }

  closeViewer(restoreFocus = true): void {
    if (!this.viewerOpen()) {
      return;
    }
    const returnFocusElement = this.returnFocusElement;
    this.returnFocusElement = null;
    this.viewerOpen.set(false);
    if (restoreFocus) {
      queueMicrotask(() => returnFocusElement?.focus());
    }
  }

  handleImageError(): void {
    this.failed.set(true);
    this.closeViewer(false);
  }

  @HostListener('document:keydown.escape')
  closeViewerOnEscape(): void {
    this.closeViewer();
  }

  private cancelLoadAndReleaseUrl(): void {
    this.loadSubscription?.unsubscribe();
    this.loadSubscription = null;
    this.loading.set(false);
    const currentUrl = this.imageUrl();
    this.imageUrl.set(null);
    if (currentUrl) {
      this.objectUrls.revoke(currentUrl);
    }
  }
}
