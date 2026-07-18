import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { MessagesApi } from '../../data-access/messages-api.service';
import { MessageMedia } from '../../models/message.models';
import { BROWSER_OBJECT_URLS } from '../../presentation/browser-object-urls';
import { MessageImage } from './message-image';

const media: MessageMedia = {
  id: '00000000-0000-0000-0000-000000000601',
  originalFileName: 'photo.png',
  contentType: 'image/png',
  sizeBytes: 3,
  width: 1,
  height: 1,
  contentUrl: '/api/media/images/00000000-0000-0000-0000-000000000601/content',
};

describe('MessageImage', () => {
  const api = { loadImageContent: vi.fn() };
  const objectUrls = { create: vi.fn(() => 'blob:content'), revoke: vi.fn() };

  beforeEach(async () => {
    api.loadImageContent.mockReset();
    objectUrls.create.mockClear();
    objectUrls.revoke.mockClear();
    await TestBed.configureTestingModule({
      imports: [MessageImage],
      providers: [
        { provide: MessagesApi, useValue: api },
        { provide: BROWSER_OBJECT_URLS, useValue: objectUrls },
      ],
    }).compileComponents();
  });

  it('loads authenticated bytes once per media id and renders safe image metadata', () => {
    api.loadImageContent.mockReturnValue(
      of(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })),
    );
    const fixture = TestBed.createComponent(MessageImage);
    fixture.componentRef.setInput('media', media);
    fixture.detectChanges();

    const image = (fixture.nativeElement as HTMLElement).querySelector<HTMLImageElement>('img');
    expect(api.loadImageContent).toHaveBeenCalledExactlyOnceWith(media.id);
    expect(image?.src).toContain('blob:content');
    expect(image?.alt).toBe('Image attachment: photo.png');

    fixture.componentRef.setInput('media', { ...media });
    fixture.detectChanges();
    expect(api.loadImageContent).toHaveBeenCalledTimes(1);
  });

  it('shows loading and broken-image fallbacks without exposing backend details', () => {
    const pending = new Subject<Blob>();
    api.loadImageContent.mockReturnValueOnce(pending);
    const fixture = TestBed.createComponent(MessageImage);
    fixture.componentRef.setInput('media', media);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading image');

    pending.error(new Error('internal storage detail'));
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Image unavailable');
    expect(text).not.toContain('internal storage detail');
  });

  it('opens a constrained dialog and closes it with Escape', async () => {
    api.loadImageContent.mockReturnValue(of(new Blob([new Uint8Array([1])], { type: 'image/png' })));
    const fixture = TestBed.createComponent(MessageImage);
    fixture.componentRef.setInput('media', media);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.message-image__open')?.click();
    fixture.detectChanges();
    await Promise.resolve();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="dialog"]')).toBeTruthy();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="dialog"]')).toBeNull();
  });

  it('cancels loading and revokes object URLs on destroy', () => {
    api.loadImageContent.mockReturnValue(of(new Blob([new Uint8Array([1])], { type: 'image/png' })));
    const fixture = TestBed.createComponent(MessageImage);
    fixture.componentRef.setInput('media', media);
    fixture.detectChanges();
    fixture.destroy();
    expect(objectUrls.revoke).toHaveBeenCalledExactlyOnceWith('blob:content');
  });

  it('fails closed when the backend image request fails', () => {
    api.loadImageContent.mockReturnValue(throwError(() => new Error('offline')));
    const fixture = TestBed.createComponent(MessageImage);
    fixture.componentRef.setInput('media', media);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Image unavailable');
  });
});
