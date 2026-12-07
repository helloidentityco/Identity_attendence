import {
  buildClearSessionCookieHeader,
  jsonNoStore,
  verifyMutationOrigin,
} from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!verifyMutationOrigin(request)) {
    return jsonNoStore(
      { error: 'Forbidden: cross-origin logout request rejected.' },
      403
    );
  }

  return jsonNoStore(
    { ok: true },
    200,
    {
      'Set-Cookie': buildClearSessionCookieHeader(request),
    }
  );
}
