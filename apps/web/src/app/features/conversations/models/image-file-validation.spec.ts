import {
  maximumImageUploadBytes,
  validateImageFile,
} from './image-file-validation';

describe('validateImageFile', () => {
  it.each([
    ['PNG', pngFile('photo.png')],
    ['JPEG', jpegFile('photo.jpg')],
  ])('accepts a valid %s signature and MIME type', async (_label, file) => {
    await expect(validateImageFile(file)).resolves.toEqual({ valid: true });
  });

  it('rejects empty and oversized files', async () => {
    await expect(validateImageFile(new File([], 'empty.png', { type: 'image/png' }))).resolves.toMatchObject({
      valid: false,
      code: 'empty',
    });
    const oversized = new File([new Uint8Array(maximumImageUploadBytes + 1)], 'large.png', {
      type: 'image/png',
    });
    await expect(validateImageFile(oversized)).resolves.toMatchObject({
      valid: false,
      code: 'too-large',
    });
  });

  it('rejects unsupported MIME types and mismatched magic bytes', async () => {
    await expect(
      validateImageFile(new File(['GIF89a'], 'renamed.png', { type: 'image/gif' })),
    ).resolves.toMatchObject({ valid: false, code: 'unsupported-type' });
    await expect(
      validateImageFile(new File(['not png'], 'fake.png', { type: 'image/png' })),
    ).resolves.toMatchObject({ valid: false, code: 'unsupported-type' });
  });
});

function pngFile(name: string): File {
  return new File(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])],
    name,
    { type: 'image/png' },
  );
}

function jpegFile(name: string): File {
  return new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])], name, {
    type: 'image/jpeg',
  });
}
