import type { Metadata } from 'next';
import QrVerifyClient from '@/components/attendance/QrVerifyClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Attendance Verification — Identity',
  description: 'Verify office location to mark QR attendance.',
};

export default async function QrVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const resolved = await searchParams;
  const rawToken = Array.isArray(resolved?.token)
    ? (resolved.token[0] ?? '')
    : (resolved?.token ?? '');

  return <QrVerifyClient token={rawToken.trim()} />;
}
