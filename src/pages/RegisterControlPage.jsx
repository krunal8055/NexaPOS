import {
  ShoppingCart,
  LockKeyhole,
  FileText,
  LogOut,
  CalendarCheck,
  Settings,
} from "lucide-react";

import Shell from "../components/Shell";
import Header from "../components/Header";

export default function RegisterControlPage({
  registerOpen,
  dayClosed,
  closingDraft,
  countedClosingCash,
  zReportCount,
  onOpenRegister,
  onXReport,
  onStartClosingCount,
  onPOS,
  onZHistory,
  onAdmin,
}) {
  const closingInProgress = closingDraft.status === "In Progress";

  return (
    <Shell>
      <Header />

      <div className="rounded-3xl border border-slate-800 bg-[#0c1c30] p-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-bold">Register Control</h2>

            <p className="mt-2 text-slate-400">Register 1 · Cashier Alex</p>
          </div>

          <div
            className={`rounded-full border px-4 py-2 font-semibold ${
              registerOpen
                ? "border-emerald-700 bg-emerald-950/40 text-emerald-300"
                : "border-slate-600 bg-slate-900 text-slate-400"
            }`}
          >
            {registerOpen ? "REGISTER OPEN" : "REGISTER CLOSED"}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={onOpenRegister}
            disabled={registerOpen}
            className="rounded-2xl border border-emerald-700 bg-[#10233a] p-8 text-left disabled:cursor-not-allowed disabled:opacity-35"
          >
            <LockKeyhole className="text-emerald-400" size={34} />

            <div className="mt-4 text-xl font-bold">Open Register</div>

            <div className="mt-2 text-slate-400">Enter opening cash amount</div>
          </button>

          <button
            type="button"
            onClick={onXReport}
            className="rounded-2xl border border-blue-700 bg-[#10233a] p-8 text-left"
          >
            <FileText className="text-blue-400" size={34} />

            <div className="mt-4 text-xl font-bold">X Report</div>

            <div className="mt-2 text-slate-400">
              View current sales without closing the day
            </div>
          </button>

          <button
            type="button"
            onClick={onStartClosingCount}
            disabled={!registerOpen}
            className="rounded-2xl border border-red-800 bg-[#10233a] p-8 text-left disabled:cursor-not-allowed disabled:opacity-35"
          >
            <LogOut className="text-red-400" size={34} />

            <div className="mt-4 text-xl font-bold">
              {closingInProgress ? "Resume Closing Count" : "Close Register"}
            </div>

            <div className="mt-2 text-slate-400">
              {closingInProgress
                ? `Counted so far: $${countedClosingCash.toFixed(2)}`
                : "Count Canadian bills and coins"}
            </div>

            {closingInProgress && (
              <div className="mt-3 inline-block rounded-full bg-amber-950/40 px-3 py-1 text-xs font-semibold text-amber-300">
                DRAFT IN PROGRESS
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={onZHistory}
            className="rounded-2xl border border-purple-700 bg-[#10233a] p-8 text-left"
          >
            <CalendarCheck className="text-purple-400" size={34} />

            <div className="mt-4 text-xl font-bold">Z Report History</div>

            <div className="mt-2 text-slate-400">
              View and print finalized end-of-day reports
            </div>

            <div className="mt-3 inline-block rounded-full bg-purple-950/50 px-3 py-1 text-xs font-semibold text-purple-300">
              {zReportCount} SAVED REPORT
              {zReportCount === 1 ? "" : "S"}
            </div>
          </button>

          <button
            type="button"
            onClick={onAdmin}
            className="rounded-2xl border border-cyan-700 bg-[#10233a] p-8 text-left transition hover:border-cyan-400 hover:bg-[#132943]"
          >
            <Settings className="text-cyan-400" size={34} />

            <div className="mt-4 text-xl font-bold">Admin Panel</div>

            <div className="mt-2 text-slate-400">
              Manage stores, users, POS layouts, payments, devices and settings
            </div>

            <div className="mt-3 inline-block rounded-full bg-cyan-950/50 px-3 py-1 text-xs font-semibold text-cyan-300">
              ADMIN ACCESS
            </div>
          </button>
        </div>

        {registerOpen && (
          <button
            type="button"
            onClick={onPOS}
            className="mt-6 flex min-h-[68px] w-full items-center justify-center gap-3 rounded-xl bg-blue-600 text-xl font-bold hover:bg-blue-500"
          >
            <ShoppingCart size={26} />
            Go to Cashier POS
          </button>
        )}

        {!registerOpen && dayClosed && (
          <div className="mt-6 rounded-xl border border-purple-800 bg-purple-950/30 p-4 text-center text-purple-300">
            The previous business day is closed. Open a new register to begin
            the next business day.
          </div>
        )}
      </div>
    </Shell>
  );
}
