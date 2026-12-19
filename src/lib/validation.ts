export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
export const MIN_IMAGE_DIMENSION = 256;

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
  width?: number;
  height?: number;
}

export function validateImageFileBasic(file: File): ImageValidationResult {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: 'Unsupported format. Please upload a JPG, JPEG, PNG, or WebP image.',
    };
  }
  if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Image file size must be under 10 MB.',
    };
  }
  return { valid: true };
}

export async function validateImageDimensions(file: File): Promise<ImageValidationResult> {
  const basic = validateImageFileBasic(file);
  if (!basic.valid) return basic;

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.width < MIN_IMAGE_DIMENSION || img.height < MIN_IMAGE_DIMENSION) {
        resolve({
          valid: false,
          error: `Image dimensions (${img.width}x${img.height}) are too small. Minimum ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION}px recommended for Vidu S3.`,
          width: img.width,
          height: img.height,
        });
        return;
      }
      resolve({ valid: true, width: img.width, height: img.height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ valid: false, error: 'Failed to read image file.' });
    };
    img.src = url;
  });
}
