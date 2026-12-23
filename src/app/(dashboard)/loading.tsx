export default function DashboardLoading() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="flex flex-col items-center space-y-3">
        <div className="w-8 h-8 border-2 border-[#C8A56A] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs uppercase tracking-widest text-[#C8A56A] font-semibold">
          Loading Ledger...
        </p>
      </div>
    </div>
  );
}
