import {
  isCloudinaryConfigured,
  uploadEmployeeAvatarToCloudinary,
} from '@/lib/cloudinary';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    if (!isCloudinaryConfigured()) {
      return jsonNoStore(
        {
          error:
            'Cloudinary image storage is not configured on the server (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).',
        },
        503
      );
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return jsonNoStore(
        { error: 'Expected multipart/form-data upload.' },
        400
      );
    }

    const file = formData.get('file');
    if (!(file instanceof File)) {
      return jsonNoStore(
        { error: 'Please attach an image file in the "file" field.' },
        400
      );
    }

    try {
      const uploaded = await uploadEmployeeAvatarToCloudinary(file);
      return jsonNoStore(uploaded, 201);
    } catch (uploadErr) {
      const message =
        uploadErr instanceof Error
          ? uploadErr.message
          : 'Failed to upload profile image.';
      const status =
        message.includes('Only JPEG') ||
        message.includes('between 1 byte') ||
        message.includes('valid image')
          ? 400
          : 502;
      return jsonNoStore({ error: message }, status);
    }
  } catch (err) {
    console.error('[POST /api/employees/avatar] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Avatar upload error: ${err.message}`
            : 'Avatar upload failed.',
      },
      500
    );
  }
}
