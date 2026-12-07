import crypto from 'node:crypto';
import { isValidCloudinaryUrl } from '@/lib/dbMappers';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig() !== null;
}

function hasValidImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return true;
  }
  // GIF: GIF87a or GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return true;
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }
  return false;
}

function signCloudinaryParams(
  params: Record<string, string>,
  apiSecret: string
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${sorted}${apiSecret}`)
    .digest('hex');
}

export interface CloudinaryUploadResult {
  avatarUrl: string;
  avatarPublicId: string;
}

export async function uploadEmployeeAvatarToCloudinary(
  file: File
): Promise<CloudinaryUploadResult> {
  const config = getCloudinaryConfig();
  if (!config) {
    throw new Error(
      'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error('Only JPEG, PNG, WebP, or GIF image files are allowed.');
  }

  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    throw new Error('Profile picture must be between 1 byte and 5 MB.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (!hasValidImageMagicBytes(buffer)) {
    throw new Error('Uploaded file does not appear to be a valid image.');
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const folder = 'identity/employees';
  const signature = signCloudinaryParams({ folder, timestamp }, config.apiSecret);

  const formData = new FormData();
  formData.append(
    'file',
    new Blob([buffer], { type: file.type }),
    file.name || 'avatar.jpg'
  );
  formData.append('api_key', config.apiKey);
  formData.append('timestamp', timestamp);
  formData.append('folder', folder);
  formData.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    config.cloudName
  )}/image/upload`;

  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  const data = (await response.json().catch(() => null)) as {
    secure_url?: unknown;
    public_id?: unknown;
    error?: { message?: string };
  } | null;

  if (!response.ok || !data) {
    throw new Error(
      data?.error?.message ||
        `Cloudinary upload failed with HTTP ${response.status}.`
    );
  }

  const secureUrl = typeof data.secure_url === 'string' ? data.secure_url : '';
  const publicId = typeof data.public_id === 'string' ? data.public_id : '';

  if (!isValidCloudinaryUrl(secureUrl) || !publicId) {
    throw new Error('Cloudinary returned an invalid asset response.');
  }

  return {
    avatarUrl: secureUrl,
    avatarPublicId: publicId,
  };
}

export async function deleteCloudinaryAsset(publicId: string): Promise<void> {
  const config = getCloudinaryConfig();
  const cleanId = publicId.trim();
  if (!config || !cleanId) return;

  try {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signCloudinaryParams(
      { public_id: cleanId, timestamp },
      config.apiSecret
    );

    const formData = new FormData();
    formData.append('public_id', cleanId);
    formData.append('api_key', config.apiKey);
    formData.append('timestamp', timestamp);
    formData.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      config.cloudName
    )}/image/destroy`;

    await fetch(endpoint, { method: 'POST', body: formData });
  } catch (err) {
    console.warn('[deleteCloudinaryAsset] Best-effort cleanup failed:', err);
  }
}
