import { useState } from "react";
import { ArrowLeft, CalendarCheck, Eye, Printer, X } from "lucide-react";

const money = (value) => Number(value || 0).toFixed(2);

const dateTime = (value) => {
  if (!value) return "Unknown";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }

  return date.toLocaleString();
};

export default function ZReportHistory({ zReports = [], onBack }) {
  const [selectedReport, setSelectedReport] = useState(null);

  const sortedReports = [...zReports].sort(
    (first, second) =>
      new Date(second.generatedAt).getTime() -
      new Date(first.generatedAt).getTime(),
  );

  const printReport = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-[#071525] text-white">
      <style>
        {`
          @media print {
            body * {
              visibility: hidden !important;
            }

            #printable-z-report,
            #printable-z-report * {
              visibility: visible !important;
            }

            #printable-z-report {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              background: white !important;
              color: black !important;
              padding: 20px !important;
              border: none !important;
            }

            .no-print {
              display: none !important;
            }

            @page {
              margin: 10mm;
            }
          }
        `}
      </style>

      {/* HEADER */}
      <header className="no-print flex min-h-[72px] items-center gap-4 border-b border-slate-800 bg-[#0a1a2d] px-5">
        <CalendarCheck size={32} className="text-purple-400" />

        <div>
          <h1 className="text-2xl font-bold">Z Report History</h1>

          <p className="text-xs text-slate-400">
            Finalized and archived business-day reports
          </p>
        </div>

        <div className="flex-1" />

        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#10233a] px-4 py-3 font-semibold hover:border-blue-500"
        >
          <ArrowLeft size={19} />
          Register Control
        </button>
      </header>

      <main className="no-print mx-auto max-w-7xl p-6">
        {/* SUMMARY */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-purple-900 bg-purple-950/20 p-5">
            <div className="text-sm font-semibold uppercase text-purple-400">
              Saved Z Reports
            </div>

            <div className="mt-2 text-3xl font-bold">{zReports.length}</div>
          </div>

          <div className="rounded-2xl border border-blue-900 bg-blue-950/20 p-5">
            <div className="text-sm font-semibold uppercase text-blue-400">
              Archived Transactions
            </div>

            <div className="mt-2 text-3xl font-bold">
              {zReports.reduce(
                (sum, report) => sum + Number(report.transactionCount || 0),
                0,
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-900 bg-emerald-950/20 p-5">
            <div className="text-sm font-semibold uppercase text-emerald-400">
              Archived Gross Sales
            </div>

            <div className="mt-2 text-3xl font-bold text-emerald-300">
              $
              {money(
                zReports.reduce(
                  (sum, report) => sum + Number(report.grossSales || 0),
                  0,
                ),
              )}
            </div>
          </div>
        </div>

        {/* REPORT LIST */}
        <section className="mt-5 overflow-hidden rounded-3xl border border-slate-800 bg-[#0c1c30]">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#132943] text-left text-sm uppercase text-slate-300">
                <tr>
                  <th className="px-5 py-4">Business Date</th>

                  <th className="px-5 py-4">Store</th>

                  <th className="px-5 py-4">Register</th>

                  <th className="px-5 py-4 text-right">Transactions</th>

                  <th className="px-5 py-4 text-right">Gross Sales</th>

                  <th className="px-5 py-4 text-right">Variance</th>

                  <th className="px-5 py-4 text-center">Action</th>
                </tr>
              </thead>

              <tbody>
                {sortedReports.length === 0 ? (
                  <tr>
                    <td
                      colSpan="7"
                      className="px-5 py-20 text-center text-slate-500"
                    >
                      <CalendarCheck className="mx-auto mb-3" size={44} />

                      <div className="text-lg font-bold">
                        No finalized Z Reports
                      </div>

                      <div className="mt-1 text-sm">
                        Finalized business days will appear here.
                      </div>
                    </td>
                  </tr>
                ) : (
                  sortedReports.map((report) => (
                    <tr
                      key={report.id}
                      className="border-t border-slate-800 hover:bg-[#10233a]"
                    >
                      <td className="px-5 py-4 font-semibold">
                        {report.businessDate || "Unknown"}
                      </td>

                      <td className="px-5 py-4">{report.store || "Unknown"}</td>

                      <td className="px-5 py-4">
                        {report.register || "Unknown"}
                      </td>

                      <td className="px-5 py-4 text-right tabular-nums">
                        {Number(report.transactionCount || 0)}
                      </td>

                      <td className="px-5 py-4 text-right font-bold tabular-nums">
                        ${money(report.grossSales)}
                      </td>

                      <td
                        className={`px-5 py-4 text-right font-bold tabular-nums ${
                          Math.abs(Number(report.variance || 0)) < 0.001
                            ? "text-emerald-300"
                            : Number(report.variance || 0) > 0
                              ? "text-blue-300"
                              : "text-red-300"
                        }`}
                      >
                        {Number(report.variance || 0) > 0 ? "+" : ""}$
                        {money(report.variance)}
                      </td>

                      <td className="px-5 py-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(report)}
                          className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2 font-semibold hover:bg-purple-600"
                        >
                          <Eye size={18} />
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Z REPORT DETAILS */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5">
          <div
            id="printable-z-report"
            className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-purple-800 bg-[#0c1c30] p-7"
          >
            {/* DETAIL HEADER */}
            <div className="no-print flex items-start justify-between">
              <div>
                <div className="text-sm font-bold uppercase tracking-wide text-purple-400">
                  Finalized Business Day
                </div>

                <h2 className="mt-1 text-3xl font-bold">Z Report</h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="rounded-xl border border-slate-700 bg-[#132943] p-3"
              >
                <X size={22} />
              </button>
            </div>

            {/* REGISTER OPENING DETAILS */}
            <h3 className="mt-7 text-xl font-bold">Register Opening Details</h3>

            <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <ReportRow
                label="Business Date"
                value={selectedReport.businessDate || "Unknown"}
              />

              <ReportRow
                label="Store"
                value={selectedReport.store || "Unknown"}
              />

              <ReportRow
                label="Register"
                value={selectedReport.register || "Unknown"}
              />

              <ReportRow
                label="Opened At"
                value={
                  selectedReport.openedAt
                    ? new Date(selectedReport.openedAt).toLocaleString("en-CA")
                    : "Not recorded"
                }
              />

              <ReportRow
                label="Opening Float"
                value={`$${money(selectedReport.openingFloat)}`}
                color="text-emerald-300"
                last
              />
            </div>

            {/* REPORT FINALIZATION INFORMATION */}
            <div className="mt-5 rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <ReportRow
                label="Report Generated"
                value={dateTime(selectedReport.generatedAt)}
              />

              <ReportRow
                label="Cashier"
                value={selectedReport.cashier || "Unknown"}
                last
              />
            </div>

            {/* SALES SUMMARY */}
            <h3 className="mt-7 text-xl font-bold">Sales Summary</h3>

            <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                <div className="text-sm text-slate-400">Gross Sales</div>

                <div className="mt-2 text-2xl font-bold">
                  ${money(selectedReport.grossSales)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                <div className="text-sm text-slate-400">Tax Collected</div>

                <div className="mt-2 text-2xl font-bold">
                  ${money(selectedReport.hstCollected)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                <div className="text-sm text-slate-400">Bottle Deposits</div>

                <div className="mt-2 text-2xl font-bold">
                  ${money(selectedReport.bottleDeposits)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                <div className="text-sm text-slate-400">Transactions</div>

                <div className="mt-2 text-2xl font-bold">
                  {Number(selectedReport.transactionCount || 0)}
                </div>
              </div>
            </div>

            {/* CASH ROUNDING SUMMARY */}
            <h3 className="mt-7 text-xl font-bold">Cash Rounding Summary</h3>

            <div className="mt-3 rounded-2xl border border-amber-800 bg-amber-950/20 p-5">
              <ReportRow
                label="Positive Cash Rounding"
                value={`+$${money(selectedReport.positiveCashRounding)}`}
                color="text-emerald-300"
              />

              <ReportRow
                label="Negative Cash Rounding"
                value={`-$${money(
                  Math.abs(Number(selectedReport.negativeCashRounding || 0)),
                )}`}
                color="text-red-300"
              />

              <ReportRow
                label="Net Cash Rounding"
                value={`${
                  Number(selectedReport.netCashRounding || 0) > 0 ? "+" : ""
                }$${money(selectedReport.netCashRounding)}`}
                color="text-amber-300"
                last
              />
            </div>

            {/* TENDER SUMMARY */}
            <h3 className="mt-7 text-xl font-bold">Tender Summary</h3>

            <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <ReportRow
                label="Cash"
                value={`$${money(selectedReport.cashSales)}`}
              />

              <ReportRow
                label="Debit"
                value={`$${money(selectedReport.debitSales)}`}
              />

              <ReportRow
                label="Credit Applied to Sales"
                value={`$${money(
                  selectedReport.creditAppliedSales ??
                    selectedReport.creditSales,
                )}`}
              />

              <ReportRow
                label="Credit Surcharge"
                value={`$${money(selectedReport.creditSurcharges)}`}
                color="text-amber-300"
              />

              <ReportRow
                label="Credit Terminal Total"
                value={`$${money(selectedReport.creditSales)}`}
                color="text-blue-300"
              />

              <ReportRow
                label="Gift Card"
                value={`$${money(selectedReport.giftCardSales)}`}
              />

              <ReportRow
                label="Mixed Tender Transactions"
                value={Number(selectedReport.mixedTenderTransactionCount || 0)}
                color="text-cyan-300"
                last
              />
            </div>

            {/* LOTTERY */}
            <h3 className="mt-7 text-xl font-bold">Lottery & Scratch</h3>

            <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <ReportRow
                label="Lotto Sales"
                value={`$${money(selectedReport.lottoSales)}`}
              />

              <ReportRow
                label="Lotto Payouts"
                value={`-$${money(
                  Math.abs(Number(selectedReport.lottoPayouts || 0)),
                )}`}
              />

              <ReportRow
                label="Scratch Sales"
                value={`$${money(selectedReport.scratchSales)}`}
              />

              <ReportRow
                label="Scratch Payouts"
                value={`-$${money(
                  Math.abs(Number(selectedReport.scratchPayouts || 0)),
                )}`}
                last
              />
            </div>

            {/* CASH RECONCILIATION */}
            <h3 className="mt-7 text-xl font-bold">Cash Reconciliation</h3>

            <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                <div className="text-sm text-slate-400">Opening Float</div>

                <div className="mt-2 text-2xl font-bold">
                  ${money(selectedReport.openingFloat)}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-900 bg-emerald-950/20 p-4">
                <div className="text-sm text-emerald-400">Expected</div>

                <div className="mt-2 text-2xl font-bold text-emerald-300">
                  ${money(selectedReport.expectedDrawerCash)}
                </div>
              </div>

              <div className="rounded-xl border border-blue-900 bg-blue-950/20 p-4">
                <div className="text-sm text-blue-400">Counted</div>

                <div className="mt-2 text-2xl font-bold text-blue-300">
                  ${money(selectedReport.countedDrawerCash)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                <div className="text-sm text-slate-400">Over / Short</div>

                <div
                  className={`mt-2 text-2xl font-bold ${
                    Math.abs(Number(selectedReport.variance || 0)) < 0.001
                      ? "text-emerald-300"
                      : Number(selectedReport.variance || 0) > 0
                        ? "text-blue-300"
                        : "text-red-300"
                  }`}
                >
                  {Number(selectedReport.variance || 0) > 0 ? "+" : ""}$
                  {money(selectedReport.variance)}
                </div>
              </div>
            </div>

            {/* REGISTER CLOSING DETAILS */}
            <h3 className="mt-7 text-xl font-bold">Register Closing Details</h3>

            <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <ReportRow
                label="Closed At"
                value={
                  selectedReport.closedAt
                    ? dateTime(selectedReport.closedAt)
                    : "Not recorded"
                }
              />

              <ReportRow
                label="Expected Drawer"
                value={`$${money(selectedReport.expectedDrawerCash)}`}
              />

              <ReportRow
                label="Counted Drawer"
                value={`$${money(selectedReport.countedDrawerCash)}`}
              />

              <ReportRow
                label="Over / Short"
                value={`${
                  Number(selectedReport.variance || 0) > 0 ? "+" : ""
                }$${money(selectedReport.variance)}`}
                color={
                  Math.abs(Number(selectedReport.variance || 0)) < 0.001
                    ? "text-emerald-300"
                    : Number(selectedReport.variance || 0) > 0
                      ? "text-blue-300"
                      : "text-red-300"
                }
              />

              <ReportRow
                label="Closing Notes"
                value={selectedReport.closingNotes || "None"}
                last
              />
            </div>

            {/* ACTIONS */}
            <div className="no-print mt-7 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="rounded-xl border border-slate-600 bg-[#132943] py-4 font-bold"
              >
                Close
              </button>

              <button
                type="button"
                onClick={printReport}
                className="flex items-center justify-center gap-2 rounded-xl bg-purple-700 py-4 font-bold hover:bg-purple-600"
              >
                <Printer size={20} />
                Print Z Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReportRow({ label, value, color = "", last = false }) {
  return (
    <div
      className={`flex items-center justify-between gap-6 py-3 ${
        last ? "" : "border-b border-slate-800"
      }`}
    >
      <span className={color || "text-slate-300"}>{label}</span>

      <b className={`text-right tabular-nums ${color || ""}`}>{value}</b>
    </div>
  );
}
