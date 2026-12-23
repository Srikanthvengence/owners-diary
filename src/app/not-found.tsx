import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#F5F0E6] dark:bg-[#171719] text-[#171719] dark:text-[#F5F0E6]">
      <div className="w-full max-w-md bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl p-6 sm:p-8 shadow-xl text-center">
        <p className="text-3xl font-bold text-[#C8A56A] mb-2">404</p>
        <h2 className="text-lg font-bold mb-2">Page Not Found</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-6">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/dashboard"
          className="inline-block w-full py-2.5 px-4 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-xl hover:bg-[#E3C994] transition"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
}
