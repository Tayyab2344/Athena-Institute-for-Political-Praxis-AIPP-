export default function AdminWorkspaceLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading workspace"
      className="space-y-6 animate-pulse"
    >
      <div className="pb-5 border-b border-[#D9DEE2] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-3 w-28 rounded bg-[#E5E9EC]" />
          <div className="h-7 w-64 rounded-md bg-[#E5E9EC]" />
          <div className="h-3.5 w-96 max-w-full rounded bg-[#E5E9EC]" />
        </div>
        <div className="h-9 w-36 rounded-lg bg-[#E5E9EC]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((slot) => (
          <div
            key={slot}
            className="bg-white rounded-xl border border-[#D9DEE2] p-4 space-y-2.5"
          >
            <div className="h-3 w-24 rounded bg-[#F0F2F4]" />
            <div className="h-7 w-16 rounded bg-[#E5E9EC]" />
            <div className="h-3 w-32 rounded bg-[#F0F2F4]" />
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-[#D9DEE2] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D9DEE2] bg-[#FAFBFD] flex items-center justify-between gap-3">
          <div className="h-4 w-48 rounded bg-[#E5E9EC]" />
          <div className="h-4 w-24 rounded bg-[#F0F2F4]" />
        </div>
        <div className="divide-y divide-[#D9DEE2]/70">
          {[1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-2/5 rounded bg-[#E5E9EC]" />
                <div className="h-3 w-1/4 rounded bg-[#F0F2F4]" />
              </div>
              <div className="h-5 w-20 rounded-full bg-[#F0F2F4]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

