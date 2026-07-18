export const maximumImageUploadBytes = 10 * 1024 * 1024;
export const acceptedImageMimeTypes = ['image/jpeg', 'image/png'] as const;
export const acceptedImageTypes = acceptedImageMimeTypes.join(',');

export type ImageFileValidationErrorCode = 'empty' | 'too-large' | 'unsupported-type';

export type ImageFileValidationResult =
  | { readonly valid: true }
  | {
      readonly valid: false;
      readonly code: ImageFileValidationErrorCode;
      readonly message: string;
    };

export async function validateImageFile(file: File): Promise<ImageFileValidationResult> {
  if (file.size <= 0) {
    return invalid('empty', 'Choose a non-empty image file.');
  }
  if (file.size > maximumImageUploadBytes) {
    return invalid('too-large', 'Images cannot exceed 10 MiB.');
  }
  if (!acceptedImageMimeTypes.some((contentType) => contentType === file.type)) {
    return invalid('unsupported-type', 'Only JPEG and PNG images are supported.');
  }

  const header = await readHeader(file);
  const signatureMatches = file.type === 'image/png' ? isPng(header) : isJpeg(header);
  return signatureMatches
    ? { valid: true }
    : invalid('unsupported-type', 'The selected file content is not a valid JPEG or PNG image.');
}

function readHeader(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The image header could not be read.'));
    reader.onload = () => {
      resolve(new Uint8Array(reader.result as ArrayBuffer));
    };
    reader.readAsArrayBuffer(file.slice(0, 8));
  });
}

function isPng(header: Uint8Array): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return signature.every((byte, index) => header[index] === byte);
}

function isJpeg(header: Uint8Array): boolean {
  return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
}

function invalid(
  code: ImageFileValidationErrorCode,
  message: string,
): ImageFileValidationResult {
  return { valid: false, code, message };
}
