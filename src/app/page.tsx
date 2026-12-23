import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export default async function HomePage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect('/login');
  }

  const user = session.user as unknown as { accessStatus?: string };
  if (user?.accessStatus === 'PENDING') {
    redirect('/awaiting-approval');
  }
  if (user?.accessStatus === 'DENIED' || user?.accessStatus === 'SUSPENDED') {
    redirect('/access-denied');
  }

  redirect('/dashboard');
}
