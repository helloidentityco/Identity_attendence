import { handleRoleLogin } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return handleRoleLogin(request, 'employee');
}
