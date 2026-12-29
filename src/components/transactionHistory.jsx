import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Eye,
  History,
  Printer,
  Search,
  X,
} from "lucide-react";

import { getSales } from "../services/salesService";

// Convert PostgreSQL sales into the existing Transaction History format.
// Read-only: does not modify database or localStorage records.
const mapDatabaseSaleToTransaction = (sale) => {
  return {
    id: sale.id,
    receiptNumber: sale.receiptNumber,

    date: sale.completedAt || sale.createdAt,

    cashier: sale.cashier,

    storeId: sale.storeId,
    store: sale.storeName,

    registerId: sale.registerId,
    register: sale.registerName,

    paymentMethod: sale.paymentMethod,

    items: (sale.items || []).map((item) => ({
      id: item.productId || item.id,
      databaseId: item.productId,

      name: item.productName,
      qty: item.quantity,
      price: Number(item.unitPrice),

      department: item.department,
      category: item.category,

      zeroRated: item.zeroRated,
      trackInventory: item.trackInventory,
    })),

    payments: (sale.payments || []).map((payment) => ({
      id: payment.id,
      method: payment.method,
      status: payment.status,

      amountApplied: Number(payment.amountApplied),
      amountTendered: Number(payment.amountTendered),
      changeGiven: Number(payment.changeGiven),

      surchargeRate: Number(payment.surchargeRate || 0),
      surchargeAmount: Number(payment.surchargeAmount || 0),
      cashRounding: Number(payment.cashRounding || 0),
    })),

    subtotal: Number(sale.subtotal),
    tax: Number(sale.tax),
    deposits: Number(sale.deposits),

    baseTotal: Number(sale.baseTotal),
    saleTotal: Number(sale.baseTotal),

    creditSurcharge: Number(sale.creditSurcharge || 0),
    cashRounding: Number(sale.cashRounding || 0),

    total: Number(sale.total),

    totalAmountApplied: Number(sale.totalAmountApplied),
    totalAmountTendered: Number(sale.totalAmountTendered),

    changeGiven: Number(sale.changeGiven || 0),

    transactionStatus: "Database",
    source: "postgresql",
  };
};

const getLocalDateKey = (dateValue) => {
  if (!dateValue) return "";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const formatDate = (dateValue) => {
  if (!dateValue) return "Unknown date";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "Unknown date";

  return date.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatTime = (dateValue) => {
  if (!dateValue) return "";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("en-CA", {
    hour: "numeric",
    minute: "2-digit",
  });
};

const formatCurrency = (value) => {
  return Number(value || 0).toFixed(2);
};

const getReceiptLabel = (transaction) => {
  if (transaction.receiptNumber !== undefined) {
    return `#${String(transaction.receiptNumber).padStart(6, "0")}`;
  }

  return transaction.id || "Unknown";
};

const getTransactionPayments = (transaction) => {
  /*
    New split-tender transactions already contain payments.
  */
  if (Array.isArray(transaction.payments) && transaction.payments.length > 0) {
    return transaction.payments;
  }

  /*
    Convert older transactions into one display-only payment line.
    This keeps legacy receipts working.
  */
  if (transaction.paymentMethod) {
    return [
      {
        id: `LEGACY-${transaction.id || transaction.receiptNumber}`,
        method: transaction.paymentMethod,
        amountApplied: Number(
          transaction.baseTotal ??
            transaction.unroundedTotal ??
            transaction.total ??
            0,
        ),
        amountTendered:
          transaction.paymentMethod === "Cash"
            ? Number(transaction.cashReceived ?? transaction.total ?? 0)
            : Number(transaction.total || 0),
        changeGiven: Number(transaction.changeGiven || 0),
        surchargeRate: Number(transaction.creditSurchargeRate || 0),
        surchargeAmount: Number(transaction.creditSurcharge || 0),
        status: "Approved",
      },
    ];
  }

  return [];
};

const getPaymentDisplay = (transaction) => {
  const transactionPayments = getTransactionPayments(transaction);

  const paymentMethods = [
    ...new Set(
      transactionPayments.map((payment) => payment.method).filter(Boolean),
    ),
  ];

  if (paymentMethods.length === 0) {
    return {
      primary: "Unknown",
      secondary: "",
    };
  }

  if (paymentMethods.length === 1) {
    return {
      primary: paymentMethods[0],
      secondary: "",
    };
  }

  return {
    primary: "Mixed Tender",
    secondary: paymentMethods.join(" + "),
  };
};

const getSaleTotal = (transaction) =>
  Number(
    transaction.saleTotal ??
      transaction.baseTotal ??
      transaction.unroundedTotal ??
      transaction.total ??
      0,
  );

const getTotalSurcharges = (transaction) => {
  const transactionPayments = getTransactionPayments(transaction);

  return transactionPayments.reduce(
    (sum, payment) => sum + Number(payment.surchargeAmount || 0),
    0,
  );
};

const getTotalTendered = (transaction) => {
  const transactionPayments = getTransactionPayments(transaction);

  return transactionPayments.reduce(
    (sum, payment) => sum + Number(payment.amountTendered || 0),
    0,
  );
};

const getTotalApplied = (transaction) => {
  return getTransactionPayments(transaction).reduce(
    (sum, payment) => sum + Number(payment.amountApplied || 0),
    0,
  );
};

const getTotalChange = (transaction) => {
  return getTransactionPayments(transaction).reduce(
    (sum, payment) => sum + Number(payment.changeGiven || 0),
    0,
  );
};

export default function TransactionHistory({
  transactions = [],
  zReports = [],
  onBack,
}) {
  const today = getLocalDateKey(new Date());

  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [searchText, setSearchText] = useState("");
  const [selectedTransaction, setSelectedTransaction] = useState(null);

  // PostgreSQL sales are loaded separately from legacy local history.
  const [databaseSales, setDatabaseSales] = useState([]);
  const [databaseSalesLoading, setDatabaseSalesLoading] = useState(true);
  const [databaseSalesError, setDatabaseSalesError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const loadDatabaseSales = async () => {
      try {
        setDatabaseSalesLoading(true);
        setDatabaseSalesError("");

        const sales = await getSales();

        if (!cancelled) {
          setDatabaseSales(sales);
        }
      } catch (error) {
        console.error("Failed to load PostgreSQL sales:", error);

        if (!cancelled) {
          setDatabaseSalesError(
            "Unable to load PostgreSQL sales. Local transaction history remains available.",
          );
        }
      } finally {
        if (!cancelled) {
          setDatabaseSalesLoading(false);
        }
      }
    };

    loadDatabaseSales();

    return () => {
      cancelled = true;
    };
  }, []);

  /*
    Combine active-day transactions with transactions archived
    inside finalized Z Reports.
  */
  const allTransactions = useMemo(() => {
    // Existing current-day transactions.
    const currentTransactions = transactions.map((transaction) => ({
      ...transaction,
      transactionStatus: "Current Day",
      source: "local",
    }));

    // Existing transactions archived in Z Reports.
    const archivedTransactions = zReports.flatMap((report) =>
      Array.isArray(report.transactions)
        ? report.transactions.map((transaction) => ({
            ...transaction,
            archivedZReportId: report.id,
            archivedBusinessDate: report.businessDate,
            transactionStatus: "Archived",
            source: "archive",
          }))
        : [],
    );

    // New PostgreSQL transactions.
    const postgresTransactions = databaseSales.map(
      mapDatabaseSaleToTransaction,
    );

    // Deduplicate by sale ID, never by receipt number.
    const transactionMap = new Map();

    // Preserve existing local receipts, including receipt #20.
    for (const transaction of currentTransactions) {
      if (transaction.id) {
        transactionMap.set(transaction.id, transaction);
      }
    }

    // Preserve archived receipts unless already present.
    for (const transaction of archivedTransactions) {
      if (transaction.id && !transactionMap.has(transaction.id)) {
        transactionMap.set(transaction.id, transaction);
      }
    }

    // Include database sales not already represented locally.
    for (const transaction of postgresTransactions) {
      if (transaction.id && !transactionMap.has(transaction.id)) {
        transactionMap.set(transaction.id, transaction);
      }
    }

    return [...transactionMap.values()].sort(
      (first, second) =>
        new Date(second.date).getTime() - new Date(first.date).getTime(),
    );
  }, [transactions, zReports, databaseSales]);

  const filteredTransactions = useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();

    return allTransactions.filter((transaction) => {
      const transactionDate = getLocalDateKey(transaction.date);

      const matchesFromDate =
        !fromDate || (transactionDate && transactionDate >= fromDate);

      const matchesToDate =
        !toDate || (transactionDate && transactionDate <= toDate);

      const paymentDisplay = getPaymentDisplay(transaction);

      const searchableValues = [
        transaction.id,
        transaction.receiptNumber,
        transaction.paymentMethod,
        transaction.cashier,
        transaction.register,
        transaction.store,
        transaction.total,
        transaction.subtotal,
        paymentDisplay.primary,
        paymentDisplay.secondary,

        ...getTransactionPayments(transaction).map((payment) => payment.method),
      ]
        .filter(
          (value) => value !== undefined && value !== null && value !== "",
        )
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !normalizedSearch || searchableValues.includes(normalizedSearch);

      return matchesFromDate && matchesToDate && matchesSearch;
    });
  }, [allTransactions, fromDate, toDate, searchText]);

  const filteredTotal = filteredTransactions.reduce(
    (sum, transaction) => sum + Number(transaction.total || 0),
    0,
  );

  const resetFilters = () => {
    setFromDate("");
    setToDate("");
    setSearchText("");
  };

  const showToday = () => {
    setFromDate(today);
    setToDate(today);
    setSearchText("");
  };

  const printReceipt = () => {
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

            #printable-transaction,
            #printable-transaction * {
              visibility: visible !important;
            }

            #printable-transaction {
              position: absolute !important;
              top: 0 !important;
              left: 0 !important;
              width: 100% !important;
              min-height: auto !important;
              background: white !important;
              color: black !important;
              border: none !important;
              box-shadow: none !important;
              padding: 20px !important;
            }

            .no-print {
              display: none !important;
            }

            .print-divider {
              border-color: #444 !important;
            }

            @page {
              margin: 10mm;
            }
          }
        `}
      </style>

      {/* Page header */}
      <header className="no-print flex min-h-[72px] items-center gap-4 border-b border-slate-800 bg-[#0a1a2d] px-5">
        <History className="text-cyan-400" size={32} />

        <div>
          <h1 className="text-2xl font-bold">Transaction History</h1>

          <p className="text-xs text-slate-400">
            Search, review and reprint completed transactions
          </p>
        </div>

        <div className="flex-1" />

        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#10233a] px-4 py-3 font-semibold hover:border-blue-500"
        >
          <ArrowLeft size={19} />
          Back to POS
        </button>
      </header>

      <main className="no-print mx-auto max-w-7xl p-6">
        {/* Filters */}
        <section className="rounded-3xl border border-slate-800 bg-[#0c1c30] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold">Find a Transaction</h2>

              <p className="mt-1 text-sm text-slate-400">
                Search current-day and previously archived transactions.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={showToday}
                className="rounded-xl border border-cyan-800 bg-cyan-950/30 px-4 py-2 font-semibold text-cyan-300 hover:border-cyan-500"
              >
                Today
              </button>

              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-slate-700 bg-[#132943] px-4 py-2 font-semibold hover:border-blue-500"
              >
                All Transactions
              </button>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-300">
                From Date
              </label>

              <div className="relative">
                <CalendarDays
                  className="absolute left-3 top-3 text-slate-500"
                  size={20}
                />

                <input
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#091827] py-3 pl-11 pr-3 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-300">
                To Date
              </label>

              <div className="relative">
                <CalendarDays
                  className="absolute left-3 top-3 text-slate-500"
                  size={20}
                />

                <input
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#091827] py-3 pl-11 pr-3 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-semibold text-slate-300">
                Search
              </label>

              <div className="relative">
                <Search
                  className="absolute left-3 top-3 text-slate-500"
                  size={20}
                />

                <input
                  type="text"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Receipt, transaction ID, payment, cashier or amount"
                  className="w-full rounded-xl border border-slate-700 bg-[#091827] py-3 pl-11 pr-11 outline-none focus:border-blue-500"
                />

                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText("")}
                    className="absolute right-3 top-3 text-slate-400 hover:text-white"
                    aria-label="Clear search"
                  >
                    <X size={20} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Summary */}
        <section className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-blue-900 bg-blue-950/20 p-5">
            <div className="text-sm font-semibold uppercase text-blue-400">
              Transactions Found
            </div>

            <div className="mt-2 text-3xl font-bold">
              {filteredTransactions.length}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-900 bg-emerald-950/20 p-5">
            <div className="text-sm font-semibold uppercase text-emerald-400">
              Filtered Total
            </div>

            <div className="mt-2 text-3xl font-bold text-emerald-300">
              ${filteredTotal.toFixed(2)}
            </div>
          </div>

          <div className="rounded-2xl border border-purple-900 bg-purple-950/20 p-5">
            <div className="text-sm font-semibold uppercase text-purple-400">
              Total Stored
            </div>

            <div className="mt-2 text-3xl font-bold">
              {allTransactions.length}
            </div>
          </div>
        </section>

        {/* Transaction table */}
        <section className="mt-5 overflow-hidden rounded-3xl border border-slate-800 bg-[#0c1c30]">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#132943] text-left text-sm uppercase text-slate-300">
                <tr>
                  <th className="px-5 py-4">Receipt</th>
                  <th className="px-5 py-4">Date</th>
                  <th className="px-5 py-4">Time</th>
                  <th className="px-5 py-4">Cashier</th>
                  <th className="px-5 py-4">Payment</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4 text-right">Total</th>
                  <th className="px-5 py-4 text-center">Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan="8"
                      className="px-5 py-20 text-center text-slate-500"
                    >
                      <History className="mx-auto mb-3" size={42} />

                      <div className="text-lg font-semibold">
                        No transactions found
                      </div>

                      <div className="mt-1 text-sm">
                        Try changing the date range or search value.
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((transaction) => {
                    const paymentDisplay = getPaymentDisplay(transaction);

                    return (
                      <tr
                        key={transaction.id}
                        className="border-t border-slate-800 hover:bg-[#10233a]"
                      >
                        <td className="px-5 py-4 font-bold text-cyan-300">
                          {getReceiptLabel(transaction)}
                        </td>

                        <td className="px-5 py-4">
                          {formatDate(transaction.date)}
                        </td>

                        <td className="px-5 py-4 text-slate-300">
                          {formatTime(transaction.date)}
                        </td>

                        <td className="px-5 py-4">
                          {transaction.cashier || "Unknown"}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-block rounded-full border px-3 py-1 text-sm font-semibold ${
                              paymentDisplay.primary === "Mixed Tender"
                                ? "border-cyan-800 bg-cyan-950/30 text-cyan-300"
                                : "border-blue-800 bg-blue-950/30 text-blue-300"
                            }`}
                          >
                            {paymentDisplay.primary}
                          </span>

                          {paymentDisplay.secondary && (
                            <div className="mt-2 text-xs text-slate-400">
                              {paymentDisplay.secondary}
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              transaction.transactionStatus === "Archived"
                                ? "bg-purple-950/40 text-purple-300"
                                : transaction.transactionStatus === "Database"
                                  ? "bg-blue-950/40 text-blue-300"
                                  : "bg-emerald-950/40 text-emerald-300"
                            }`}
                          >
                            {transaction.transactionStatus}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-right text-lg font-bold tabular-nums">
                          ${formatCurrency(transaction.total)}
                        </td>

                        <td className="px-5 py-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedTransaction(transaction)}
                            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 font-semibold hover:bg-blue-500"
                          >
                            <Eye size={18} />
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Transaction detail and printable receipt */}
      {selectedTransaction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5">
          <div
            id="printable-transaction"
            className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-cyan-800 bg-[#0c1c30] p-7 shadow-2xl"
          >
            <div className="no-print flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold uppercase tracking-wide text-cyan-400">
                  Transaction Details
                </div>

                <h2 className="mt-1 text-3xl font-bold">
                  {getReceiptLabel(selectedTransaction)}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTransaction(null)}
                className="rounded-xl border border-slate-700 bg-[#132943] p-3 hover:border-red-500"
                aria-label="Close transaction details"
              >
                <X size={22} />
              </button>
            </div>

            {/* Basic receipt heading */}
            <div className="mt-4 text-center">
              <div className="text-2xl font-bold">
                {selectedTransaction.store || "Royal Foodland"}
              </div>
              <div className="mt-1 text-sm text-slate-400">
                NexaPOS Transaction Receipt
              </div>
            </div>

            <div className="print-divider mt-6 border-y border-slate-700 py-4 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-slate-400">Receipt</span>
                <b>{getReceiptLabel(selectedTransaction)}</b>
              </div>

              <div className="mt-2 flex justify-between gap-4">
                <span className="text-slate-400">Date</span>
                <b>
                  {formatDate(selectedTransaction.date)}{" "}
                  {formatTime(selectedTransaction.date)}
                </b>
              </div>

              <div className="mt-2 flex justify-between gap-4">
                <span className="text-slate-400">Cashier</span>
                <b>{selectedTransaction.cashier || "Unknown"}</b>
              </div>

              <div className="mt-2 flex justify-between gap-4">
                <span className="text-slate-400">Register</span>
                <b>{selectedTransaction.register || "Unknown"}</b>
              </div>

              <div className="mt-2 flex justify-between gap-4">
                <span className="text-slate-400">Transaction ID</span>
                <b className="break-all text-right">
                  {selectedTransaction.id || "Unknown"}
                </b>
              </div>
            </div>

            {/* Items */}
            <div className="mt-6">
              <h3 className="text-lg font-bold">Items</h3>

              <div className="print-divider mt-3 border-y border-slate-700">
                {selectedTransaction.items?.map((item, index) => (
                  <div
                    key={`${item.id}-${index}`}
                    className="print-divider border-b border-slate-800 py-3 last:border-b-0"
                  >
                    <div className="flex justify-between gap-4">
                      <div>
                        <div className="font-semibold">
                          {item.name || "Unknown item"}
                        </div>

                        <div className="mt-1 text-sm text-slate-400">
                          {item.qty} × ${formatCurrency(Math.abs(item.price))}
                        </div>
                      </div>

                      <b className="tabular-nums">
                        {Number(item.price || 0) < 0 ? "-" : ""}$
                        {formatCurrency(
                          Math.abs(
                            Number(item.price || 0) * Number(item.qty || 0),
                          ),
                        )}
                      </b>
                    </div>
                  </div>
                ))}

                {!selectedTransaction.items?.length && (
                  <div className="py-5 text-center text-slate-500">
                    No item details available.
                  </div>
                )}
              </div>
            </div>

            {/* TRANSACTION TOTALS */}
            <div className="mt-6 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Subtotal</span>

                <b>${formatCurrency(selectedTransaction.subtotal)}</b>
              </div>

              <div className="flex justify-between">
                <span className="text-slate-400">HST</span>

                <b>${formatCurrency(selectedTransaction.tax)}</b>
              </div>

              {Number(selectedTransaction.deposits || 0) !== 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Bottle Deposits</span>

                  <b>${formatCurrency(selectedTransaction.deposits)}</b>
                </div>
              )}

              <div className="print-divider mt-3 flex justify-between border-t border-slate-600 pt-4 text-xl">
                <b>Sale Total</b>

                <b>${formatCurrency(getSaleTotal(selectedTransaction))}</b>
              </div>

              {getTotalSurcharges(selectedTransaction) > 0 && (
                <div className="flex justify-between text-amber-300">
                  <span>Total Credit Surcharge</span>

                  <b>
                    ${formatCurrency(getTotalSurcharges(selectedTransaction))}
                  </b>
                </div>
              )}
              {getTotalChange(selectedTransaction) > 0 && (
                <div className="flex justify-between text-emerald-300">
                  <span>Total Change Given</span>

                  <b>${formatCurrency(getTotalChange(selectedTransaction))}</b>
                </div>
              )}

              <div className="flex justify-between border-t border-slate-600 pt-4 text-2xl">
                <b>Total Charged</b>

                <b className="text-emerald-300">
                  ${formatCurrency(selectedTransaction.total)}
                </b>
              </div>
            </div>

            {/* Payment */}
            {/* PAYMENT BREAKDOWN */}
            <div className="mt-6 rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="flex justify-between">
                <span className="text-slate-400">Payment</span>

                <b>{getPaymentDisplay(selectedTransaction).primary}</b>
              </div>

              {getPaymentDisplay(selectedTransaction).secondary && (
                <div className="mt-2 text-right text-sm text-cyan-300">
                  {getPaymentDisplay(selectedTransaction).secondary}
                </div>
              )}

              <div className="print-divider mt-4 border-t border-slate-700 pt-4">
                <div className="mb-3 text-sm font-bold uppercase tracking-wide text-cyan-400">
                  Payments Applied
                </div>

                <div className="space-y-3">
                  {getTransactionPayments(selectedTransaction).map(
                    (paymentLine) => (
                      <div
                        key={paymentLine.id}
                        className="rounded-xl border border-slate-700 bg-[#091827] p-4"
                      >
                        <div className="flex justify-between gap-4">
                          <b>{paymentLine.method}</b>

                          <b className="tabular-nums">
                            ${formatCurrency(paymentLine.amountApplied)}
                          </b>
                        </div>

                        <div className="mt-1 text-xs text-slate-500">
                          Amount applied to sale
                        </div>

                        {paymentLine.method === "Cash" && (
                          <>
                            <div className="mt-3 flex justify-between text-sm">
                              <span className="text-slate-400">
                                Cash Tendered
                              </span>

                              <b>
                                ${formatCurrency(paymentLine.amountTendered)}
                              </b>
                            </div>

                            {Number(paymentLine.changeGiven || 0) > 0 && (
                              <div className="mt-2 flex justify-between text-sm text-emerald-300">
                                <span>Change Given</span>

                                <b>
                                  ${formatCurrency(paymentLine.changeGiven)}
                                </b>
                              </div>
                            )}
                          </>
                        )}

                        {paymentLine.method === "Credit" && (
                          <>
                            {Number(paymentLine.surchargeAmount || 0) > 0 && (
                              <div className="mt-3 flex justify-between text-sm text-amber-300">
                                <span>
                                  Credit Surcharge
                                  {Number(paymentLine.surchargeRate || 0) >
                                    0 && (
                                    <span className="ml-1 text-xs">
                                      (
                                      {(
                                        Number(paymentLine.surchargeRate) * 100
                                      ).toFixed(2)}
                                      %)
                                    </span>
                                  )}
                                </span>

                                <b>
                                  ${formatCurrency(paymentLine.surchargeAmount)}
                                </b>
                              </div>
                            )}

                            <div className="mt-2 flex justify-between text-sm">
                              <span className="text-slate-400">
                                Card Charged
                              </span>

                              <b>
                                ${formatCurrency(paymentLine.amountTendered)}
                              </b>
                            </div>
                          </>
                        )}

                        {(paymentLine.method === "Debit" ||
                          paymentLine.method === "Gift Card") && (
                          <div className="mt-3 flex justify-between text-sm">
                            <span className="text-slate-400">
                              Amount Processed
                            </span>

                            <b>${formatCurrency(paymentLine.amountTendered)}</b>
                          </div>
                        )}

                        {paymentLine.status && (
                          <div className="mt-3 inline-block rounded-full bg-emerald-950/40 px-3 py-1 text-xs font-semibold text-emerald-300">
                            {paymentLine.status}
                          </div>
                        )}
                      </div>
                    ),
                  )}
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-700 pt-4">
                  <div className="flex justify-between">
                    <span className="text-slate-400">
                      Total Applied to Sale
                    </span>

                    <b>
                      $
                      {formatCurrency(
                        getTransactionPayments(selectedTransaction).reduce(
                          (sum, payment) =>
                            sum + Number(payment.amountApplied || 0),
                          0,
                        ),
                      )}
                    </b>
                  </div>

                  {Math.abs(Number(selectedTransaction.cashRounding || 0)) >
                    0.001 && (
                    <div className="flex justify-between text-amber-300">
                      <span>Cash Rounding</span>

                      <b>
                        {Number(selectedTransaction.cashRounding) > 0
                          ? "+"
                          : ""}
                        ${formatCurrency(selectedTransaction.cashRounding)}
                      </b>
                    </div>
                  )}

                  {getTotalSurcharges(selectedTransaction) > 0 && (
                    <div className="flex justify-between text-amber-300">
                      <span>Total Surcharges</span>

                      <b>
                        $
                        {formatCurrency(
                          getTotalSurcharges(selectedTransaction),
                        )}
                      </b>
                    </div>
                  )}

                  <div className="flex justify-between text-lg">
                    <span className="font-bold">Total Tendered</span>

                    <b>
                      ${formatCurrency(getTotalTendered(selectedTransaction))}
                    </b>
                  </div>
                </div>
              </div>
            </div>

            <div className="no-print mt-7 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedTransaction(null)}
                className="rounded-xl border border-slate-600 bg-[#132943] py-4 font-bold hover:border-blue-500"
              >
                Close
              </button>

              <button
                type="button"
                onClick={printReceipt}
                className="flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-4 font-bold hover:bg-cyan-500"
              >
                <Printer size={20} />
                Print Receipt
              </button>
            </div>

            <div className="no-print mt-4 text-center text-xs text-slate-500">
              Receipt printing is functional. The final receipt layout will be
              improved separately.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
