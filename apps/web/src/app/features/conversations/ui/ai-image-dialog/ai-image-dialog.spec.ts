import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiError } from '../../../../core/http/api-error';
import { MessagesApi } from '../../data-access/messages-api.service';
import { AiImageStatusResponse, MediaAssetResponse } from '../../models/message.models';
import { BROWSER_OBJECT_URLS } from '../../presentation/browser-object-urls';
import { AiImageDialog } from './ai-image-dialog';

const connectedStatus: AiImageStatusResponse = {
  enabled: true,
  configured: true,
  provider: 'OpenAI',
  configuredModel: 'gpt-image-2',
  connectionStatus: 'connected',
  modelStatus: 'available',
  generationStatus: 'notVerified',
  message: 'OpenAI connection succeeded. Image generation has not been verified.',
};

const asset: MediaAssetResponse = {
  id: '00000000-0000-4000-8000-000000000801',
  originalFileName: 'ai-generated.png',
  contentType: 'image/png',
  sizeBytes: 3,
  width: 1,
  height: 1,
  createdAt: '2026-07-20T00:00:00Z',
  contentUrl: '/api/media/images/00000000-0000-4000-8000-000000000801/content',
  isAttached: false,
  mediaOrigin: 'AiGenerated',
  isAiGenerated: true,
};

describe('AiImageDialog diagnostics', () => {
  const api = {
    getAiImageStatus: vi.fn(() => of<AiImageStatusResponse>(connectedStatus)),
    generateAiImage: vi.fn(() => of(asset)),
    loadImageContent: vi.fn(() => of(new Blob([new Uint8Array([1, 2, 3])]))),
    deleteUnattachedImage: vi.fn(() => of(undefined)),
    sendImageMessage: vi.fn(() =>
      of({
        id: '00000000-0000-4000-8000-000000000802',
        conversationId: '00000000-0000-4000-8000-000000000803',
      }),
    ),
  };

  beforeEach(async () => {
    Object.values(api).forEach((mock) => mock.mockClear());
    api.getAiImageStatus.mockReturnValue(of(connectedStatus));
    api.generateAiImage.mockReturnValue(of(asset));
    await TestBed.configureTestingModule({
      imports: [AiImageDialog],
      providers: [
        { provide: MessagesApi, useValue: api },
        {
          provide: BROWSER_OBJECT_URLS,
          useValue: { create: () => 'blob:ai-preview', revoke: vi.fn() },
        },
      ],
    }).compileComponents();
  });

  it('loads status once, shows progress, and never generates automatically', async () => {
    const pending = new Subject<AiImageStatusResponse>();
    api.getAiImageStatus.mockReturnValueOnce(pending);
    const fixture = createFixture();
    expect(fixture.componentInstance.statusLoading()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Checking OpenAI connection');
    expect(api.getAiImageStatus).toHaveBeenCalledOnce();
    expect(api.generateAiImage).not.toHaveBeenCalled();

    pending.next(connectedStatus);
    pending.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'OpenAI connection succeeded. Image generation has not been verified.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('generation succeeded');
  });

  it('prevents duplicate status requests and retries only explicitly', async () => {
    const pending = new Subject<AiImageStatusResponse>();
    api.getAiImageStatus.mockReturnValueOnce(pending);
    const fixture = createFixture();
    await fixture.componentInstance.checkStatus();
    expect(api.getAiImageStatus).toHaveBeenCalledOnce();
    pending.next({ ...connectedStatus, modelStatus: 'unavailable' });
    pending.complete();
    await fixture.whenStable();
    await fixture.componentInstance.checkStatus();
    expect(api.getAiImageStatus).toHaveBeenCalledTimes(2);
  });

  it.each([
    [
      {
        ...connectedStatus,
        enabled: false,
        configured: false,
        connectionStatus: 'disabled' as const,
      },
      'AI image generation is not configured',
    ],
    [
      { ...connectedStatus, connectionStatus: 'invalidCredential' as const },
      'OpenAI authentication failed',
    ],
    [
      { ...connectedStatus, modelStatus: 'unavailable' as const },
      'configured image model is not available',
    ],
  ])('shows truthful blocked status and disables Generate', (status, expected) => {
    const fixture = TestBed.createComponent(AiImageDialog);
    fixture.componentInstance.status.set(status);
    fixture.componentInstance.prompt.set('robot');
    expect(fixture.componentInstance.statusMessage()).toContain(expected);
    expect(fixture.componentInstance.canGenerate()).toBe(false);
  });

  it('validates prompts and prevents duplicate generation clicks', async () => {
    const pending = new Subject<MediaAssetResponse>();
    api.generateAiImage.mockReturnValueOnce(pending);
    const fixture = createFixture();
    await fixture.whenStable();
    fixture.componentInstance.prompt.set('friendly robot');
    const first = fixture.componentInstance.generate();
    await fixture.componentInstance.generate();
    expect(api.generateAiImage).toHaveBeenCalledTimes(1);
    pending.next(asset);
    pending.complete();
    await first;
    expect(fixture.componentInstance.generated()?.isAiGenerated).toBe(true);
    expect(fixture.componentInstance.status()?.generationStatus).toBe('available');
  });

  it.each([
    ['ai_image_quota_unavailable', 'quotaUnavailable', 'no available quota'],
    ['ai_image_verification_required', 'verificationRequired', 'not currently authorized'],
  ] as const)(
    'maps explicit Generate code %s without losing the prompt',
    async (code, status, text) => {
      api.generateAiImage.mockReturnValueOnce(
        throwError(() => new ApiError('safe', 429, 'unavailable', 'Unavailable', { code })),
      );
      const fixture = createFixture();
      await fixture.whenStable();
      fixture.componentInstance.prompt.set('keep this prompt');
      await fixture.componentInstance.generate();
      expect(fixture.componentInstance.prompt()).toBe('keep this prompt');
      expect(fixture.componentInstance.status()?.generationStatus).toBe(status);
      expect(fixture.componentInstance.error()).toContain(text);
    },
  );

  it('preserves regeneration cleanup ordering and send-failure preview', async () => {
    const fixture = createFixture();
    await fixture.whenStable();
    fixture.componentInstance.prompt.set('first');
    await fixture.componentInstance.generate();
    const replacement = { ...asset, id: '00000000-0000-4000-8000-000000000804' };
    api.generateAiImage.mockReturnValueOnce(of(replacement));
    await fixture.componentInstance.generate();
    expect(api.deleteUnattachedImage).toHaveBeenCalledWith(asset.id);

    api.sendImageMessage.mockReturnValueOnce(throwError(() => new Error('raw provider detail')));
    await fixture.componentInstance.send();
    expect(fixture.componentInstance.generated()?.id).toBe(replacement.id);
    expect(fixture.componentInstance.error()).not.toContain('raw provider detail');
  });

  function createFixture() {
    const fixture = TestBed.createComponent(AiImageDialog);
    fixture.componentRef.setInput('conversationId', '00000000-0000-4000-8000-000000000803');
    fixture.detectChanges();
    return fixture;
  }
});
