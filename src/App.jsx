import React, { useEffect, useMemo, useRef, useState } from "react";

import Shell from "./components/Shell";
import Header from "./components/Header";
import LoginPage from "./pages/LoginPage";
import RegisterControlPage from "./pages/RegisterControlPage";
import POSPage from "./pages/POSPage";
import TransactionHistory from "./components/transactionHistory";
import AdminPage from "./admin/AdminPage";
import ZReportHistory from "./reports/ZReportHistory";

import {
  getActiveRegister,
  getOrganizationSettings,
} from "./services/organizationService";

import {
  LockKeyhole,
  Banknote,
  X,
  CreditCard,
  Gift,
  CheckCircle2,
  ShieldCheck,
  LogIn,
  LogOut,
  FileText,
  CalendarCheck,
} from "lucide-react";

import { getPOSProducts } from "./services/posProductService";
import {
  getSaleStatus,
  createSale,
  buildSalePayload,
  getSales,
  getRegisterSession,
  finalizeRegisterSession,
  createRegisterSession,
} from "./services/salesService";
import { categories } from "./data/categories";
import { lotteryActions } from "./data/lotteryActions";
import { cashDenominations } from "./data/cashDenominations";
import { posSettings } from "./config/posSettings";

export default function App() {
  // Stable sale ID for inventory processing and safe retries.
  const pendingSaleId = useRef(
    localStorage.getItem("nexapos-pending-sale-id") || null,
  );

  const pendingCheckout = useRef(
    JSON.parse(localStorage.getItem("nexapos-pending-checkout") || "null"),
  );

  // Prevent simultaneous checkout requests.
  const checkoutInProgress = useRef(false);

  const [checkoutError, setCheckoutError] = useState(() =>
    localStorage.getItem("nexapos-pending-sale-id")
      ? "An unfinished inventory transaction was detected. " +
        "Do not start another sale until this transaction is reconciled."
      : "",
  );
  const [checkoutSaving, setCheckoutSaving] = useState(false);

  const [recoveryStatus, setRecoveryStatus] = useState(null);

  useEffect(() => {
    console.log("NEXAPOS ENVIRONMENT CHECK", {
      devMode: import.meta.env.DEV,
      productionMode: import.meta.env.PROD,
      mode: import.meta.env.MODE,
    });
  }, []);

  const getPendingCheckout = () => {
    const savedSnapshot = localStorage.getItem("nexapos-pending-checkout");

    if (!savedSnapshot) {
      return null;
    }

    let snapshot;

    try {
      snapshot = JSON.parse(savedSnapshot);
    } catch {
      return null;
    }

    pendingCheckout.current = snapshot;

    if (!snapshot || typeof snapshot !== "object") {
      return null;
    }

    // Accept existing snapshots and the new version 1 format.
    if (snapshot.version !== undefined && snapshot.version !== 1) {
      return null;
    }

    // Validate the saved payment summary when present.
    if (
      snapshot.paymentApplied !== undefined &&
      (!Number.isFinite(Number(snapshot.paymentApplied)) ||
        Number(snapshot.paymentApplied) < 0)
    ) {
      return null;
    }

    if (
      snapshot.paymentMethod !== undefined &&
      (typeof snapshot.paymentMethod !== "string" ||
        snapshot.paymentMethod.trim() === "")
    ) {
      return null;
    }

    if (
      typeof snapshot.saleId !== "string" ||
      !snapshot.saleId.startsWith("SALE-") ||
      snapshot.saleId !== pendingSaleId.current
    ) {
      return null;
    }

    if (
      !Array.isArray(snapshot.cart) ||
      snapshot.cart.length === 0 ||
      !Array.isArray(snapshot.items) ||
      !Array.isArray(snapshot.payments) ||
      snapshot.payments.length === 0
    ) {
      return null;
    }

    const validItems = snapshot.items.every(
      (item) =>
        typeof item.id === "string" &&
        item.id.trim() !== "" &&
        Number.isInteger(item.qty) &&
        item.qty > 0,
    );

    // Reconstruct the expected inventory items from the saved cart.
    const expectedInventoryItems = snapshot.cart
      .filter((item) => !item.special)
      .map((item) => ({
        id: String(item.databaseId || item.id),
        qty: Number(item.qty),
      }));

    // Normalize item quantities by product ID.
    const normalizeInventoryItems = (items) => {
      const quantities = new Map();

      for (const item of items) {
        const id = String(item.id);
        const qty = Number(item.qty);

        if (!id || !Number.isInteger(qty) || qty <= 0) {
          return null;
        }

        quantities.set(id, (quantities.get(id) || 0) + qty);
      }

      return [...quantities.entries()]
        .sort(([idA], [idB]) => idA.localeCompare(idB))
        .map(([id, qty]) => ({ id, qty }));
    };

    const expectedItems = normalizeInventoryItems(expectedInventoryItems);
    const savedItems = normalizeInventoryItems(snapshot.items);

    const inventoryMatches =
      expectedItems !== null &&
      savedItems !== null &&
      JSON.stringify(expectedItems) === JSON.stringify(savedItems);

    if (!inventoryMatches) {
      return null;
    }

    const validPayments = snapshot.payments.every(
      (payment) =>
        typeof payment.method === "string" &&
        Number.isFinite(Number(payment.amountApplied)) &&
        Number(payment.amountApplied) >= 0,
    );

    const validTotals =
      Number.isFinite(Number(snapshot.subtotal)) &&
      Number.isFinite(Number(snapshot.tax)) &&
      Number.isFinite(Number(snapshot.deposits)) &&
      Number.isFinite(Number(snapshot.total));

    if (!validItems || !validPayments || !validTotals) {
      return null;
    }

    const totalPaid = snapshot.payments.reduce(
      (sum, payment) => sum + Number(payment.amountApplied || 0),
      0,
    );

    // Confirm the saved payment summary matches the payment lines.
    if (
      snapshot.paymentApplied !== undefined &&
      roundMoney(snapshot.paymentApplied) !== roundMoney(totalPaid)
    ) {
      return null;
    }

    // Confirm the saved payment method matches the payment lines.
    if (snapshot.paymentMethod !== undefined) {
      const methods = [
        ...new Set(snapshot.payments.map((payment) => payment.method)),
      ];

      const expectedMethod = methods.length === 1 ? methods[0] : "Mixed Tender";

      if (snapshot.paymentMethod !== expectedMethod) {
        return null;
      }
    }

    if (roundMoney(totalPaid) < roundMoney(snapshot.total)) {
      return null;
    }

    return snapshot;
  };

  // Check whether a sale already exists in current or archived history.
  const isSaleRecordedLocally = (saleId) => {
    if (!saleId || typeof saleId !== "string") {
      return false;
    }

    try {
      const currentTransactions = JSON.parse(
        localStorage.getItem("nexapos-transactions") || "[]",
      );

      const archivedReports = JSON.parse(
        localStorage.getItem("nexapos-z-reports") || "[]",
      );

      if (
        !Array.isArray(currentTransactions) ||
        !Array.isArray(archivedReports)
      ) {
        throw new Error("Invalid transaction history format.");
      }

      const existsInCurrent = currentTransactions.some(
        (transaction) => transaction.id === saleId,
      );

      const existsInArchive = archivedReports.some((report) =>
        (report.transactions || []).some(
          (transaction) => transaction.id === saleId,
        ),
      );

      return existsInCurrent || existsInArchive;
    } catch (error) {
      console.error("Unable to verify local transaction history:", error);

      // Fail closed: do not allow recovery if history cannot be verified.
      return true;
    }
  };

  // Compare the current checkout with the saved pending checkout.
  const doesCheckoutMatchSnapshot = (
    snapshot,
    currentCart,
    currentPayments,
  ) => {
    if (!snapshot) return false;

    if (
      !Array.isArray(currentCart) ||
      !Array.isArray(currentPayments) ||
      !Array.isArray(snapshot.cart) ||
      !Array.isArray(snapshot.payments)
    ) {
      return false;
    }

    const normalizeItems = (items) =>
      items
        .map((item) => ({
          id: String(item.databaseId || item.id),
          qty: Number(item.qty),
        }))
        .sort((a, b) => a.id.localeCompare(b.id));

    const normalizePayments = (payments) =>
      payments
        .map((payment) => ({
          id: payment.id,
          method: payment.method,
          amountApplied: roundMoney(payment.amountApplied),
          amountTendered: roundMoney(payment.amountTendered),
        }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));

    return (
      JSON.stringify(normalizeItems(snapshot.cart)) ===
        JSON.stringify(normalizeItems(currentCart)) &&
      JSON.stringify(normalizePayments(snapshot.payments)) ===
        JSON.stringify(normalizePayments(currentPayments))
    );
  };

  // Determine whether a pending checkout is eligible for recovery.
  const getRecoveryEligibility = () => {
    const snapshot = getPendingCheckout();

    if (!snapshot) {
      return {
        eligible: false,
        reason: "Pending checkout snapshot is missing or invalid.",
      };
    }

    if (isSaleRecordedLocally(snapshot.saleId)) {
      return {
        eligible: false,
        reason: "This sale already exists in transaction history.",
      };
    }

    if (
      !Array.isArray(snapshot.items) ||
      snapshot.items.length === 0 ||
      !Array.isArray(snapshot.payments) ||
      snapshot.payments.length === 0
    ) {
      return {
        eligible: false,
        reason: "Inventory or payment information is incomplete.",
      };
    }

    const totalPaid = roundMoney(
      snapshot.payments.reduce(
        (sum, payment) => sum + Number(payment.amountApplied || 0),
        0,
      ),
    );

    if (totalPaid < roundMoney(snapshot.total)) {
      return {
        eligible: false,
        reason: "The saved payment does not cover the sale total.",
      };
    }

    return {
      eligible: true,
      reason: "Snapshot is structurally valid for recovery assessment.",
      snapshot,
    };
  };

  // Assess a pending sale without modifying inventory or payments.
  const assessPendingCheckout = async () => {
    if (checkoutInProgress.current) return;

    const eligibility = getRecoveryEligibility();

    if (!eligibility.eligible) {
      setRecoveryStatus(null);

      setCheckoutError(
        eligibility.reason + " Do not retry the payment or start another sale.",
      );

      return;
    }

    const snapshot = eligibility.snapshot;

    try {
      checkoutInProgress.current = true;
      setCheckoutSaving(true);
      setCheckoutError("");
      setRecoveryStatus(null);

      if (isSaleRecordedLocally(snapshot.saleId)) {
        setRecoveryStatus({
          saleId: snapshot.saleId,
          status: "LOCAL_RECORD_EXISTS",
          canRetry: false,
        });

        setCheckoutError(
          "This sale already exists in transaction history. " +
            "Do not create another transaction. Reconciliation is required.",
        );
        return;
      }

      const response = await fetch(
        `http://localhost:3001/api/inventory/sale-status/${encodeURIComponent(
          snapshot.saleId,
        )}`,
      );

      if (!response.ok) {
        throw new Error("Unable to verify the pending inventory sale.");
      }

      const result = await response.json();

      if (result.saleId !== snapshot.saleId) {
        throw new Error("Sale ID mismatch during recovery assessment.");
      }

      // Check whether PostgreSQL already contains the financial sale.
      const financialStatus = await getSaleStatus(snapshot.saleId);

      if (financialStatus.recorded === true) {
        setRecoveryStatus({
          saleId: snapshot.saleId,
          status: "FINANCIAL_SALE_RECORDED",
          inventoryStatus: result.status,
          canRetry: false,
        });

        setCheckoutError(
          "This sale is already recorded in PostgreSQL. " +
            "Do not process another payment or create another sale. " +
            "Verify inventory and local transaction history before reconciliation.",
        );

        return;
      }

      if (
        financialStatus.recorded !== false ||
        financialStatus.status !== "NOT_FOUND"
      ) {
        throw new Error("Unexpected financial sale status.");
      }

      if (result.status === "COMPLETED" && result.processed === true) {
        // Inventory is already processed.
        // Never submit another inventory deduction from this recovery state.
        if (isSaleRecordedLocally(snapshot.saleId)) {
          setRecoveryStatus({
            saleId: snapshot.saleId,
            status: "LOCAL_RECORD_EXISTS",
            canRetry: false,
          });

          setCheckoutError(
            "This sale is already recorded locally. " +
              "Do not create another transaction.",
          );

          return;
        }

        setRecoveryStatus({
          saleId: snapshot.saleId,
          status: "INVENTORY_COMPLETED",
          inventoryProcessed: true,
          requiresReconciliation: true,
          canRetry: false,
        });

        setCheckoutError(
          "Inventory processing is already completed. " +
            "Do not deduct inventory again. Verify payment and transaction " +
            "history before completing reconciliation.",
        );
        return;
      }

      if (result.status === "NOT_FOUND" && result.processed === false) {
        setRecoveryStatus({
          saleId: snapshot.saleId,
          status: "INVENTORY_NOT_FOUND",
          canRetry: false,
        });

        setCheckoutError(
          "Inventory processing has not been recorded for this sale. " +
            "The original checkout is preserved. Verify payment before retrying.",
        );
        return;
      }

      setRecoveryStatus({
        saleId: snapshot.saleId,
        status: "UNKNOWN",
        canRetry: false,
      });

      setCheckoutError(
        "Unexpected inventory status. Manual reconciliation is required.",
      );
    } catch (error) {
      console.error("Pending checkout assessment failed:", error);

      setCheckoutError(
        "Unable to assess the pending sale. " +
          "Keep the checkout locked until connectivity is restored.",
      );
    } finally {
      checkoutInProgress.current = false;
      setCheckoutSaving(false);
    }
  };

  // Build a local transaction from a validated sandbox checkout snapshot.
  const buildRecoveredCashTransaction = (snapshot, currentTransactions) => {
    if (
      !snapshot ||
      !Array.isArray(snapshot.payments) ||
      snapshot.payments.length !== 1 ||
      snapshot.payments[0].method !== "Cash"
    ) {
      throw new Error("Only sandbox cash recovery is supported.");
    }

    const payment = snapshot.payments[0];

    const cashRounding = roundMoney(payment.cashRounding || 0);

    return {
      id: snapshot.saleId,
      receiptNumber: currentTransactions.length + 1,
      date: new Date().toISOString(),

      cashier: snapshot.cashier,
      storeId: snapshot.storeId,
      store: snapshot.store,
      registerId: snapshot.registerId,
      register: snapshot.register,

      paymentMethod: "Cash",
      paymentMethods: ["Cash"],

      payments: snapshot.payments.map((line) => ({ ...line })),
      items: snapshot.cart.map((item) => ({ ...item })),

      subtotal: snapshot.subtotal,
      tax: snapshot.tax,
      deposits: snapshot.deposits,

      baseTotal: snapshot.total,
      saleTotal: snapshot.total,
      creditSurcharge: 0,

      total: roundMoney(snapshot.total + cashRounding),

      totalAmountApplied: roundMoney(payment.amountApplied),
      totalAmountTendered: roundMoney(payment.amountTendered),

      cashReceived: roundMoney(payment.amountTendered),
      changeGiven: roundMoney(payment.changeGiven || 0),
      cashRounding,
    };
  };

  // Compare completed PostgreSQL inventory movements with the saved checkout.
  // This is read-only and does not modify inventory or transactions.
  const verifyCompletedInventorySale = async (snapshot) => {
    if (!snapshot?.saleId || !Array.isArray(snapshot.items)) {
      throw new Error("Invalid pending checkout snapshot.");
    }

    const response = await fetch(
      `http://localhost:3001/api/inventory/sale-status/${encodeURIComponent(
        snapshot.saleId,
      )}`,
    );

    if (!response.ok) {
      throw new Error("Unable to verify completed inventory sale.");
    }

    const result = await response.json();

    if (
      result.saleId !== snapshot.saleId ||
      result.status !== "COMPLETED" ||
      result.processed !== true
    ) {
      throw new Error("Inventory is not confirmed as completed for this sale.");
    }

    const normalizeItems = (items) => {
      const quantities = new Map();

      for (const item of items) {
        const id = String(item.productId || item.id || "");
        const qty = Math.abs(Number(item.qty ?? item.quantity));

        if (!id || !Number.isInteger(qty) || qty <= 0) {
          throw new Error("Invalid inventory movement details.");
        }

        quantities.set(id, (quantities.get(id) || 0) + qty);
      }

      return [...quantities.entries()]
        .sort(([idA], [idB]) => idA.localeCompare(idB))
        .map(([id, qty]) => ({ id, qty }));
    };

    const expectedItems = normalizeItems(snapshot.items);
    const processedItems = normalizeItems(result.movements || []);

    if (JSON.stringify(expectedItems) !== JSON.stringify(processedItems)) {
      throw new Error(
        "Completed inventory movements do not match the saved checkout.",
      );
    }

    return result;
  };

  // Reconcile an already-processed inventory sale.
  // SANDBOX CASH ONLY. Never use for live payments.
  const reconcileCompletedSandboxCashSale = async () => {
    if (import.meta.env.PROD) {
      setCheckoutError(
        "Sandbox reconciliation is disabled in production mode.",
      );
      return;
    }
    if (checkoutInProgress.current || checkoutSaving) return;

    const eligibility = getRecoveryEligibility();

    if (!eligibility.eligible) {
      setCheckoutError(eligibility.reason);
      return;
    }

    const snapshot = eligibility.snapshot;

    if (
      snapshot.payments.length !== 1 ||
      snapshot.payments[0].method !== "Cash" ||
      !snapshot.cashier ||
      !snapshot.storeId ||
      !snapshot.registerId ||
      recoveryStatus?.saleId !== snapshot.saleId ||
      recoveryStatus?.status !== "INVENTORY_COMPLETED"
    ) {
      setCheckoutError(
        "This sale is not eligible for sandbox cash reconciliation.",
      );
      return;
    }

    const confirmed = window.confirm(
      "SANDBOX INVENTORY RECONCILIATION\n\n" +
        `Sale: ${snapshot.saleId}\n` +
        `Amount: $${roundMoney(snapshot.total).toFixed(2)}\n\n` +
        "Confirm this is a sandbox transaction with no real customer payment.\n\n" +
        "This action will restore the local transaction only. " +
        "Inventory will NOT be deducted again.",
    );

    if (!confirmed) return;

    checkoutInProgress.current = true;
    setCheckoutSaving(true);
    setRecoveryStatus(null);

    try {
      if (isSaleRecordedLocally(snapshot.saleId)) {
        throw new Error("This sale already exists in transaction history.");
      }

      // Verify PostgreSQL has already processed the original sale.
      // This function also checks the inventory movements.
      await verifyCompletedInventorySale(snapshot);

      // Recheck PostgreSQL financial records before local reconciliation.
      const financialStatus = await getSaleStatus(snapshot.saleId);

      if (financialStatus.recorded === true) {
        throw new Error(
          "This sale is already recorded in PostgreSQL. " +
            "Do not create another financial record. " +
            "Database-to-local history reconciliation is required.",
        );
      }

      if (
        financialStatus.recorded !== false ||
        financialStatus.status !== "NOT_FOUND"
      ) {
        throw new Error(
          "Financial sale status is uncertain. Reconciliation stopped.",
        );
      }

      // Read the latest transaction history.
      const currentTransactions = JSON.parse(
        localStorage.getItem("nexapos-transactions") || "[]",
      );

      if (!Array.isArray(currentTransactions)) {
        throw new Error("Invalid transaction history.");
      }

      // Check again before recording.
      if (isSaleRecordedLocally(snapshot.saleId)) {
        throw new Error(
          "A matching transaction already exists. Reconciliation stopped.",
        );
      }

      const transaction = buildRecoveredCashTransaction(
        snapshot,
        currentTransactions,
      );

      const updatedTransactions = [...currentTransactions, transaction];

      // Persist the recovered transaction first.
      localStorage.setItem(
        "nexapos-transactions",
        JSON.stringify(updatedTransactions),
      );

      setTransactions(updatedTransactions);

      // Only clear recovery data after successful persistence.
      localStorage.removeItem("nexapos-pending-sale-id");
      localStorage.removeItem("nexapos-pending-checkout");

      pendingSaleId.current = null;
      pendingCheckout.current = null;

      setCart(snapshot.cart.map((item) => ({ ...item })));
      setPaymentLines(snapshot.payments.map((line) => ({ ...line })));

      setSelectedPaymentMethod("Cash");
      setCashReceived(roundMoney(snapshot.payments[0].amountTendered));

      setCashOpen(false);
      setCreditOpen(false);
      setPaymentOpen(false);

      setCheckoutError("");
      setPaymentComplete(true);

      console.log("Completed inventory sale reconciled:", snapshot.saleId);
    } catch (error) {
      console.error("Completed sale reconciliation failed:", error);

      setCheckoutError(
        error.message || "Reconciliation failed. Keep the pending checkout.",
      );
    } finally {
      checkoutInProgress.current = false;
      setCheckoutSaving(false);
    }
  };

  // Recover a verified sandbox cash sale using its original snapshot.
  // Never use this function for live customer payments.
  const recoverSandboxCashCheckout = async () => {
    if (import.meta.env.PROD) {
      setCheckoutError("Sandbox recovery is disabled in production mode.");
      return;
    }
    if (checkoutInProgress.current || checkoutSaving) return;

    const eligibility = getRecoveryEligibility();

    if (!eligibility.eligible) {
      setCheckoutError(eligibility.reason);
      return;
    }

    const snapshot = eligibility.snapshot;

    // Sandbox cash only. Other payment methods require separate verification.
    if (
      snapshot.payments.length !== 1 ||
      snapshot.payments[0].method !== "Cash" ||
      !snapshot.cashier ||
      !snapshot.storeId ||
      !snapshot.registerId
    ) {
      setCheckoutError(
        "Automatic recovery is restricted to new-format sandbox cash sales. " +
          "Other transactions require manual reconciliation.",
      );
      return;
    }

    const confirmed = window.confirm(
      "SANDBOX CASH RECOVERY\n\n" +
        `Sale: ${snapshot.saleId}\n` +
        `Amount: $${roundMoney(snapshot.total).toFixed(2)}\n\n` +
        "Confirm this is a test transaction with no real customer payment. " +
        "Recovery may deduct inventory and record the sale.",
    );

    if (!confirmed) return;

    checkoutInProgress.current = true;
    setCheckoutSaving(true);
    setRecoveryStatus(null);

    try {
      if (isSaleRecordedLocally(snapshot.saleId)) {
        throw new Error("This sale already exists in transaction history.");
      }

      // Verify the current PostgreSQL status.
      const statusResponse = await fetch(
        `http://localhost:3001/api/inventory/sale-status/${encodeURIComponent(
          snapshot.saleId,
        )}`,
      );

      if (!statusResponse.ok) {
        throw new Error("Unable to verify inventory status.");
      }

      const status = await statusResponse.json();

      if (status.saleId !== snapshot.saleId) {
        throw new Error("Sale ID mismatch.");
      }

      // A completed or uncertain sale requires separate reconciliation.
      if (status.status !== "NOT_FOUND" || status.processed !== false) {
        throw new Error(
          "Inventory is already processed or its status is uncertain. " +
            "Do not retry inventory. Manual reconciliation is required.",
        );
      }

      // Verify the financial sale has not already been recorded.
      const financialStatus = await getSaleStatus(snapshot.saleId);

      if (financialStatus.recorded === true) {
        throw new Error(
          "This sale already exists in PostgreSQL financial records. " +
            "Inventory recovery has been stopped. Manual reconciliation is required.",
        );
      }

      if (
        financialStatus.recorded !== false ||
        financialStatus.status !== "NOT_FOUND"
      ) {
        throw new Error(
          "Financial sale status could not be confirmed. " +
            "Recovery has been stopped.",
        );
      }

      // Retry using the ORIGINAL sale ID and inventory items.
      const response = await fetch(
        "http://localhost:3001/api/inventory/complete-sale",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            saleId: snapshot.saleId,
            items: snapshot.items,
            storeId: snapshot.storeId,
            registerId: snapshot.registerId,
          }),
        },
      );

      const result = await response.json();

      if (
        !response.ok ||
        result.success !== true ||
        result.saleId !== snapshot.saleId
      ) {
        throw new Error(
          result.message || "Inventory recovery was not confirmed.",
        );
      }

      // Read the latest local transaction history.
      const currentTransactions = JSON.parse(
        localStorage.getItem("nexapos-transactions") || "[]",
      );

      if (!Array.isArray(currentTransactions)) {
        throw new Error("Invalid local transaction history.");
      }

      // Recheck current and archived records before writing.
      if (isSaleRecordedLocally(snapshot.saleId)) {
        throw new Error(
          "The sale already exists locally. Do not record it twice.",
        );
      }

      const transaction = buildRecoveredCashTransaction(
        snapshot,
        currentTransactions,
      );

      const payment = snapshot.payments[0];

      const updatedTransactions = [...currentTransactions, transaction];

      // Persist first. Keep the pending snapshot if this fails.
      localStorage.setItem(
        "nexapos-transactions",
        JSON.stringify(updatedTransactions),
      );

      setTransactions(updatedTransactions);

      // Clear the pending checkout only after successful persistence.
      localStorage.removeItem("nexapos-pending-sale-id");
      localStorage.removeItem("nexapos-pending-checkout");

      pendingSaleId.current = null;
      pendingCheckout.current = null;

      setCheckoutError("");
      setRecoveryStatus(null);

      setCart(snapshot.cart.map((item) => ({ ...item })));
      setPaymentLines(snapshot.payments.map((line) => ({ ...line })));

      setSelectedPaymentMethod("Cash");
      setCashReceived(roundMoney(payment.amountTendered));

      setCashOpen(false);
      setCreditOpen(false);
      setPaymentOpen(false);
      setPaymentComplete(true);

      console.log("Sandbox cash recovery completed:", snapshot.saleId);
    } catch (error) {
      console.error("Sandbox recovery failed:", error);

      setCheckoutError(
        error.message ||
          "Recovery failed. Keep the pending sale for reconciliation.",
      );
    } finally {
      checkoutInProgress.current = false;
      setCheckoutSaving(false);
    }
  };

  const checkPendingSaleStatus = async () => {
    if (checkoutInProgress.current) return;

    const snapshot = getPendingCheckout();

    if (!snapshot) {
      setCheckoutError(
        "The pending checkout information is missing or invalid. " +
          "Supervisor reconciliation is required.",
      );
      return;
    }

    try {
      checkoutInProgress.current = true;
      setCheckoutSaving(true);
      setCheckoutError("");
      setRecoveryStatus(null);

      const response = await fetch(
        `http://localhost:3001/api/inventory/sale-status/${encodeURIComponent(
          snapshot.saleId,
        )}`,
      );

      if (!response.ok) {
        throw new Error("Unable to verify the pending sale.");
      }

      const result = await response.json();

      if (result.saleId !== snapshot.saleId) {
        throw new Error("Sale reference mismatch.");
      }

      setRecoveryStatus(result);

      if (result.status === "COMPLETED" && result.processed === true) {
        setCheckoutError(
          "Inventory processing is confirmed for this sale. " +
            "Do not process another payment. Verify the original payment " +
            "and transaction history before reconciliation.",
        );

        return;
      }

      if (result.status === "NOT_FOUND" && result.processed === false) {
        setCheckoutError(
          "No completed inventory record exists for this sale. " +
            "The original checkout is preserved. Do not create a new sale " +
            "or charge the customer again until the payment is verified.",
        );

        return;
      }

      setCheckoutError(
        "The inventory sale has an unexpected status. " +
          "Supervisor reconciliation is required.",
      );
    } catch (error) {
      console.error("Checkout recovery verification failed:", error);

      setCheckoutError(
        "Unable to verify the pending transaction. " +
          "Keep this sale on hold and check the backend connection.",
      );
    } finally {
      checkoutInProgress.current = false;
      setCheckoutSaving(false);
    }
  };

  const isCheckoutLocked = () =>
    checkoutInProgress.current ||
    pendingSaleId.current !== null ||
    paymentComplete;

  const roundMoney = (value) => Number(Number(value || 0).toFixed(2));
  const roundCash = (value) => {
    return Math.round(Math.round(Number(value || 0) * 100) / 5) * 0.05;
  };

  const [organizationSettings, setOrganizationSettings] = useState(
    getOrganizationSettings,
  );
  const activeStore = organizationSettings.store;

  const activeRegister = getActiveRegister(organizationSettings);
  const [screen, setScreen] = useState("login");
  const [pin, setPin] = useState("");
  const [registerOpen, setRegisterOpen] = useState(() => {
    return localStorage.getItem("nexapos-register-open") === "true";
  });

  const [registerOpenedAt, setRegisterOpenedAt] = useState(() => {
    return localStorage.getItem("nexapos-register-opened-at") || null;
  });

  const [openingAmount, setOpeningAmount] = useState(() => {
    return localStorage.getItem("nexapos-opening-amount") || "200.00";
  });
  const [closingAmount, setClosingAmount] = useState("");
  const [category, setCategory] = useState("Popular");
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  useEffect(() => {
    let cancelled = false;

    async function loadProducts() {
      try {
        setProductsLoading(true);
        setProductsError("");

        const databaseProducts = await getPOSProducts();

        if (!cancelled) {
          setProducts(databaseProducts);
        }
      } catch (error) {
        console.error("Failed to load POS products:", error);

        if (!cancelled) {
          setProducts([]);
          setProductsError(
            "Unable to load products from the NexaPOS database.",
          );
        }
      } finally {
        if (!cancelled) {
          setProductsLoading(false);
        }
      }
    }

    loadProducts();

    return () => {
      cancelled = true;
    };
  }, []);
  const [cart, setCart] = useState([]);
  //const [unavailableCartItems, setUnavailableCartItems] = useState([]);
  const [search, setSearch] = useState("");
  const [lotteryAction, setLotteryAction] = useState(null);
  const [customAmount, setCustomAmount] = useState("");
  const [ageProduct, setAgeProduct] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);
  const [cashReceived, setCashReceived] = useState(0);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [offline, setOffline] = useState(false);
  const [dayClosed, setDayClosed] = useState(false);
  const [cashInput, setCashInput] = useState("");
  const [cancelTransactionOpen, setCancelTransactionOpen] = useState(false);
  const [paymentLines, setPaymentLines] = useState([]);
  const emptyClosingDraft = {
    status: "Not Started",
    startedAt: null,
    transactionCountAtStart: 0,
    expectedCashAtStart: 0,
    notes: "",
    denominations: {
      bill100: 0,
      bill50: 0,
      bill20: 0,
      bill10: 0,
      bill5: 0,
      coin2: 0,
      coin1: 0,
      coin025: 0,
      coin010: 0,
      coin005: 0,
    },
  };

  const [closingDraft, setClosingDraft] = useState(() => {
    const savedDraft = localStorage.getItem("nexapos-closing-draft");

    return savedDraft ? JSON.parse(savedDraft) : emptyClosingDraft;
  });
  const [transactions, setTransactions] = useState(() => {
    const saved = localStorage.getItem("nexapos-transactions");
    return saved ? JSON.parse(saved) : [];
  });

  // PostgreSQL sales used for read-only reporting.
  const [databaseSales, setDatabaseSales] = useState([]);
  const [databaseSalesError, setDatabaseSalesError] = useState("");
  const [databaseSalesLoading, setDatabaseSalesLoading] = useState(true);
  const [zFinalizing, setZFinalizing] = useState(false);

  // Prevent overlapping Z Report finalization attempts.
  const zFinalizingRef = useRef(false);

  // Load PostgreSQL sales for reporting.
  // Can be called again before Z Report finalization.
  const refreshDatabaseSales = async () => {
    setDatabaseSalesLoading(true);
    setDatabaseSalesError("");

    try {
      const sales = await getSales();

      if (!Array.isArray(sales)) {
        throw new Error("Invalid PostgreSQL sales response.");
      }

      setDatabaseSales(sales);

      return sales;
    } catch (error) {
      console.error("Failed to refresh PostgreSQL sales:", error);

      setDatabaseSalesError(
        "Unable to refresh PostgreSQL sales for reporting.",
      );

      throw error;
    } finally {
      setDatabaseSalesLoading(false);
    }
  };

  // Initial load when NexaPOS starts.
  useEffect(() => {
    refreshDatabaseSales().catch(() => {
      // Error is already recorded in databaseSalesError.
    });
  }, []);

  const [zReports, setZReports] = useState(() => {
    const saved = localStorage.getItem("nexapos-z-reports");
    return saved ? JSON.parse(saved) : [];
  });

  const [currentZReport, setCurrentZReport] = useState(null);

  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("");

  const [selectedTender, setSelectedTender] = useState("");

  const createPaymentLine = ({
    method,
    amountApplied,
    amountTendered,
    changeGiven = 0,
    surchargeRate = 0,
    surchargeAmount = 0,
    status = "Approved",
  }) => ({
    id: `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,

    method,
    amountApplied: roundMoney(amountApplied),
    amountTendered: roundMoney(amountTendered),
    changeGiven: roundMoney(changeGiven),
    surchargeRate: Number(surchargeRate || 0),
    surchargeAmount: roundMoney(surchargeAmount),
    status,
    createdAt: new Date().toISOString(),
  });

  const addOrUpdateCashPaymentLine = ({
    amountApplied,
    amountTendered,
    changeGiven = 0,
  }) => {
    setPaymentLines((currentLines) => {
      const existingCashLine = currentLines.find(
        (paymentLine) => paymentLine.method === "Cash",
      );

      if (!existingCashLine) {
        return [
          ...currentLines,
          createPaymentLine({
            method: "Cash",
            amountApplied,
            amountTendered,
            changeGiven,
          }),
        ];
      }

      return currentLines.map((paymentLine) =>
        paymentLine.id === existingCashLine.id
          ? {
              ...paymentLine,

              amountApplied: roundMoney(
                Number(paymentLine.amountApplied || 0) +
                  Number(amountApplied || 0),
              ),

              amountTendered: roundMoney(
                Number(paymentLine.amountTendered || 0) +
                  Number(amountTendered || 0),
              ),

              changeGiven: roundMoney(
                Number(paymentLine.changeGiven || 0) + Number(changeGiven || 0),
              ),
            }
          : paymentLine,
      );
    });
  };

  const resetPaymentFlow = () => {
    setPaymentLines([]);
    setCashReceived(0);
    setCashInput("");
    setSelectedTender("");
    setSelectedPaymentMethod("");
    setPaymentOpen(false);
    setCashOpen(false);
    setCreditOpen(false);
    setPaymentComplete(false);
  };

  const mergeCashPaymentLine = (
    currentLines,
    { amountApplied, amountTendered, changeGiven = 0 },
  ) => {
    const existingCashLine = currentLines.find(
      (paymentLine) => paymentLine.method === "Cash",
    );

    if (!existingCashLine) {
      return [
        ...currentLines,
        createPaymentLine({
          method: "Cash",
          amountApplied,
          amountTendered,
          changeGiven,
        }),
      ];
    }

    return currentLines.map((paymentLine) =>
      paymentLine.id === existingCashLine.id
        ? {
            ...paymentLine,

            amountApplied: roundMoney(
              Number(paymentLine.amountApplied || 0) +
                Number(amountApplied || 0),
            ),

            amountTendered: roundMoney(
              Number(paymentLine.amountTendered || 0) +
                Number(amountTendered || 0),
            ),

            changeGiven: roundMoney(
              Number(paymentLine.changeGiven || 0) + Number(changeGiven || 0),
            ),
          }
        : paymentLine,
    );
  };

  // Read-only X Report dataset.
  // Preserve local transactions and add PostgreSQL-only sales.
  const buildReportTransactions = (sales) => {
    const transactionMap = new Map();

    // Sale IDs already included in finalized Z Reports.
    const archivedSaleIds = new Set(
      zReports.flatMap((report) =>
        (report.transactions || [])
          .map((transaction) => transaction.id)
          .filter(Boolean),
      ),
    );

    // Include only local transactions from the active register session.
    const openingDate = registerOpenedAt ? new Date(registerOpenedAt) : null;

    const hasValidOpeningDate =
      openingDate !== null && !Number.isNaN(openingDate.getTime());

    for (const transaction of transactions) {
      const transactionDate = new Date(transaction.date);

      const belongsToActiveRegister =
        transaction.storeId === activeStore.id &&
        transaction.registerId === activeRegister.id;

      const belongsToCurrentSession =
        hasValidOpeningDate &&
        !Number.isNaN(transactionDate.getTime()) &&
        transactionDate >= openingDate;

      if (
        transaction.id &&
        !archivedSaleIds.has(transaction.id) &&
        belongsToActiveRegister &&
        belongsToCurrentSession
      ) {
        transactionMap.set(transaction.id, transaction);
      }
    }

    // Include PostgreSQL sales not already local or archived.
    // Include PostgreSQL sales for the active register session only.
    for (const sale of sales) {
      const saleDate = new Date(sale.completedAt || sale.createdAt);
      const openingDate = registerOpenedAt ? new Date(registerOpenedAt) : null;

      const belongsToActiveRegister =
        sale.storeId === activeStore.id &&
        sale.registerId === activeRegister.id;

      const belongsToCurrentSession =
        openingDate !== null &&
        !Number.isNaN(openingDate.getTime()) &&
        !Number.isNaN(saleDate.getTime()) &&
        saleDate >= openingDate;

      if (
        !sale.id ||
        transactionMap.has(sale.id) ||
        archivedSaleIds.has(sale.id) ||
        !belongsToActiveRegister ||
        !belongsToCurrentSession
      ) {
        continue;
      }

      transactionMap.set(sale.id, {
        id: sale.id,
        receiptNumber: sale.receiptNumber,
        date: sale.completedAt || sale.createdAt,

        cashier: sale.cashier,
        storeId: sale.storeId,
        store: sale.storeName,
        registerId: sale.registerId,
        register: sale.registerName,

        paymentMethod: sale.paymentMethod,

        subtotal: Number(sale.subtotal),
        tax: Number(sale.tax),
        deposits: Number(sale.deposits),
        total: Number(sale.total),
        cashRounding: Number(sale.cashRounding || 0),

        items: (sale.items || []).map((item) => ({
          id: item.productId || item.id,
          databaseId: item.productId,

          name: item.productName,
          qty: Number(item.quantity),
          price: Number(item.unitPrice),

          type: item.itemType,
          department: item.department,
          category: item.category,

          zeroRated: item.zeroRated,
          trackInventory: item.trackInventory,

          lineSubtotal: Number(item.lineSubtotal || 0),
          lineTax: Number(item.lineTax || 0),
          lineDeposit: Number(item.lineDeposit || 0),
          lineTotal: Number(item.lineTotal || 0),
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
      });
    }

    return [...transactionMap.values()];
  };

  // X Report uses the currently loaded PostgreSQL sales.
  const xReportTransactions = buildReportTransactions(databaseSales);

  // X Report totals from deduplicated current-session transactions.
  // Z Report calculations remain unchanged.
  const xReportGrossSales = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) => sum + Number(transaction.subtotal || 0),
      0,
    ),
  );

  const xReportTax = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) => sum + Number(transaction.tax || 0),
      0,
    ),
  );

  const xReportTransactionCount = xReportTransactions.length;

  const xReportDeposits = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) => sum + Number(transaction.deposits || 0),
      0,
    ),
  );

  const grossSales = transactions.reduce(
    (sum, transaction) => sum + transaction.subtotal,
    0,
  );

  const totalTax = transactions.reduce(
    (sum, transaction) => sum + transaction.tax,
    0,
  );

  const totalDeposits = transactions.reduce(
    (sum, transaction) => sum + transaction.deposits,
    0,
  );

  const transactionCount = transactions.length;

  const getTransactionPaymentLines = (transaction) => {
    /*
    New split-tender transactions use the payments array.
  */
    if (
      Array.isArray(transaction.payments) &&
      transaction.payments.length > 0
    ) {
      return transaction.payments;
    }

    /*
    Legacy single-tender transaction support.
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

          surchargeAmount: Number(transaction.creditSurcharge || 0),

          surchargeRate: Number(transaction.creditSurchargeRate || 0),

          status: "Approved",
        },
      ];
    }

    return [];
  };

  const getTenderAppliedTotal = (method) =>
    roundMoney(
      transactions.reduce((transactionSum, transaction) => {
        const transactionPaymentLines = getTransactionPaymentLines(transaction);

        const transactionTenderTotal = transactionPaymentLines
          .filter((paymentLine) => paymentLine.method === method)
          .reduce(
            (paymentSum, paymentLine) =>
              paymentSum + Number(paymentLine.amountApplied || 0),
            0,
          );

        return transactionSum + transactionTenderTotal;
      }, 0),
    );

  const cashSales = getTenderAppliedTotal("Cash");

  const positiveCashRounding = roundMoney(
    transactions.reduce(
      (sum, transaction) =>
        sum + Math.max(0, Number(transaction.cashRounding || 0)),
      0,
    ),
  );

  const negativeCashRounding = roundMoney(
    transactions.reduce(
      (sum, transaction) =>
        sum + Math.min(0, Number(transaction.cashRounding || 0)),
      0,
    ),
  );

  const netCashRounding = roundMoney(
    positiveCashRounding + negativeCashRounding,
  );

  const debitSales = getTenderAppliedTotal("Debit");

  const giftCardSales = getTenderAppliedTotal("Gift Card");

  const creditAppliedSales = getTenderAppliedTotal("Credit");

  const totalCreditSurcharges = roundMoney(
    transactions.reduce((transactionSum, transaction) => {
      const transactionPaymentLines = getTransactionPaymentLines(transaction);

      const transactionSurchargeTotal = transactionPaymentLines
        .filter((paymentLine) => paymentLine.method === "Credit")
        .reduce(
          (paymentSum, paymentLine) =>
            paymentSum + Number(paymentLine.surchargeAmount || 0),
          0,
        );

      return transactionSum + transactionSurchargeTotal;
    }, 0),
  );

  /*
  Credit terminal total includes the amount applied to the sale
  plus the credit-card surcharge.
*/
  const creditSales = roundMoney(creditAppliedSales + totalCreditSurcharges);

  const mixedTenderTransactionCount = transactions.filter((transaction) => {
    const paymentMethods = [
      ...new Set(
        getTransactionPaymentLines(transaction)
          .map((paymentLine) => paymentLine.method)
          .filter(Boolean),
      ),
    ];

    return paymentMethods.length > 1;
  }).length;

  const lottoSales = transactions.reduce(
    (sum, transaction) =>
      sum +
      transaction.items
        .filter((item) => item.type === "lotto")
        .reduce((itemSum, item) => itemSum + item.price * item.qty, 0),
    0,
  );

  const lottoPayouts = transactions.reduce(
    (sum, transaction) =>
      sum +
      transaction.items
        .filter((item) => item.type === "lotto-pay")
        .reduce((itemSum, item) => itemSum + item.price * item.qty, 0),
    0,
  );

  const scratchSales = transactions.reduce(
    (sum, transaction) =>
      sum +
      transaction.items
        .filter((item) => item.type === "scratch")
        .reduce((itemSum, item) => itemSum + item.price * item.qty, 0),
    0,
  );

  const scratchPayouts = transactions.reduce(
    (sum, transaction) =>
      sum +
      transaction.items
        .filter((item) => item.type === "scratch-pay")
        .reduce((itemSum, item) => itemSum + item.price * item.qty, 0),
    0,
  );

  const expectedCash = roundMoney(
    Number(openingAmount || 0) +
      cashSales +
      netCashRounding +
      lottoPayouts +
      scratchPayouts,
  );

  // X Report tender totals from deduplicated transactions.
  // Existing Z Report calculations remain unchanged.
  const getXReportTenderTotal = (method) =>
    roundMoney(
      xReportTransactions.reduce((sum, transaction) => {
        const payments = getTransactionPaymentLines(transaction);

        const methodTotal = payments
          .filter((payment) => payment.method === method)
          .reduce(
            (paymentSum, payment) =>
              paymentSum + Number(payment.amountApplied || 0),
            0,
          );

        return sum + methodTotal;
      }, 0),
    );

  const xReportCashSales = getXReportTenderTotal("Cash");
  const xReportDebitSales = getXReportTenderTotal("Debit");
  const xReportGiftCardSales = getXReportTenderTotal("Gift Card");
  const xReportCreditAppliedSales = getXReportTenderTotal("Credit");

  const xReportCreditSurcharges = roundMoney(
    xReportTransactions.reduce((sum, transaction) => {
      const payments = getTransactionPaymentLines(transaction);

      return (
        sum +
        payments
          .filter((payment) => payment.method === "Credit")
          .reduce(
            (paymentSum, payment) =>
              paymentSum + Number(payment.surchargeAmount || 0),
            0,
          )
      );
    }, 0),
  );

  const xReportCreditSales = roundMoney(
    xReportCreditAppliedSales + xReportCreditSurcharges,
  );

  const xReportMixedTenderCount = xReportTransactions.filter((transaction) => {
    const methods = [
      ...new Set(
        getTransactionPaymentLines(transaction)
          .map((payment) => payment.method)
          .filter(Boolean),
      ),
    ];

    return methods.length > 1;
  }).length;

  const xReportCashRounding = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) => sum + Number(transaction.cashRounding || 0),
      0,
    ),
  );

  const xReportPositiveCashRounding = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) =>
        sum + Math.max(0, Number(transaction.cashRounding || 0)),
      0,
    ),
  );

  const xReportNegativeCashRounding = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) =>
        sum + Math.min(0, Number(transaction.cashRounding || 0)),
      0,
    ),
  );

  // X Report lottery sales from deduplicated transactions.
  const xReportLottoSales = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) =>
        sum +
        (transaction.items || [])
          .filter((item) => item.type === "lotto")
          .reduce(
            (itemSum, item) =>
              itemSum + Number(item.price || 0) * Number(item.qty || 0),
            0,
          ),
      0,
    ),
  );

  // X Report scratch sales from deduplicated transactions.
  const xReportScratchSales = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) =>
        sum +
        (transaction.items || [])
          .filter((item) => item.type === "scratch")
          .reduce(
            (itemSum, item) =>
              itemSum + Number(item.price || 0) * Number(item.qty || 0),
            0,
          ),
      0,
    ),
  );

  // Calculate lottery and scratch payouts for the X Report.
  const xReportLottoPayouts = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) =>
        sum +
        (transaction.items || [])
          .filter((item) => item.type === "lotto-pay")
          .reduce(
            (itemSum, item) =>
              itemSum + Number(item.price || 0) * Number(item.qty || 0),
            0,
          ),
      0,
    ),
  );

  const xReportScratchPayouts = roundMoney(
    xReportTransactions.reduce(
      (sum, transaction) =>
        sum +
        (transaction.items || [])
          .filter((item) => item.type === "scratch-pay")
          .reduce(
            (itemSum, item) =>
              itemSum + Number(item.price || 0) * Number(item.qty || 0),
            0,
          ),
      0,
    ),
  );

  // Expected cash in the active register.
  const xReportExpectedCash = roundMoney(
    Number(openingAmount || 0) +
      xReportCashSales +
      xReportCashRounding +
      xReportLottoPayouts +
      xReportScratchPayouts,
  );

  const saveTransaction = async (finalPaymentLines) => {
    if (checkoutInProgress.current || paymentComplete) {
      return;
    }

    setCheckoutError("");
    if (productsLoading || productsError || unavailableCartItems.length > 0) {
      return;
    }
    if (productsLoading || productsError) {
      return;
    }

    if (cart.length === 0) return;

    if (!Array.isArray(finalPaymentLines) || finalPaymentLines.length === 0) {
      return;
    }

    const finalAmountApplied = roundMoney(
      finalPaymentLines.reduce(
        (sum, paymentLine) => sum + Number(paymentLine.amountApplied || 0),
        0,
      ),
    );

    /*
    Do not save an incomplete sale.
  */
    const roundedSaleTotal = roundMoney(total);

    if (finalAmountApplied < roundedSaleTotal) {
      return;
    }

    // An unfinished checkout must use the dedicated recovery workflow.
    // Never reuse its sale ID through normal payment handlers.
    if (
      pendingSaleId.current ||
      pendingCheckout.current ||
      localStorage.getItem("nexapos-pending-sale-id") ||
      localStorage.getItem("nexapos-pending-checkout")
    ) {
      setCheckoutError(
        "An unfinished checkout already exists. " +
          "Use Check Sale Status to review it before continuing. " +
          "Do not process another payment.",
      );

      return;
    }

    // Process inventory before finalizing the local transaction.
    if (!pendingSaleId.current) {
      pendingSaleId.current = `SALE-${crypto.randomUUID()}`;

      localStorage.setItem("nexapos-pending-sale-id", pendingSaleId.current);
    }

    const saleId = pendingSaleId.current;

    // Never process a new checkout using an unrelated pending sale ID.
    if (pendingCheckout.current && pendingCheckout.current.saleId !== saleId) {
      setCheckoutError(
        "The pending checkout reference does not match the current sale. " +
          "Recovery is required before continuing.",
      );
      return;
    }

    console.log("DATABASE SALES MODE", {
      devMode: import.meta.env.DEV,
      productionMode: import.meta.env.PROD,
      cartEligible: cart.every(
        (item) =>
          !item.special &&
          typeof item.databaseId === "string" &&
          item.databaseId.trim() !== "",
      ),
    });

    // PostgreSQL financial persistence is currently sandbox-only.
    // Special-item transactions are not supported by the Sales API yet.
    const useDatabaseSales =
      import.meta.env.DEV &&
      cart.every(
        (item) =>
          !item.special &&
          typeof item.databaseId === "string" &&
          item.databaseId.trim() !== "",
      );

    // Never silently skip PostgreSQL financial persistence
    // for an ordinary catalog sale.
    const isCatalogSale =
      cart.length > 0 && cart.every((item) => !item.special);

    if (isCatalogSale && !useDatabaseSales) {
      setCheckoutError(
        "PostgreSQL financial persistence is unavailable for this sale. " +
          "Checkout has been stopped before inventory processing.",
      );

      return;
    }

    const inventoryItems = cart
      .filter((item) => !item.special)
      .map((item) => ({
        id: String(item.databaseId || item.id),
        qty: Number(item.qty),
      }));

    if (!pendingCheckout.current) {
      pendingCheckout.current = {
        version: 1,
        saleId,
        cashier: "Alex",
        storeId: activeStore.id,
        store: activeStore.name,
        registerId: activeRegister.id,
        register: activeRegister.name,
        items: inventoryItems.map((item) => ({ ...item })),
        cart: cart.map((item) => ({ ...item })),
        payments: finalPaymentLines.map((line) => ({ ...line })),
        subtotal: roundMoney(subtotal),
        tax: roundMoney(tax),
        deposits: roundMoney(deposits),
        total: roundMoney(total),
        paymentApplied: roundMoney(finalAmountApplied),
        paymentMethod:
          [...new Set(finalPaymentLines.map((line) => line.method))].length ===
          1
            ? finalPaymentLines[0].method
            : "Mixed Tender",
        createdAt: new Date().toISOString(),
      };

      localStorage.setItem(
        "nexapos-pending-checkout",
        JSON.stringify(pendingCheckout.current),
      );
    }

    checkoutInProgress.current = true;
    setCheckoutSaving(true);
    setCheckoutError("");

    try {
      // Special-only transactions have no database inventory items.
      if (pendingCheckout.current.items.length > 0) {
        const response = await fetch(
          "http://localhost:3001/api/inventory/complete-sale",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              saleId: pendingCheckout.current.saleId,
              items: pendingCheckout.current.items,
              storeId: pendingCheckout.current.storeId,
              registerId: pendingCheckout.current.registerId,
            }),
          },
        );

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));

          throw new Error(data.message || "Unable to process sale inventory.");
        }
      }

      // Inventory processing succeeded.
      // The existing transaction-saving logic continues below.
    } catch (error) {
      console.error("Sale inventory processing failed:", error);

      setCheckoutError(error.message || "Unable to complete the sale.");

      checkoutInProgress.current = false;
      setCheckoutSaving(false);

      return;
    }

    // Save the financial sale to PostgreSQL after inventory succeeds.
    // Use the original checkout snapshot and sale ID.
    let databaseSale = null;

    if (useDatabaseSales) {
      try {
        const snapshot = pendingCheckout.current;

        if (!snapshot || snapshot.saleId !== saleId) {
          throw new Error("Checkout snapshot does not match the sale.");
        }

        const salePayload = buildSalePayload(snapshot);

        const result = await createSale(salePayload);

        if (
          !result.success ||
          result.sale?.id !== saleId ||
          result.sale?.status !== "COMPLETED"
        ) {
          throw new Error("PostgreSQL did not confirm the financial sale.");
        }

        databaseSale = result.sale;
      } catch (error) {
        console.error("Financial sale persistence failed:", error);

        setCheckoutError(
          "Inventory may already be processed, but the financial sale " +
            "was not confirmed. " +
            (error.message || "Database verification is required.") +
            " Do not retry payment or start another sale.",
        );

        // Preserve the original sale ID and checkout snapshot.
        // Recovery must verify both database records before proceeding.
        checkoutInProgress.current = false;
        setCheckoutSaving(false);

        return;
      }
    }

    const paymentMethods = [
      ...new Set(finalPaymentLines.map((paymentLine) => paymentLine.method)),
    ];

    const paymentMethod =
      paymentMethods.length === 1 ? paymentMethods[0] : "Mixed Tender";

    const transactionCreditSurcharge = roundMoney(
      finalPaymentLines.reduce(
        (sum, paymentLine) => sum + Number(paymentLine.surchargeAmount || 0),
        0,
      ),
    );

    const transactionAmountTendered = roundMoney(
      finalPaymentLines.reduce(
        (sum, paymentLine) => sum + Number(paymentLine.amountTendered || 0),
        0,
      ),
    );

    const transactionChangeGiven = roundMoney(
      finalPaymentLines.reduce(
        (sum, paymentLine) => sum + Number(paymentLine.changeGiven || 0),
        0,
      ),
    );

    const transactionCashReceived = roundMoney(
      finalPaymentLines
        .filter((paymentLine) => paymentLine.method === "Cash")
        .reduce(
          (sum, paymentLine) => sum + Number(paymentLine.amountTendered || 0),
          0,
        ),
    );

    const transaction = {
      id: saleId,
      receiptNumber: databaseSale?.receiptNumber ?? transactions.length + 1,
      date: new Date().toISOString(),

      cashier: "Alex",

      registerId: activeRegister.id,
      register: activeRegister.name,

      storeId: activeStore.id,
      store: activeStore.name,

      paymentMethod,
      paymentMethods,
      payments: finalPaymentLines.map((paymentLine) => ({
        ...paymentLine,
      })),

      items: cart.map((item) => ({
        ...item,
      })),

      subtotal,
      tax,
      deposits,

      /*
      Sale total before payment-specific fees.
    */
      baseTotal: total,
      saleTotal: total,

      /*
      The transaction total includes any credit surcharge.
    */
      creditSurcharge: transactionCreditSurcharge,

      total: roundMoney(
        total +
          transactionCreditSurcharge +
          finalPaymentLines.reduce(
            (sum, line) => sum + Number(line.cashRounding || 0),
            0,
          ),
      ),

      totalAmountApplied: finalAmountApplied,
      totalAmountTendered: transactionAmountTendered,

      cashReceived:
        transactionCashReceived > 0 ? transactionCashReceived : null,

      changeGiven: transactionChangeGiven,

      cashRounding: roundMoney(
        finalPaymentLines.reduce(
          (sum, paymentLine) => sum + Number(paymentLine.cashRounding || 0),
          0,
        ),
      ),
    };

    const updatedTransactions = [...transactions, transaction];

    setTransactions(updatedTransactions);

    localStorage.setItem(
      "nexapos-transactions",
      JSON.stringify(updatedTransactions),
    );
    pendingSaleId.current = null;
    pendingCheckout.current = null;

    localStorage.removeItem("nexapos-pending-sale-id");
    localStorage.removeItem("nexapos-pending-checkout");

    setPaymentLines(finalPaymentLines);
    setSelectedPaymentMethod(paymentMethod);
    setPaymentComplete(true);

    setPaymentOpen(false);
    setCashOpen(false);
    setCreditOpen(false);
    checkoutInProgress.current = false;
    setCheckoutSaving(false);
  };

  const visibleProducts = products.filter(
    (p) =>
      (category === "Popular" || p.category === category) &&
      p.name.toLowerCase().includes(search.toLowerCase()),
  );
  const addProduct = (product) => {
    if (
      checkoutInProgress.current ||
      pendingSaleId.current ||
      paymentComplete ||
      productsLoading ||
      productsError
    ) {
      return;
    }

    if (product.restricted) {
      return setAgeProduct(product);
    }

    setCart((current) => {
      const existing = current.find((item) => item.id === product.id);
      return existing
        ? current.map((item) =>
            item.id === product.id ? { ...item, qty: item.qty + 1 } : item,
          )
        : [...current, { ...product, qty: 1 }];
    });
  };
  const changeQty = (id, delta) => {
    if (
      checkoutInProgress.current ||
      pendingSaleId.current ||
      paymentComplete
    ) {
      return;
    }

    setCart((current) =>
      current
        .map((item) =>
          item.id === id ? { ...item, qty: item.qty + delta } : item,
        )
        .filter((item) => item.qty > 0),
    );
  };

  const addLottery = () => {
    if (
      checkoutInProgress.current ||
      pendingSaleId.current ||
      paymentComplete
    ) {
      return;
    }
    const value = Number(customAmount);
    if (!lotteryAction || !value || value <= 0) return;
    const price = value * lotteryAction.sign;
    setCart((current) => {
      const existing = current.find(
        (item) => item.type === lotteryAction.type && item.price === price,
      );
      return existing
        ? current.map((item) =>
            item.id === existing.id ? { ...item, qty: item.qty + 1 } : item,
          )
        : [
            ...current,
            {
              id: `${lotteryAction.type}-${Date.now()}`,
              type: lotteryAction.type,
              name: lotteryAction.name,
              icon: lotteryAction.icon,
              price,
              qty: 1,
              zeroRated: true,
              special: true,
            },
          ];
    });
    setLotteryAction(null);
    setCustomAmount("");
    setCategory("Popular");
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart],
  );
  const deposits = useMemo(
    () => cart.reduce((sum, item) => sum + (item.deposit || 0) * item.qty, 0),
    [cart],
  );
  const taxable = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum + (item.zeroRated ? 0 : Math.max(0, item.price * item.qty)),
        0,
      ),
    [cart],
  );
  const tax = taxable * 0.13;
  const total = subtotal + deposits + tax;

  /*
  Split-tender payment calculations.

  amountApplied reduces the unpaid sale balance.
  Surcharges do not reduce the sale balance because they are
  additional payment-specific charges.
*/
  const totalAmountApplied = paymentLines.reduce(
    (sum, paymentLine) => sum + Number(paymentLine.amountApplied || 0),
    0,
  );

  const remainingBalance = Math.max(
    0,
    Number((total - totalAmountApplied).toFixed(2)),
  );

  const totalPaymentSurcharges = paymentLines.reduce(
    (sum, paymentLine) => sum + Number(paymentLine.surchargeAmount || 0),
    0,
  );

  const totalAmountTendered = paymentLines.reduce(
    (sum, paymentLine) => sum + Number(paymentLine.amountTendered || 0),
    0,
  );

  const isSaleFullyPaid = cart.length > 0 && remainingBalance <= 0.001;

  const unavailableCartItems = cart.filter((cartItem) => {
    if (cartItem.special) return false;

    return !products.some(
      (product) => String(product.id) === String(cartItem.id),
    );
  });

  const creditSurchargeRate = posSettings.creditCardSurchargeEnabled
    ? posSettings.creditCardSurchargeRate
    : 0;

  const creditPaymentAmount = roundMoney(remainingBalance);

  const creditSurcharge = roundMoney(creditPaymentAmount * creditSurchargeRate);

  const creditTotal = roundMoney(creditPaymentAmount + creditSurcharge);

  /*
  Canadian cash payments are settled to the nearest $0.05.
  Electronic payments continue to use the exact total.
*/
  const cashTotal = roundMoney(roundCash(total));

  const cashRoundingAdjustment = roundMoney(cashTotal - roundMoney(total));

  const change = roundMoney(Math.max(0, cashReceived - cashTotal));

  const countedClosingCash = cashDenominations.reduce((sum, denomination) => {
    const quantity =
      Number(closingDraft.denominations?.[denomination.key]) || 0;

    return sum + quantity * denomination.value;
  }, 0);

  const closingVariance = countedClosingCash - expectedCash;

  const transactionsSinceCountStarted =
    closingDraft.status === "In Progress"
      ? transactionCount - Number(closingDraft.transactionCountAtStart || 0)
      : 0;

  const persistClosingDraft = (draft) => {
    setClosingDraft(draft);

    localStorage.setItem("nexapos-closing-draft", JSON.stringify(draft));
  };

  const startClosingCount = () => {
    if (closingDraft.status === "In Progress") {
      setScreen("close");
      return;
    }

    const newDraft = {
      ...emptyClosingDraft,
      status: "In Progress",
      startedAt: new Date().toISOString(),
      transactionCountAtStart: transactionCount,
      expectedCashAtStart: expectedCash,
    };

    persistClosingDraft(newDraft);
    setScreen("close");
  };

  const updateDenomination = (key, value) => {
    const safeValue = Math.max(0, Number.parseInt(value || "0", 10) || 0);

    const updatedDraft = {
      ...closingDraft,
      status: "In Progress",
      denominations: {
        ...closingDraft.denominations,
        [key]: safeValue,
      },
    };

    persistClosingDraft(updatedDraft);
  };

  const saveClosingDraftAndReturnToPOS = () => {
    const updatedDraft = {
      ...closingDraft,
      status: "In Progress",
    };

    persistClosingDraft(updatedDraft);
    setScreen("pos");
  };

  const saveClosingDraftAndReturnToControl = () => {
    const updatedDraft = {
      ...closingDraft,
      status: "In Progress",
    };

    persistClosingDraft(updatedDraft);
    setScreen("control");
  };

  // Retrieve a finalized Z Report from PostgreSQL.
  // Read-only: does not modify register or transaction records.
  const recoverFinalizedZReport = async (sessionId) => {
    const session = await getRegisterSession(sessionId);

    if (!session) {
      throw new Error("Register session could not be retrieved.");
    }

    if (session.status === "OPEN" && !session.zReport) {
      return null;
    }

    if (session.status !== "CLOSED" || !session.zReport) {
      throw new Error("Register session and Z Report status are inconsistent.");
    }

    const report = session.zReport;

    if (
      report.sessionId !== session.id ||
      !report.snapshot ||
      !Array.isArray(report.snapshot.transactions)
    ) {
      throw new Error("Invalid finalized Z Report response.");
    }

    return {
      ...report.snapshot,
      id: report.id,
      sessionId: report.sessionId,
      databaseBacked: true,
    };
  };

  // Recover a PostgreSQL-confirmed Z Report after interrupted local sync.
  const recoverPendingZReport = async () => {
    const recoveryKeys = Object.keys(localStorage).filter((key) =>
      key.startsWith("nexapos-zreport-recovery-"),
    );

    for (const recoveryKey of recoveryKeys) {
      const recoveryData = JSON.parse(
        localStorage.getItem(recoveryKey) || "{}",
      );

      if (!recoveryData.sessionId) {
        continue;
      }

      const confirmedReport = await recoverFinalizedZReport(
        recoveryData.sessionId,
      );

      if (!confirmedReport) {
        continue;
      }

      synchronizeFinalizedZReport(confirmedReport);
    }
  };

  // Recover interrupted PostgreSQL Z Report finalization on startup.
  useEffect(() => {
    let cancelled = false;

    const recoverZReportOnStartup = async () => {
      try {
        // First recover any existing local synchronization markers.
        await recoverPendingZReport();

        if (cancelled) return;

        // Check the PostgreSQL session linked to this browser.
        const sessionId = localStorage.getItem("nexapos-register-session-id");

        if (!sessionId) {
          return;
        }

        const session = await getRegisterSession(sessionId);

        if (cancelled) return;

        // The register is still open. Nothing needs recovering.
        if (session.status === "OPEN" && !session.zReport) {
          console.log("Z REPORT STARTUP CHECK", {
            sessionId,
            status: "OPEN",
            recoveryNeeded: false,
          });

          return;
        }

        // PostgreSQL finalized the session but local synchronization
        // may have been interrupted.
        if (session.status === "CLOSED" && session.zReport) {
          const confirmedReport = await recoverFinalizedZReport(sessionId);

          if (cancelled) return;

          if (!confirmedReport) {
            throw new Error("Finalized Z Report could not be recovered.");
          }

          synchronizeFinalizedZReport(confirmedReport);

          console.log("Z REPORT STARTUP RECOVERY", {
            sessionId,
            reportId: confirmedReport.id,
            recovered: true,
          });

          return;
        }

        // Do not silently modify inconsistent register state.
        throw new Error(
          "PostgreSQL register session is in an inconsistent state.",
        );
      } catch (error) {
        console.error("Z Report startup recovery failed:", error);
      }
    };

    recoverZReportOnStartup();

    return () => {
      cancelled = true;
    };
  }, []);

  // Synchronize a PostgreSQL-confirmed Z Report with local POS state.
  // Call only after the backend confirms the register session is CLOSED.
  const synchronizeFinalizedZReport = (confirmedReport) => {
    if (
      !confirmedReport?.sessionId ||
      !Array.isArray(confirmedReport.transactions)
    ) {
      throw new Error("Invalid confirmed Z Report.");
    }

    // Validate the transaction count against the confirmed report.
    const confirmedTransactionCount = Number(confirmedReport.transactionCount);

    if (
      !Number.isSafeInteger(confirmedTransactionCount) ||
      confirmedTransactionCount < 0 ||
      confirmedReport.transactions.length !== confirmedTransactionCount
    ) {
      throw new Error(
        "Confirmed Z Report transaction count does not match its transaction snapshot. Local synchronization stopped.",
      );
    }

    const confirmedTransactionIds = confirmedReport.transactions.map(
      (transaction) => transaction.id,
    );

    if (
      confirmedTransactionIds.some((id) => id == null) ||
      new Set(confirmedTransactionIds).size !== confirmedTransactionIds.length
    ) {
      throw new Error(
        "Z Report contains missing or duplicate transaction IDs. Local synchronization stopped.",
      );
    }

    const finalizedIds = new Set(
      confirmedReport.transactions.map((transaction) => transaction.id),
    );

    // Read the latest persisted transactions instead of stale React state.
    const storedTransactions = JSON.parse(
      localStorage.getItem("nexapos-transactions") || "[]",
    );

    if (!Array.isArray(storedTransactions)) {
      throw new Error("Invalid stored transaction history.");
    }

    const remainingTransactions = storedTransactions.filter(
      (transaction) => !finalizedIds.has(transaction.id),
    );

    // Read the latest archived reports from localStorage.
    const storedZReports = JSON.parse(
      localStorage.getItem("nexapos-z-reports") || "[]",
    );

    if (!Array.isArray(storedZReports)) {
      throw new Error("Invalid stored Z Report history.");
    }

    // Replace an existing report for this session instead of duplicating it.
    const updatedReports = [
      ...storedZReports.filter(
        (report) => report.sessionId !== confirmedReport.sessionId,
      ),
      confirmedReport,
    ];

    // Preserve a recovery marker until local synchronization finishes.
    const recoveryKey = `nexapos-zreport-recovery-${confirmedReport.sessionId}`;

    localStorage.setItem(
      recoveryKey,
      JSON.stringify({
        sessionId: confirmedReport.sessionId,
        reportId: confirmedReport.id,
        status: "SYNC_PENDING",
        createdAt: new Date().toISOString(),
      }),
    );

    // Persist local recovery data before clearing active register state.
    localStorage.setItem("nexapos-z-reports", JSON.stringify(updatedReports));

    localStorage.setItem(
      "nexapos-transactions",
      JSON.stringify(remainingTransactions),
    );

    setZReports(updatedReports);
    setCurrentZReport(confirmedReport);
    setTransactions(remainingTransactions);

    // Close the local register only after PostgreSQL confirmation.
    localStorage.setItem("nexapos-register-open", "false");
    localStorage.removeItem("nexapos-register-opened-at");
    localStorage.removeItem("nexapos-register-session-id");
    localStorage.removeItem("nexapos-opening-amount");
    localStorage.removeItem("nexapos-closing-draft");

    setRegisterOpen(false);
    setDayClosed(true);
    setRegisterOpenedAt(null);
    setClosingDraft(emptyClosingDraft);

    setCart([]);
    resetPaymentFlow();

    setClosingAmount("");
    setOpeningAmount("200.00");

    setScreen("zcomplete");
    // Local synchronization completed successfully.
    localStorage.removeItem(recoveryKey);
  };

  const finalizeClosingDay = async () => {
    if (zFinalizingRef.current || zFinalizing) {
      return;
    }

    if (databaseSalesLoading) {
      alert("PostgreSQL sales are still loading. Please try again.");
      return;
    }

    zFinalizingRef.current = true;
    setZFinalizing(true);

    // Existing read-only preflight try/catch continues below.

    // TEMPORARY: Read-only PostgreSQL preflight.
    try {
      const freshSales = await refreshDatabaseSales();

      // Build the Z Report transaction snapshot from freshly retrieved sales.
      const zReportTransactions = buildReportTransactions(freshSales);

      // Read-only financial snapshot from freshly retrieved transactions.
      const zGrossSales = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) => sum + Number(transaction.subtotal || 0),
          0,
        ),
      );

      const zTax = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) => sum + Number(transaction.tax || 0),
          0,
        ),
      );

      const zDeposits = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) => sum + Number(transaction.deposits || 0),
          0,
        ),
      );

      const zTransactionCount = zReportTransactions.length;

      const zTotalCollected = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) => sum + Number(transaction.total || 0),
          0,
        ),
      );

      console.log("Z REPORT FINANCIAL SNAPSHOT", {
        grossSales: zGrossSales,
        hstCollected: zTax,
        bottleDeposits: zDeposits,
        transactionCount: zTransactionCount,
        totalCollected: zTotalCollected,
      });

      // Read-only tender reconciliation from the fresh Z Report snapshot.
      const getZReportTenderTotal = (method) =>
        roundMoney(
          zReportTransactions.reduce((sum, transaction) => {
            const payments = getTransactionPaymentLines(transaction);

            return (
              sum +
              payments
                .filter((payment) => payment.method === method)
                .reduce(
                  (paymentSum, payment) =>
                    paymentSum + Number(payment.amountApplied || 0),
                  0,
                )
            );
          }, 0),
        );

      const zCashSales = getZReportTenderTotal("Cash");
      const zDebitSales = getZReportTenderTotal("Debit");
      const zGiftCardSales = getZReportTenderTotal("Gift Card");
      const zCreditAppliedSales = getZReportTenderTotal("Credit");

      const zCreditSurcharges = roundMoney(
        zReportTransactions.reduce((sum, transaction) => {
          const payments = getTransactionPaymentLines(transaction);

          return (
            sum +
            payments
              .filter((payment) => payment.method === "Credit")
              .reduce(
                (paymentSum, payment) =>
                  paymentSum + Number(payment.surchargeAmount || 0),
                0,
              )
          );
        }, 0),
      );

      const zCreditSales = roundMoney(zCreditAppliedSales + zCreditSurcharges);

      const zMixedTenderCount = zReportTransactions.filter((transaction) => {
        const methods = [
          ...new Set(
            getTransactionPaymentLines(transaction)
              .map((payment) => payment.method)
              .filter(Boolean),
          ),
        ];

        return methods.length > 1;
      }).length;

      const zCashRounding = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) => sum + Number(transaction.cashRounding || 0),
          0,
        ),
      );

      console.log("Z REPORT TENDER SNAPSHOT", {
        cashSales: zCashSales,
        debitSales: zDebitSales,
        giftCardSales: zGiftCardSales,
        creditAppliedSales: zCreditAppliedSales,
        creditSurcharges: zCreditSurcharges,
        creditSales: zCreditSales,
        mixedTenderTransactions: zMixedTenderCount,
        cashRounding: zCashRounding,
      });

      // Read-only Z Report cash reconciliation.
      const zLottoPayouts = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) =>
            sum +
            (transaction.items || [])
              .filter((item) => item.type === "lotto-pay")
              .reduce(
                (itemSum, item) =>
                  itemSum + Number(item.price || 0) * Number(item.qty || 0),
                0,
              ),
          0,
        ),
      );

      const zScratchPayouts = roundMoney(
        zReportTransactions.reduce(
          (sum, transaction) =>
            sum +
            (transaction.items || [])
              .filter((item) => item.type === "scratch-pay")
              .reduce(
                (itemSum, item) =>
                  itemSum + Number(item.price || 0) * Number(item.qty || 0),
                0,
              ),
          0,
        ),
      );

      const zExpectedCash = roundMoney(
        Number(openingAmount || 0) +
          zCashSales +
          zCashRounding +
          zLottoPayouts +
          zScratchPayouts,
      );

      const zCashVariance = roundMoney(countedClosingCash - zExpectedCash);

      console.log("Z REPORT CASH RECONCILIATION", {
        openingFloat: Number(openingAmount || 0),
        cashSales: zCashSales,
        cashRounding: zCashRounding,
        lottoPayouts: zLottoPayouts,
        scratchPayouts: zScratchPayouts,
        expectedDrawerCash: zExpectedCash,
        countedDrawerCash: countedClosingCash,
        variance: zCashVariance,
      });

      // TEMPORARY: Build a read-only Z Report preview.
      // No report is saved and no transactions are cleared.
      let zReportPreview = {
        id: `Z-PREVIEW-${Date.now()}`,
        generatedAt: new Date().toISOString(),

        businessDate: new Date().toLocaleDateString("en-CA"),
        closedAt: new Date().toISOString(),
        cashier: "Alex",

        openedAt: registerOpenedAt,
        storeId: activeStore.id,
        store: activeStore.name,
        registerId: activeRegister.id,
        register: activeRegister.name,

        openingFloat: Number(openingAmount || 0),

        grossSales: zGrossSales,
        hstCollected: zTax,
        bottleDeposits: zDeposits,

        transactionCount: zTransactionCount,

        cashSales: zCashSales,
        debitSales: zDebitSales,

        creditAppliedSales: zCreditAppliedSales,
        creditSales: zCreditSales,
        creditSurcharges: zCreditSurcharges,

        giftCardSales: zGiftCardSales,
        mixedTenderTransactionCount: zMixedTenderCount,

        netCashRounding: zCashRounding,

        positiveCashRounding: roundMoney(
          zReportTransactions.reduce(
            (sum, transaction) =>
              sum + Math.max(0, Number(transaction.cashRounding || 0)),
            0,
          ),
        ),

        negativeCashRounding: roundMoney(
          zReportTransactions.reduce(
            (sum, transaction) =>
              sum + Math.min(0, Number(transaction.cashRounding || 0)),
            0,
          ),
        ),

        lottoSales: roundMoney(
          zReportTransactions.reduce(
            (sum, transaction) =>
              sum +
              (transaction.items || [])
                .filter((item) => item.type === "lotto")
                .reduce(
                  (itemSum, item) =>
                    itemSum + Number(item.price || 0) * Number(item.qty || 0),
                  0,
                ),
            0,
          ),
        ),

        scratchSales: roundMoney(
          zReportTransactions.reduce(
            (sum, transaction) =>
              sum +
              (transaction.items || [])
                .filter((item) => item.type === "scratch")
                .reduce(
                  (itemSum, item) =>
                    itemSum + Number(item.price || 0) * Number(item.qty || 0),
                  0,
                ),
            0,
          ),
        ),

        lottoPayouts: zLottoPayouts,
        scratchPayouts: zScratchPayouts,

        expectedDrawerCash: zExpectedCash,
        countedDrawerCash: countedClosingCash,
        variance: zCashVariance,

        denominations: {
          ...closingDraft.denominations,
        },

        closingNotes: closingDraft.notes || "",

        transactions: zReportTransactions.map((transaction) => ({
          ...transaction,
        })),
      };
      // Resolve the active PostgreSQL register session.
      const sessionId = localStorage.getItem("nexapos-register-session-id");

      if (!sessionId) {
        throw new Error("No PostgreSQL register session is linked.");
      }

      const session = await getRegisterSession(sessionId);

      if (
        session.status !== "OPEN" ||
        session.zReport !== null ||
        session.storeId !== activeStore.id ||
        session.registerId !== activeRegister.id ||
        session.openedAt !== registerOpenedAt ||
        Number(session.openingFloat) !== Number(openingAmount)
      ) {
        throw new Error(
          "PostgreSQL register session does not match the active register.",
        );
      }

      // Validate the Z Report preview against PostgreSQL.
      const zValidationResponse = await fetch(
        `http://localhost:3001/api/register-sessions/${encodeURIComponent(sessionId)}/validate-zreport`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            snapshot: zReportPreview,
          }),
        },
      );

      const zValidationResult = await zValidationResponse
        .json()
        .catch(() => ({}));

      console.log("Z REPORT BACKEND VALIDATION", {
        httpStatus: zValidationResponse.status,
        ...zValidationResult,
      });

      if (!zValidationResponse.ok || !zValidationResult.valid) {
        throw new Error(
          zValidationResult.message || "Z Report backend validation failed.",
        );
      }

      // TEMPORARY: Preserve a validated Z Report snapshot for recovery.
      // This does not finalize the register or create a database Z Report.
      const pendingZReportKey = `nexapos-pending-zreport-${sessionId}`;

      const existingPendingSnapshot = localStorage.getItem(pendingZReportKey);

      if (existingPendingSnapshot) {
        const savedSnapshot = JSON.parse(existingPendingSnapshot);

        const savedIds = savedSnapshot.transactions
          .map((transaction) => transaction.id)
          .sort();

        const currentIds = zReportPreview.transactions
          .map((transaction) => transaction.id)
          .sort();

        if (
          savedSnapshot.storeId !== zReportPreview.storeId ||
          savedSnapshot.registerId !== zReportPreview.registerId ||
          savedSnapshot.openedAt !== zReportPreview.openedAt ||
          JSON.stringify(savedIds) !== JSON.stringify(currentIds)
        ) {
          throw new Error(
            "Pending Z Report differs from the current session. Finalization is blocked.",
          );
        }

        // Keep the original timestamp and report identity.
        zReportPreview = savedSnapshot;
      } else {
        localStorage.setItem(pendingZReportKey, JSON.stringify(zReportPreview));
      }

      console.log("Z REPORT RECOVERY SNAPSHOT", {
        sessionId,
        reportId: zReportPreview.id,
        closedAt: zReportPreview.closedAt,
        transactionCount: zReportPreview.transactions.length,
        reusedExistingSnapshot: Boolean(existingPendingSnapshot),
      });

      // Prevent finalization if current-session transactions changed
      // after the saved Z Report snapshot was created.
      const savedSnapshotIds = new Set(
        zReportPreview.transactions.map((transaction) => transaction.id),
      );

      // Compare saved and current transaction financial details.
      const getTransactionFingerprint = (transaction) =>
        JSON.stringify({
          id: transaction.id,
          date: transaction.date,
          storeId: transaction.storeId,
          registerId: transaction.registerId,

          subtotal: Number(transaction.subtotal),
          tax: Number(transaction.tax),
          deposits: Number(transaction.deposits),
          total: Number(transaction.total),
          cashRounding: Number(transaction.cashRounding || 0),

          items: (transaction.items || [])
            .map((item) => ({
              id: item.id,
              databaseId: item.databaseId,
              qty: Number(item.qty),
              price: Number(item.price),
              type: item.type,
            }))
            .sort((a, b) => String(a.id).localeCompare(String(b.id))),

          payments: (transaction.payments || [])
            .map((payment) => ({
              id: payment.id,
              method: payment.method,
              amountApplied: Number(payment.amountApplied),
              amountTendered: Number(payment.amountTendered),
              changeGiven: Number(payment.changeGiven || 0),
              surchargeAmount: Number(payment.surchargeAmount || 0),
              cashRounding: Number(payment.cashRounding || 0),
            }))
            .sort((a, b) => String(a.id).localeCompare(String(b.id))),
        });

      const savedFingerprints = zReportPreview.transactions
        .map(getTransactionFingerprint)
        .sort();

      const currentFingerprints = zReportTransactions
        .map(getTransactionFingerprint)
        .sort();

      if (
        JSON.stringify(savedFingerprints) !==
        JSON.stringify(currentFingerprints)
      ) {
        throw new Error(
          "Transaction details changed after the Z Report snapshot was saved. Finalization is blocked.",
        );
      }

      // Prevent submitting a saved Z Report if closing details changed.
      const closingDetailsChanged =
        Math.round(Number(zReportPreview.countedDrawerCash) * 100) !==
          Math.round(Number(countedClosingCash) * 100) ||
        JSON.stringify(zReportPreview.denominations) !==
          JSON.stringify(closingDraft.denominations) ||
        zReportPreview.closingNotes !== (closingDraft.notes || "");

      if (closingDetailsChanged) {
        throw new Error(
          "Closing cash details changed after the Z Report snapshot was saved. Review the pending snapshot before finalization.",
        );
      }

      // Revalidate the exact snapshot that would be submitted.
      const savedValidationResponse = await fetch(
        `http://localhost:3001/api/register-sessions/${encodeURIComponent(sessionId)}/validate-zreport`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            snapshot: zReportPreview,
          }),
        },
      );

      const savedValidationResult = await savedValidationResponse
        .json()
        .catch(() => ({}));

      if (!savedValidationResponse.ok || !savedValidationResult.valid) {
        throw new Error(
          savedValidationResult.message ||
            "Saved Z Report snapshot failed validation.",
        );
      }

      console.log("Z REPORT SAVED SNAPSHOT VALIDATION", {
        httpStatus: savedValidationResponse.status,
        valid: savedValidationResult.valid,
        transactionCount: savedValidationResult.transactionCount,
        reusedSnapshot: Boolean(existingPendingSnapshot),
      });

      // PostgreSQL finalization is prepared but not enabled yet.
      // The snapshot has already passed backend validation.
      const submitValidatedZReport = async () => {
        // Save recovery information BEFORE requesting database finalization.
        const recoveryKey = `nexapos-zreport-recovery-${sessionId}`;

        localStorage.setItem(
          recoveryKey,
          JSON.stringify({
            sessionId,
            reportId: zReportPreview.id,
            status: "FINALIZATION_REQUESTED",
            createdAt: new Date().toISOString(),
          }),
        );

        // Submit the previously validated, stable snapshot.
        const result = await finalizeRegisterSession(sessionId, zReportPreview);

        const confirmedReport = {
          ...result.report.snapshot,
          id: result.report.id,
          sessionId: result.report.sessionId,
          databaseBacked: true,
        };

        if (
          !confirmedReport.sessionId ||
          !Array.isArray(confirmedReport.transactions)
        ) {
          throw new Error("Invalid PostgreSQL Z Report confirmation.");
        }

        synchronizeFinalizedZReport(confirmedReport);

        return confirmedReport;
      };

      console.log("Z REPORT PREVIEW", {
        reportId: zReportPreview.id,
        transactionCount: zReportPreview.transactionCount,
        grossSales: zReportPreview.grossSales,
        hstCollected: zReportPreview.hstCollected,
        bottleDeposits: zReportPreview.bottleDeposits,
        cashSales: zReportPreview.cashSales,
        expectedDrawerCash: zReportPreview.expectedDrawerCash,
        countedDrawerCash: zReportPreview.countedDrawerCash,
        variance: zReportPreview.variance,
        archivedSaleIds: zReportPreview.transactions.map(
          (transaction) => transaction.id,
        ),
      });

      // TEMPORARY: Validate the complete Z Report preview.
      const requiredZReportFields = [
        "id",
        "generatedAt",
        "businessDate",
        "openedAt",
        "closedAt",
        "storeId",
        "registerId",
        "cashier",
        "openingFloat",
        "grossSales",
        "hstCollected",
        "bottleDeposits",
        "transactionCount",
        "cashSales",
        "debitSales",
        "creditAppliedSales",
        "creditSales",
        "creditSurcharges",
        "giftCardSales",
        "mixedTenderTransactionCount",
        "positiveCashRounding",
        "negativeCashRounding",
        "netCashRounding",
        "lottoSales",
        "lottoPayouts",
        "scratchSales",
        "scratchPayouts",
        "expectedDrawerCash",
        "countedDrawerCash",
        "variance",
        "denominations",
        "closingNotes",
        "transactions",
      ];

      const missingZReportFields = requiredZReportFields.filter(
        (field) => !(field in zReportPreview),
      );

      const previewSaleIds = zReportPreview.transactions.map(
        (transaction) => transaction.id,
      );

      const hasDuplicateSales =
        new Set(previewSaleIds).size !== previewSaleIds.length;

      console.log("Z REPORT PREVIEW VALIDATION", {
        missingFields: missingZReportFields,
        duplicateSales: hasDuplicateSales,
        transactionCountMatches:
          zReportPreview.transactionCount ===
          zReportPreview.transactions.length,
        expectedDrawerMatches:
          Math.abs(zReportPreview.expectedDrawerCash - zExpectedCash) < 0.001,
        varianceMatches:
          Math.abs(
            zReportPreview.variance -
              (zReportPreview.countedDrawerCash -
                zReportPreview.expectedDrawerCash),
          ) < 0.001,
      });

      // TEMPORARY: Check whether preview sales already exist in archived Z Reports.
      const archivedZSaleIds = new Set(
        zReports.flatMap((report) =>
          (report.transactions || [])
            .map((transaction) => transaction.id)
            .filter(Boolean),
        ),
      );

      const alreadyArchivedSaleIds = zReportPreview.transactions
        .map((transaction) => transaction.id)
        .filter((saleId) => archivedZSaleIds.has(saleId));

      console.log("Z REPORT ARCHIVE SAFETY CHECK", {
        previewTransactionCount: zReportPreview.transactions.length,
        archivedSaleCount: archivedZSaleIds.size,
        alreadyArchivedCount: alreadyArchivedSaleIds.length,
        alreadyArchivedSaleIds,
      });

      // TEMPORARY: Compare original local transactions with the
      // verified active-register Z Report snapshot.
      const zReportIds = new Set(
        zReportTransactions.map((transaction) => transaction.id),
      );

      const excludedLocalTransactions = transactions.filter(
        (transaction) => !zReportIds.has(transaction.id),
      );

      const excludedLocalCash = roundMoney(
        excludedLocalTransactions.reduce((sum, transaction) => {
          const payments = getTransactionPaymentLines(transaction);

          return (
            sum +
            payments
              .filter((payment) => payment.method === "Cash")
              .reduce(
                (paymentSum, payment) =>
                  paymentSum + Number(payment.amountApplied || 0),
                0,
              )
          );
        }, 0),
      );

      console.log("Z REPORT CASH DIFFERENCE CHECK", {
        originalLocalTransactions: transactions.length,
        verifiedSessionTransactions: zReportTransactions.length,
        excludedLocalTransactions: excludedLocalTransactions.length,
        excludedLocalCash,
        originalExpectedCash: expectedCash,
        verifiedExpectedCash: zExpectedCash,
        difference: roundMoney(expectedCash - zExpectedCash),
      });

      // TEMPORARY: Reconcile excluded local cash adjustments.
      const excludedCashRounding = roundMoney(
        excludedLocalTransactions.reduce(
          (sum, transaction) => sum + Number(transaction.cashRounding || 0),
          0,
        ),
      );

      const excludedLottoPayouts = roundMoney(
        excludedLocalTransactions.reduce(
          (sum, transaction) =>
            sum +
            (transaction.items || [])
              .filter((item) => item.type === "lotto-pay")
              .reduce(
                (itemSum, item) =>
                  itemSum + Number(item.price || 0) * Number(item.qty || 0),
                0,
              ),
          0,
        ),
      );

      const excludedScratchPayouts = roundMoney(
        excludedLocalTransactions.reduce(
          (sum, transaction) =>
            sum +
            (transaction.items || [])
              .filter((item) => item.type === "scratch-pay")
              .reduce(
                (itemSum, item) =>
                  itemSum + Number(item.price || 0) * Number(item.qty || 0),
                0,
              ),
          0,
        ),
      );

      console.log("Z REPORT EXCLUDED CASH ADJUSTMENTS", {
        excludedCashRounding,
        excludedLottoPayouts,
        excludedScratchPayouts,
        totalExcludedCashImpact: roundMoney(
          excludedLocalCash +
            excludedCashRounding +
            excludedLottoPayouts +
            excludedScratchPayouts,
        ),
        remainingDifference: roundMoney(
          expectedCash -
            zExpectedCash -
            excludedLocalCash -
            excludedCashRounding -
            excludedLottoPayouts -
            excludedScratchPayouts,
        ),
      });

      // TEMPORARY: Classify transactions excluded from the Z Report.
      const sessionOpeningTime = new Date(registerOpenedAt).getTime();

      const excludedTransactionReasons = excludedLocalTransactions.map(
        (transaction) => {
          const transactionTime = new Date(transaction.date).getTime();

          const reasons = [];

          if (transaction.storeId !== activeStore.id) {
            reasons.push("Different store");
          }

          if (transaction.registerId !== activeRegister.id) {
            reasons.push("Different register");
          }

          if (!Number.isFinite(transactionTime)) {
            reasons.push("Invalid transaction date");
          } else if (
            !Number.isFinite(sessionOpeningTime) ||
            transactionTime < sessionOpeningTime
          ) {
            reasons.push("Before register opening");
          }

          if (
            zReports.some((report) =>
              (report.transactions || []).some(
                (archivedTransaction) =>
                  archivedTransaction.id === transaction.id,
              ),
            )
          ) {
            reasons.push("Already archived");
          }

          return {
            receipt: transaction.receiptNumber,
            date: transaction.date,
            storeId: transaction.storeId,
            registerId: transaction.registerId,
            total: transaction.total,
            reasons: reasons.join(", ") || "Needs investigation",
          };
        },
      );

      console.table(excludedTransactionReasons);

      console.table(
        excludedLocalTransactions.map((transaction) => ({
          receipt: transaction.receiptNumber,
          date: transaction.date,
          storeId: transaction.storeId,
          registerId: transaction.registerId,
          paymentMethod: transaction.paymentMethod,
          total: transaction.total,
        })),
      );

      const zReportSaleIds = zReportTransactions
        .map((transaction) => transaction.id)
        .filter(Boolean);

      const uniqueZReportSaleIds = new Set(zReportSaleIds);

      console.log("Z REPORT SNAPSHOT CHECK", {
        transactionCount: zReportTransactions.length,
        uniqueSaleIds: uniqueZReportSaleIds.size,
        duplicateSaleIds: zReportSaleIds.length - uniqueZReportSaleIds.size,

        totalCollected: roundMoney(
          zReportTransactions.reduce(
            (sum, transaction) => sum + Number(transaction.total || 0),
            0,
          ),
        ),

        saleIds: zReportSaleIds,
      });

      // Inspect completed PostgreSQL sales for this register session.
      const openingTime = new Date(registerOpenedAt).getTime();

      const activeRegisterSales = freshSales.filter((sale) => {
        const completedTime = new Date(
          sale.completedAt || sale.createdAt,
        ).getTime();

        return (
          sale.status === "COMPLETED" &&
          sale.storeId === activeStore.id &&
          sale.registerId === activeRegister.id &&
          Number.isFinite(openingTime) &&
          Number.isFinite(completedTime) &&
          completedTime >= openingTime
        );
      });

      console.log("Z REPORT ACTIVE REGISTER SALES", {
        totalPostgresSales: freshSales.length,
        activeRegisterSales: activeRegisterSales.length,
        saleIds: activeRegisterSales.map((sale) => sale.id),
      });

      console.log("Z REPORT PREFLIGHT", {
        postgresSalesRetrieved: freshSales.length,
        activeStoreId: activeStore.id,
        activeRegisterId: activeRegister.id,
        registerOpenedAt,
      });

      // SAFETY SWITCH: Enable only for the controlled finalization test.
      const ENABLE_Z_FINALIZATION = true;

      if (!ENABLE_Z_FINALIZATION) {
        console.log("Z REPORT READY FOR FINALIZATION", {
          sessionId,
          transactionCount: zReportPreview.transactions.length,
          expectedDrawerCash: zReportPreview.expectedDrawerCash,
          countedDrawerCash: zReportPreview.countedDrawerCash,
          variance: zReportPreview.variance,
        });

        alert(
          "Z Report validation passed. Database finalization remains disabled.",
        );

        return;
      }

      // FINAL PREFLIGHT: Inspect the exact transactions
      // selected for PostgreSQL Z Report finalization.
      console.log("Z REPORT FINAL TRANSACTION CHECK", {
        sessionId,
        transactionCount: zReportPreview.transactions.length,
        transactionIds: zReportPreview.transactions.map(
          (transaction) => transaction.id,
        ),
      });

      // Submit the saved snapshot to PostgreSQL.
      // Local synchronization runs only after database confirmation.
      const confirmedReport = await submitValidatedZReport();

      console.log("Z REPORT FINALIZATION CONFIRMED", {
        sessionId: confirmedReport.sessionId,
        reportId: confirmedReport.id,
        transactionCount: confirmedReport.transactions.length,
      });
    } catch (error) {
      console.error("Z Report finalization or synchronization failed:", error);

      alert(
        "Z Report processing could not be completed. " +
          "PostgreSQL may already have finalized the register. " +
          "Do not retry finalization until the session status is checked. " +
          "Details: " +
          (error.message || "Unknown error"),
      );
    } finally {
      zFinalizingRef.current = false;
      setZFinalizing(false);
    }

    // TEMPORARY: Stop before creating or archiving the Z Report.
    return;
  };

  if (screen === "login") {
    return (
      <LoginPage
        pin={pin}
        setPin={setPin}
        onLogin={() => setScreen("control")}
      />
    );
  }

  if (screen === "control") {
    return (
      <RegisterControlPage
        registerOpen={registerOpen}
        dayClosed={dayClosed}
        closingDraft={closingDraft}
        countedClosingCash={countedClosingCash}
        zReportCount={zReports.length}
        onOpenRegister={() => setScreen("open")}
        onXReport={() => setScreen("xreport")}
        onStartClosingCount={startClosingCount}
        onPOS={() => setScreen("pos")}
        onZHistory={() => setScreen("zhistory")}
        onAdmin={() => setScreen("admin")}
      />
    );
  }

  if (screen === "admin") {
    return (
      <AdminPage
        onBack={async () => {
          setOrganizationSettings(getOrganizationSettings());

          try {
            setProductsLoading(true);
            setProductsError("");

            const updatedProducts = await getPOSProducts();

            setProducts(updatedProducts);

            //const unavailableItems = cart.filter((cartItem) => {
            //  if (cartItem.special) return false;

            //  return !updatedProducts.some(
            //    (product) => String(product.id) === String(cartItem.id),
            //  );
            //});

            //setUnavailableCartItems(unavailableItems);

            // Update prices in the current cart only if
            // no payment has already been applied.
            if (paymentLines.length === 0) {
              setCart((currentCart) =>
                currentCart.map((cartItem) => {
                  // Preserve lottery and special transactions.
                  if (cartItem.special) {
                    return cartItem;
                  }

                  const latestProduct = updatedProducts.find(
                    (product) => String(product.id) === String(cartItem.id),
                  );

                  // Keep unavailable products in the cart for review.
                  if (!latestProduct) {
                    return cartItem;
                  }

                  // Update active product details and prices.
                  return {
                    ...cartItem,
                    name: latestProduct.name,
                    price: latestProduct.price,
                    deposit: latestProduct.deposit,
                    zeroRated: latestProduct.zeroRated,
                    restricted: latestProduct.restricted,
                    category: latestProduct.category,
                    icon: latestProduct.icon,
                  };
                }),
              );
            }
          } catch (error) {
            console.error("Failed to refresh POS products:", error);

            setProducts([]);
            setProductsError(
              "Unable to refresh products from the NexaPOS database.",
            );
          } finally {
            setProductsLoading(false);
            setScreen("control");
          }
        }}
      />
    );
  }

  if (screen === "open") {
    return (
      <Shell>
        <Header back onBack={() => setScreen("control")} />

        <div className="max-w-3xl mx-auto rounded-3xl border border-emerald-800 bg-[#0c1c30] p-8">
          <h2 className="text-3xl font-bold">Open Register</h2>

          <p className="text-slate-400 mt-2">
            Enter the total cash currently available in the drawer.
          </p>

          <label className="block mt-7 text-sm text-slate-400">
            Opening Cash Amount
          </label>

          <div className="flex items-center mt-2 rounded-2xl border border-slate-600 bg-[#091827] px-5">
            <span className="text-3xl text-slate-400">$</span>

            <input
              value={openingAmount}
              onChange={(event) =>
                setOpeningAmount(event.target.value.replace(/[^0-9.]/g, ""))
              }
              inputMode="decimal"
              placeholder="200.00"
              className="w-full bg-transparent p-5 text-4xl font-bold outline-none"
            />
          </div>

          <div className="grid grid-cols-5 gap-3 mt-5">
            {[100, 150, 200, 250, 300].map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => setOpeningAmount(amount.toFixed(2))}
                className="rounded-xl border border-slate-700 bg-[#132943] py-4 font-bold hover:border-emerald-500"
              >
                ${amount}
              </button>
            ))}
          </div>

          <div className="mt-7 rounded-xl border border-slate-700 bg-[#132943] p-4">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Opening Float</span>

              <strong className="text-2xl text-emerald-300">
                ${Number(openingAmount || 0).toFixed(2)}
              </strong>
            </div>
          </div>

          <button
            type="button"
            disabled={Number(openingAmount) <= 0}
            onClick={async () => {
              const openedAt = new Date().toISOString();

              try {
                const session = await createRegisterSession({
                  storeId: activeStore.id,
                  registerId: activeRegister.id,
                  openedAt,
                  openingFloat: Number(openingAmount),
                });

                // Persist locally only after PostgreSQL confirms the session.
                localStorage.setItem("nexapos-register-open", "true");
                localStorage.setItem("nexapos-register-opened-at", openedAt);
                localStorage.setItem("nexapos-opening-amount", openingAmount);
                localStorage.setItem("nexapos-register-session-id", session.id);

                setRegisterOpenedAt(openedAt);
                setRegisterOpen(true);
                setDayClosed(false);
                setScreen("pos");
              } catch (error) {
                console.error("Register opening failed:", error);

                alert(
                  error.message ||
                    "Unable to open register. PostgreSQL session was not created.",
                );
              }
            }}
            className="mt-6 w-full rounded-xl bg-emerald-600 py-5 font-bold text-xl hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Confirm and Open Register
          </button>
        </div>
      </Shell>
    );
  }

  if (screen === "close") {
    const bills = cashDenominations.filter(
      (denomination) => denomination.type === "Bill",
    );

    const coins = cashDenominations.filter(
      (denomination) => denomination.type === "Coin",
    );

    const renderCashRow = (denomination) => {
      const quantity =
        Number(closingDraft.denominations?.[denomination.key]) || 0;

      const rowTotal = quantity * denomination.value;

      return (
        <div
          key={denomination.key}
          className="grid grid-cols-[90px_1fr_120px] items-center gap-4 border-b border-slate-800 py-3 last:border-b-0"
        >
          <div>
            <div className="font-bold">{denomination.shortLabel}</div>

            <div className="text-xs text-slate-500">{denomination.type}</div>
          </div>

          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() =>
                updateDenomination(denomination.key, Math.max(0, quantity - 1))
              }
              className="h-11 w-11 rounded-xl border border-slate-600 bg-[#132943] font-bold"
            >
              −
            </button>

            <input
              type="number"
              min="0"
              value={quantity}
              onChange={(event) =>
                updateDenomination(denomination.key, event.target.value)
              }
              className="h-11 w-24 rounded-xl border border-slate-600 bg-[#071525] text-center text-lg font-bold outline-none"
            />

            <button
              type="button"
              onClick={() => updateDenomination(denomination.key, quantity + 1)}
              className="h-11 w-11 rounded-xl border border-slate-600 bg-[#132943] font-bold"
            >
              +
            </button>
          </div>

          <div className="text-right text-lg font-bold tabular-nums">
            ${rowTotal.toFixed(2)}
          </div>
        </div>
      );
    };

    return (
      <Shell>
        <Header back onBack={() => setScreen("control")} />

        <div className="mx-auto max-w-6xl rounded-3xl border border-red-900 bg-[#0c1c30] p-8">
          {/* HEADER */}

          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-3xl font-bold">Closing Cash Count</h2>

              <p className="mt-2 text-slate-400">
                Count every Canadian bill and coin currently in Register 1.
              </p>
            </div>

            <div className="rounded-full border border-amber-700 bg-amber-950/40 px-4 py-2 text-sm font-bold text-amber-300">
              DRAFT · NOT FINALIZED
            </div>
          </div>

          {/* TRANSACTION WARNING */}

          {transactionsSinceCountStarted > 0 && (
            <div className="mt-6 rounded-2xl border border-amber-700 bg-amber-950/30 p-4">
              <div className="font-bold text-amber-300">
                Drawer activity changed
              </div>

              <div className="mt-1 text-sm text-amber-200">
                {transactionsSinceCountStarted} transaction
                {transactionsSinceCountStarted === 1 ? "" : "s"} occurred after
                this count started. Expected drawer cash has been updated.
              </div>
            </div>
          )}

          {/* SUMMARY */}

          <div className="mt-7 grid grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm text-slate-400">OPENING FLOAT</div>

              <div className="mt-2 text-3xl font-bold">
                ${Number(openingAmount || 0).toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 p-5">
              <div className="text-sm text-emerald-400">EXPECTED DRAWER</div>

              <div className="mt-2 text-3xl font-bold text-emerald-300">
                ${expectedCash.toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-blue-900 bg-blue-950/30 p-5">
              <div className="text-sm text-blue-400">COUNTED CASH</div>

              <div className="mt-2 text-3xl font-bold text-blue-300">
                ${countedClosingCash.toFixed(2)}
              </div>
            </div>
          </div>

          {/* DENOMINATIONS */}

          <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div>
              <h3 className="mb-3 text-xl font-bold">Canadian Bills</h3>

              <div className="rounded-2xl border border-slate-700 bg-[#091827] px-5">
                {bills.map(renderCashRow)}
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-xl font-bold">Canadian Coins</h3>

              <div className="rounded-2xl border border-slate-700 bg-[#091827] px-5">
                {coins.map(renderCashRow)}
              </div>
            </div>
          </div>

          {/* RECONCILIATION */}

          <div className="mt-8 grid grid-cols-3 gap-4 rounded-2xl border border-slate-700 bg-[#132943] p-5">
            <div>
              <div className="text-sm text-slate-400">Expected Drawer</div>

              <div className="mt-1 text-2xl font-bold">
                ${expectedCash.toFixed(2)}
              </div>
            </div>

            <div>
              <div className="text-sm text-slate-400">Counted Drawer</div>

              <div className="mt-1 text-2xl font-bold">
                ${countedClosingCash.toFixed(2)}
              </div>
            </div>

            <div>
              <div className="text-sm text-slate-400">Over / Short</div>

              <div
                className={`mt-1 text-2xl font-bold ${
                  Math.abs(closingVariance) < 0.001
                    ? "text-emerald-300"
                    : closingVariance > 0
                      ? "text-blue-300"
                      : "text-red-300"
                }`}
              >
                {closingVariance > 0 ? "+" : ""}${closingVariance.toFixed(2)}
              </div>
            </div>
          </div>

          {/* DRAFT ACTIONS */}

          <div className="mt-7 grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={saveClosingDraftAndReturnToControl}
              className="rounded-xl border border-slate-600 bg-[#132943] py-5 font-bold hover:border-blue-500"
            >
              Save Draft & Return to Register Control
            </button>

            <button
              type="button"
              onClick={saveClosingDraftAndReturnToPOS}
              className="rounded-xl bg-blue-600 py-5 font-bold hover:bg-blue-500"
            >
              Save Draft & Return to POS
            </button>
          </div>
          <div className="mt-6 border-t border-slate-700 pt-6">
            <div className="rounded-2xl border border-purple-800 bg-purple-950/20 p-5">
              <div className="flex items-start gap-4">
                <CalendarCheck className="mt-1 text-purple-400" size={30} />

                <div>
                  <div className="text-lg font-bold">Finalize Business Day</div>

                  <div className="mt-1 text-sm text-slate-400">
                    This will lock the cash count, generate the final Z Report,
                    close Register 1, and end the current business day.
                  </div>

                  <div className="mt-2 text-sm font-semibold text-purple-300">
                    Transactions and denomination quantities cannot be edited
                    after finalization.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={finalizeClosingDay}
                disabled={
                  countedClosingCash <= 0 ||
                  databaseSalesLoading ||
                  Boolean(databaseSalesError) ||
                  zFinalizing
                }
                className="mt-5 w-full rounded-xl bg-purple-700 py-5 text-xl font-bold hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-35"
              >
                Finalize Count, Generate Z Report & Close Day
              </button>
              {(databaseSalesLoading || databaseSalesError) && (
                <p
                  role="alert"
                  className="mt-3 text-sm font-semibold text-amber-300"
                >
                  {databaseSalesLoading
                    ? "Loading PostgreSQL sales. Z Report finalization is temporarily disabled."
                    : databaseSalesError}
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-amber-900 bg-amber-950/20 p-4 text-center text-sm text-amber-200">
            Closing count is still editable. No Z Report has been generated and
            the business day remains open.
          </div>
        </div>
      </Shell>
    );
  }

  if (screen === "zcomplete" && currentZReport) {
    return (
      <Shell>
        <Header back onBack={() => setScreen("control")} />

        <div className="mx-auto max-w-5xl rounded-3xl border border-purple-800 bg-[#0c1c30] p-8">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-sm font-bold uppercase tracking-wide text-purple-400">
                End of Day
              </div>

              <h2 className="mt-1 text-4xl font-bold">Z Report</h2>

              <p className="mt-2 text-slate-400">
                {currentZReport.register || activeRegister.name} · Business day
                finalized
              </p>
            </div>

            <div className="rounded-full border border-purple-700 bg-purple-950/40 px-4 py-2 text-sm font-bold text-purple-300">
              DAY CLOSED
            </div>
          </div>
          {/* REGISTER OPENING DETAILS */}
          <h3 className="mt-8 text-xl font-bold">Register Opening Details</h3>

          <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
            <div className="report-row">
              <span>Business Date</span>
              <b>{currentZReport.businessDate || "Unknown"}</b>
            </div>

            <div className="report-row">
              <span>Store</span>
              <b>{currentZReport.store || "Unknown"}</b>
            </div>

            <div className="report-row">
              <span>Register</span>
              <b>{currentZReport.register || "Unknown"}</b>
            </div>

            <div className="report-row">
              <span>Opened At</span>
              <b>
                {currentZReport.openedAt
                  ? new Date(currentZReport.openedAt).toLocaleString("en-CA")
                  : "Not recorded"}
              </b>
            </div>

            <div className="report-row">
              <span>Opening Float</span>
              <b className="text-emerald-300">
                ${Number(currentZReport.openingFloat || 0).toFixed(2)}
              </b>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="metric">
              <span>Gross Sales</span>
              <b>${currentZReport.grossSales.toFixed(2)}</b>
            </div>

            <div className="metric">
              <span>HST Collected</span>
              <b>${currentZReport.hstCollected.toFixed(2)}</b>
            </div>

            <div className="metric">
              <span>Transactions</span>
              <b>{currentZReport.transactionCount}</b>
            </div>

            <div className="metric">
              <span>Opening Float</span>
              <b>${currentZReport.openingFloat.toFixed(2)}</b>
            </div>
          </div>

          {/* CASH ROUNDING SUMMARY */}
          <h3 className="mt-8 text-xl font-bold">Cash Rounding Summary</h3>

          <div className="mt-3 rounded-2xl border border-amber-800 bg-amber-950/20 p-5">
            <div className="report-row">
              <span>Positive Cash Rounding</span>
              <b className="text-emerald-300">
                +${Number(currentZReport.positiveCashRounding || 0).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Negative Cash Rounding</span>
              <b className="text-red-300">
                -$
                {Math.abs(
                  Number(currentZReport.negativeCashRounding || 0),
                ).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Net Cash Rounding</span>
              <b className="text-amber-300">
                {Number(currentZReport.netCashRounding || 0) > 0 ? "+" : ""}$
                {Number(currentZReport.netCashRounding || 0).toFixed(2)}
              </b>
            </div>
          </div>

          <h3 className="mt-8 text-xl font-bold">Tender Summary</h3>

          <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
            <div className="report-row">
              <span>Cash</span>
              <b>${currentZReport.cashSales.toFixed(2)}</b>
            </div>

            <div className="report-row">
              <span>Debit</span>
              <b>${currentZReport.debitSales.toFixed(2)}</b>
            </div>

            <div className="report-row">
              <span>Credit</span>
              <b>${currentZReport.creditSales.toFixed(2)}</b>
            </div>
            <div className="report-row">
              <div>
                <span className="text-amber-300">
                  Credit Surcharge Collected
                </span>

                <div className="mt-1 text-xs text-slate-500">
                  Included in Credit tender total
                </div>
              </div>

              <b className="text-amber-300">
                ${Number(currentZReport.creditSurcharges || 0).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Gift Card</span>
              <b>${currentZReport.giftCardSales.toFixed(2)}</b>
            </div>
          </div>

          <h3 className="mt-8 text-xl font-bold">Lottery & Scratch</h3>

          <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
            <div className="report-row">
              <span>Lotto Sales</span>
              <b>${currentZReport.lottoSales.toFixed(2)}</b>
            </div>

            <div className="report-row">
              <span>Lotto Payouts</span>
              <b className="text-purple-300">
                -${Math.abs(currentZReport.lottoPayouts).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Scratch Sales</span>
              <b>${currentZReport.scratchSales.toFixed(2)}</b>
            </div>

            <div className="report-row">
              <span>Scratch Payouts</span>
              <b className="text-purple-300">
                -${Math.abs(currentZReport.scratchPayouts).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Bottle Deposits</span>
              <b className="text-teal-300">
                ${currentZReport.bottleDeposits.toFixed(2)}
              </b>
            </div>
          </div>

          <h3 className="mt-8 text-xl font-bold">Cash Reconciliation</h3>

          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 p-5">
              <div className="text-sm text-emerald-400">Expected Drawer</div>

              <div className="mt-2 text-3xl font-bold text-emerald-300">
                ${currentZReport.expectedDrawerCash.toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-blue-900 bg-blue-950/30 p-5">
              <div className="text-sm text-blue-400">Counted Drawer</div>

              <div className="mt-2 text-3xl font-bold text-blue-300">
                ${currentZReport.countedDrawerCash.toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm text-slate-400">Over / Short</div>

              <div
                className={`mt-2 text-3xl font-bold ${
                  Math.abs(currentZReport.variance) < 0.001
                    ? "text-emerald-300"
                    : currentZReport.variance > 0
                      ? "text-blue-300"
                      : "text-red-300"
                }`}
              >
                {currentZReport.variance > 0 ? "+" : ""}$
                {currentZReport.variance.toFixed(2)}
              </div>
            </div>
          </div>

          {/* REGISTER CLOSING DETAILS */}
          <h3 className="mt-8 text-xl font-bold">Register Closing Details</h3>

          <div className="mt-3 rounded-2xl border border-slate-700 bg-[#091827] p-5">
            <div className="report-row">
              <span>Closed At</span>
              <b>
                {currentZReport.closedAt
                  ? new Date(currentZReport.closedAt).toLocaleString("en-CA")
                  : "Not recorded"}
              </b>
            </div>

            <div className="report-row">
              <span>Expected Drawer</span>
              <b>
                ${Number(currentZReport.expectedDrawerCash || 0).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Counted Drawer</span>
              <b>${Number(currentZReport.countedDrawerCash || 0).toFixed(2)}</b>
            </div>

            <div className="report-row">
              <span>Over / Short</span>
              <b
                className={
                  Number(currentZReport.variance || 0) >= 0
                    ? "text-emerald-300"
                    : "text-red-300"
                }
              >
                {Number(currentZReport.variance || 0) > 0 ? "+" : ""}$
                {Number(currentZReport.variance || 0).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Closing Notes</span>
              <b className="max-w-md text-right">
                {currentZReport.closingNotes || "None"}
              </b>
            </div>
          </div>

          <div className="mt-8 rounded-xl border border-purple-800 bg-purple-950/20 p-5 text-center">
            <div className="font-bold text-purple-300">
              Business Day Closed Successfully
            </div>

            <div className="mt-1 text-sm text-slate-400">
              A new register opening is required before another sale can be
              processed.
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCurrentZReport(null);
              setScreen("control");
            }}
            className="mt-6 w-full rounded-xl bg-blue-600 py-5 text-xl font-bold hover:bg-blue-500"
          >
            Return to Register Control
          </button>
        </div>
      </Shell>
    );
  }

  if (screen === "xreport" || screen === "zreport") {
    const isZ = screen === "zreport";

    return (
      <Shell>
        <Header back onBack={() => setScreen("control")} />

        <div
          className={`max-w-5xl mx-auto rounded-3xl border ${
            isZ ? "border-purple-800" : "border-blue-800"
          } bg-[#0c1c30] p-8`}
        >
          <div className="flex items-start justify-between gap-5">
            <div>
              <h2 className="text-3xl font-bold">
                {isZ ? "Z Report" : "X Report"}
              </h2>

              <p className="text-slate-400 mt-2">
                {isZ
                  ? "Final end-of-day totals. Finalizing closes the business day."
                  : "Current sales snapshot. Viewing this report does not change the business day."}
              </p>
            </div>

            <div
              className={`px-4 py-2 rounded-full text-sm font-semibold ${
                isZ
                  ? "bg-purple-950 text-purple-300"
                  : "bg-blue-950 text-blue-300"
              }`}
            >
              {isZ ? "FINAL REPORT" : "VIEW ONLY"}
            </div>
          </div>

          {/* SUMMARY */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                Gross Sales
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-white">
                ${(isZ ? grossSales : xReportGrossSales).toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                HST Collected
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-white">
                ${(isZ ? totalTax : xReportTax).toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                Transactions
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-white">
                {isZ ? transactionCount : xReportTransactionCount}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-emerald-400">
                Expected Drawer Cash
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-emerald-300">
                ${(isZ ? expectedCash : xReportExpectedCash).toFixed(2)}
              </div>
            </div>
          </div>

          {/* CASH ROUNDING SUMMARY */}
          <div className="mt-8 rounded-2xl border border-amber-800 bg-amber-950/20 p-5">
            <h3 className="mb-4 text-xl font-bold text-amber-300">
              Cash Rounding Summary
            </h3>

            <div className="report-row">
              <span>Positive Cash Rounding</span>
              <b className="text-emerald-300">
                +$
                {(isZ
                  ? positiveCashRounding
                  : xReportPositiveCashRounding
                ).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Negative Cash Rounding</span>
              <b className="text-red-300">
                -$
                {Math.abs(
                  isZ ? negativeCashRounding : xReportNegativeCashRounding,
                ).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Net Cash Rounding</span>
              <b
                className={
                  (isZ ? netCashRounding : xReportCashRounding) >= 0
                    ? "text-emerald-300"
                    : "text-red-300"
                }
              >
                {(isZ ? netCashRounding : xReportCashRounding) > 0 ? "+" : ""}$
                {(isZ ? netCashRounding : xReportCashRounding).toFixed(2)}
              </b>
            </div>
          </div>

          {/* PAYMENT BREAKDOWN */}
          <div className="rounded-2xl border border-slate-700 bg-[#091827] p-5">
            {/* CASH */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Cash Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${(isZ ? cashSales : xReportCashSales).toFixed(2)}
              </b>
            </div>

            {/* DEBIT */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Debit Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${(isZ ? debitSales : xReportDebitSales).toFixed(2)}
              </b>
            </div>

            {/* CREDIT APPLIED */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Credit Applied to Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                $
                {(isZ ? creditAppliedSales : xReportCreditAppliedSales).toFixed(
                  2,
                )}
              </b>
            </div>

            {/* CREDIT SURCHARGE */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <div>
                <span className="text-amber-300">
                  Credit Surcharge Collected
                </span>

                <div className="mt-1 text-xs text-slate-500">
                  Additional credit-card charge
                </div>
              </div>

              <b className="min-w-[120px] text-right text-amber-300 tabular-nums">
                $
                {(isZ
                  ? totalCreditSurcharges
                  : xReportCreditSurcharges
                ).toFixed(2)}
              </b>
            </div>

            {/* CREDIT TERMINAL TOTAL */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <div>
                <span className="font-semibold text-blue-300">
                  Credit Terminal Total
                </span>

                <div className="mt-1 text-xs text-slate-500">
                  Credit applied plus surcharge
                </div>
              </div>

              <b className="min-w-[120px] text-right text-blue-300 tabular-nums">
                ${(isZ ? creditSales : xReportCreditSales).toFixed(2)}
              </b>
            </div>

            {/* GIFT CARD */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Gift Card Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${(isZ ? giftCardSales : xReportGiftCardSales).toFixed(2)}
              </b>
            </div>

            {/* MIXED TENDER COUNT */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 py-3">
              <div>
                <span className="text-cyan-300">Mixed Tender Transactions</span>

                <div className="mt-1 text-xs text-slate-500">
                  Transaction count only. Tender amounts are included above.
                </div>
              </div>

              <b className="min-w-[120px] text-right text-cyan-300 tabular-nums">
                {isZ ? mixedTenderTransactionCount : xReportMixedTenderCount}
              </b>
            </div>
          </div>

          {/* LOTTERY */}

          <div className="mt-8">
            <h3 className="text-xl font-bold mb-4">Lottery & Scratch</h3>

            <div className="rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Lotto Sales</span>
                <b className="min-w-[120px] text-right tabular-nums">
                  ${(isZ ? lottoSales : xReportLottoSales).toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Lotto Payouts</span>
                <b className="min-w-[120px] text-right tabular-nums text-purple-300">
                  -$
                  {Math.abs(isZ ? lottoPayouts : xReportLottoPayouts).toFixed(
                    2,
                  )}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Scratch Sales</span>
                <b className="min-w-[120px] text-right tabular-nums">
                  ${(isZ ? scratchSales : xReportScratchSales).toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Scratch Payouts</span>
                <b className="min-w-[120px] text-right tabular-nums text-purple-300">
                  -$
                  {Math.abs(
                    isZ ? scratchPayouts : xReportScratchPayouts,
                  ).toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 py-3">
                <span className="text-slate-300">Bottle Deposits</span>
                <b className="min-w-[120px] text-right tabular-nums text-teal-300">
                  ${(isZ ? totalDeposits : xReportDeposits).toFixed(2)}
                </b>
              </div>
            </div>
          </div>

          {/* ACTION */}

          <button
            type="button"
            onClick={() => setScreen("control")}
            className="mt-8 w-full rounded-xl bg-blue-600 py-5 font-bold text-xl hover:bg-blue-500"
          >
            Return to Register Control
          </button>
        </div>
      </Shell>
    );
  }

  if (screen === "zhistory") {
    return (
      <ZReportHistory zReports={zReports} onBack={() => setScreen("control")} />
    );
  }

  if (screen === "transactionHistory") {
    return (
      <TransactionHistory
        transactions={transactions}
        zReports={zReports}
        onBack={() => setScreen("pos")}
      />
    );
  }

  return (
    <POSPage
      storeName={activeStore.name}
      registerName={activeRegister.name}
      productsLoading={productsLoading}
      unavailableCartItems={unavailableCartItems}
      productsError={productsError}
      offline={offline}
      onToggleOffline={() => setOffline((current) => !current)}
      onRegisterControl={() => setScreen("control")}
      onTransactionHistory={() => setScreen("transactionHistory")}
      paymentLines={paymentLines}
      totalAmountApplied={totalAmountApplied}
      remainingBalance={remainingBalance}
      totalPaymentSurcharges={totalPaymentSurcharges}
      totalAmountTendered={totalAmountTendered}
      isSaleFullyPaid={isSaleFullyPaid}
      cart={cart}
      subtotal={subtotal}
      tax={tax}
      total={total}
      search={search}
      onSearchChange={setSearch}
      categories={categories}
      category={category}
      onCategoryChange={(categoryName) => {
        setCashReceived(0);
        setSelectedTender("");
        setCategory(categoryName);
      }}
      visibleProducts={visibleProducts}
      lotteryActions={lotteryActions}
      onAddProduct={(product) => {
        setCashReceived(0);
        setSelectedTender("");
        addProduct(product);
      }}
      onSelectLotteryAction={(action) => {
        setCashReceived(0);
        setSelectedTender("");
        setLotteryAction(action);
        setCustomAmount("");
      }}
      onChangeQuantity={(itemId, quantityChange) => {
        setCashReceived(0);
        setSelectedTender("");
        changeQty(itemId, quantityChange);
      }}
      onRemoveItem={(itemId) => {
        if (
          checkoutInProgress.current ||
          pendingSaleId.current ||
          paymentComplete
        ) {
          return;
        }

        setCashReceived(0);
        setSelectedTender("");

        setCart((currentCart) =>
          currentCart.filter((item) => item.id !== itemId),
        );
      }}
      onCancelTransaction={() => {
        setCancelTransactionOpen(true);
      }}
      cashReceived={cashReceived}
      cashTotal={cashTotal}
      change={change}
      selectedTender={selectedTender}
      creditSurcharge={creditSurcharge}
      creditTotal={creditTotal}
      onQuickCash={(amount) => {
        if (isCheckoutLocked()) return;
        if (remainingBalance <= 0) return;

        const tenderedAmount = roundMoney(amount);

        const amountApplied = roundMoney(
          Math.min(tenderedAmount, remainingBalance),
        );

        const changeGiven = roundMoney(
          Math.max(0, tenderedAmount - amountApplied),
        );

        const updatedLines = mergeCashPaymentLine(paymentLines, {
          amountApplied,
          amountTendered: tenderedAmount,
          changeGiven,
        });

        setPaymentLines(updatedLines);
        setSelectedTender("Cash");

        const updatedCashTendered = updatedLines
          .filter((paymentLine) => paymentLine.method === "Cash")
          .reduce(
            (sum, paymentLine) => sum + Number(paymentLine.amountTendered || 0),
            0,
          );

        setCashReceived(roundMoney(updatedCashTendered));
      }}
      onExactCash={() => {
        if (isCheckoutLocked()) return;
        if (remainingBalance <= 0 || cart.length === 0) return;

        const amountApplied = roundMoney(remainingBalance);

        const roundedCashDue = roundMoney(roundCash(amountApplied));

        const roundingAdjustment = roundMoney(roundedCashDue - amountApplied);

        const updatedLines = mergeCashPaymentLine(paymentLines, {
          amountApplied,
          amountTendered: roundedCashDue,
          changeGiven: 0,
        }).map((line) =>
          line.method === "Cash"
            ? {
                ...line,
                cashRounding: roundMoney(
                  Number(line.cashRounding || 0) + roundingAdjustment,
                ),
              }
            : line,
        );

        setPaymentLines(updatedLines);
        setSelectedTender("Cash");
        setCashReceived(
          roundMoney(
            updatedLines
              .filter((line) => line.method === "Cash")
              .reduce((sum, line) => sum + Number(line.amountTendered || 0), 0),
          ),
        );

        saveTransaction(updatedLines);
      }}
      onResetQuickCash={() => {
        if (isCheckoutLocked()) return;
        setPaymentLines((currentLines) =>
          currentLines.filter((paymentLine) => paymentLine.method !== "Cash"),
        );

        setCashReceived(0);
        setCashInput("");
        setSelectedTender("");
      }}
      onCompleteQuickCash={() => {
        if (isCheckoutLocked()) return;
        const appliedAmount = paymentLines.reduce(
          (sum, paymentLine) => sum + Number(paymentLine.amountApplied || 0),
          0,
        );

        if (roundMoney(appliedAmount) < roundMoney(total)) {
          return;
        }

        saveTransaction(paymentLines);
      }}
      onCashPayment={() => {
        if (isCheckoutLocked()) return;
        setSelectedTender("Cash");
        setCashReceived(0);
        setCashInput("");
        setCreditOpen(false);
        setCashOpen(true);
        setPaymentOpen(true);
      }}
      onDebitPayment={() => {
        if (isCheckoutLocked()) return;
        if (remainingBalance <= 0) return;

        const debitLine = createPaymentLine({
          method: "Debit",
          amountApplied: remainingBalance,
          amountTendered: remainingBalance,
        });

        const updatedLines = [...paymentLines, debitLine];

        setSelectedTender("Debit");
        setPaymentLines(updatedLines);

        saveTransaction(updatedLines);
      }}
      onCreditPayment={() => {
        if (isCheckoutLocked()) return;
        setSelectedTender("Credit");
        setCashOpen(false);
        setCreditOpen(true);
        setPaymentOpen(true);
      }}
      onGiftCardPayment={() => {
        if (isCheckoutLocked()) return;
        if (remainingBalance <= 0) return;

        const giftCardLine = createPaymentLine({
          method: "Gift Card",
          amountApplied: remainingBalance,
          amountTendered: remainingBalance,
        });

        const updatedLines = [...paymentLines, giftCardLine];

        setSelectedTender("Gift Card");
        setPaymentLines(updatedLines);

        saveTransaction(updatedLines);
      }}
      onCashPayout={() => {
        setCashReceived(0);
        setSelectedTender("");
        saveTransaction("Cash Payout");
      }}
    >
      {checkoutError && (
        <div className="fixed left-1/2 top-20 z-[100] w-[90%] max-w-xl -translate-x-1/2 rounded-xl border border-red-600 bg-red-950 p-5 shadow-2xl">
          <div className="font-bold text-red-300">Unable to Complete Sale</div>

          <p className="mt-2 text-sm text-red-100">{checkoutError}</p>

          <p className="mt-2 text-xs text-amber-200">
            The sale has not been finalized locally. Review the issue before
            retrying.
          </p>
          {pendingCheckout.current && (
            <button
              type="button"
              onClick={assessPendingCheckout}
              disabled={checkoutSaving}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
            >
              {checkoutSaving ? "Checking..." : "Check Sale Status"}
            </button>
          )}
          {recoveryStatus?.status === "INVENTORY_NOT_FOUND" &&
            pendingCheckout.current && (
              <button
                type="button"
                onClick={recoverSandboxCashCheckout}
                disabled={checkoutSaving}
                className="ml-3 mt-4 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                {checkoutSaving ? "Recovering..." : "Recover Sandbox Cash Sale"}
              </button>
            )}
          {recoveryStatus?.status === "INVENTORY_COMPLETED" &&
            recoveryStatus?.inventoryProcessed === true &&
            pendingCheckout.current && (
              <button
                type="button"
                onClick={reconcileCompletedSandboxCashSale}
                disabled={checkoutSaving}
                className="ml-3 mt-4 rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
              >
                {checkoutSaving
                  ? "Reconciling..."
                  : "Reconcile Completed Sandbox Sale"}
              </button>
            )}
        </div>
      )}
      {/* LOTTERY AMOUNT MODAL */}
      {lotteryAction && (
        <div className="modal">
          <div className="panel w-[520px]">
            <div className="flex justify-between">
              <h2 className="text-3xl font-bold">{lotteryAction.name}</h2>

              <button type="button" onClick={() => setLotteryAction(null)}>
                <X />
              </button>
            </div>

            <input
              value={customAmount}
              onChange={(event) =>
                setCustomAmount(event.target.value.replace(/[^0-9.]/g, ""))
              }
              className="mt-5 w-full rounded-xl border border-slate-600 bg-[#091827] p-5 text-4xl"
              placeholder="0.00"
            />

            <button
              type="button"
              onClick={() => {
                setCashReceived(0);
                setSelectedTender("");
                addLottery();
              }}
              className="mt-4 w-full rounded-xl bg-emerald-600 py-4 font-bold hover:bg-emerald-500"
            >
              Add Amount
            </button>
          </div>
        </div>
      )}

      {/* AGE VERIFICATION MODAL */}
      {ageProduct && (
        <div className="modal">
          <div className="panel w-[600px]">
            <ShieldCheck className="text-amber-400" size={46} />

            <h2 className="mt-3 text-3xl font-bold">
              Age Verification Required
            </h2>

            <p className="mt-2">Check valid photo ID for {ageProduct.name}.</p>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setAgeProduct(null)}
                className="flex-1 rounded-xl bg-red-700 py-4 hover:bg-red-600"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => {
                  const approvedProduct = ageProduct;

                  setAgeProduct(null);
                  setCashReceived(0);
                  setSelectedTender("");

                  addProduct({
                    ...approvedProduct,
                    restricted: false,
                  });
                }}
                className="flex-1 rounded-xl bg-emerald-600 py-4 hover:bg-emerald-500"
              >
                Confirm ID
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL CASH PAYMENT MODAL */}
      {paymentOpen && cashOpen && !paymentComplete && (
        <div className="modal">
          <div className="panel w-[850px]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-bold uppercase tracking-wide text-emerald-400">
                  Cash
                </div>

                <h2 className="mt-1 text-3xl font-bold">Cash Payment</h2>

                <p className="mt-2 text-sm text-slate-400">
                  Enter the exact amount received from the customer.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCashReceived(0);
                  setSelectedTender("");
                  setCashOpen(false);
                  setPaymentOpen(false);
                }}
                className="rounded-xl border border-slate-700 bg-[#132943] p-3 hover:border-red-500"
                aria-label="Close cash payment"
              >
                <X size={22} />
              </button>
            </div>

            {/* MANUAL CASH ENTRY */}
            <div className="mt-6">
              <label className="mb-2 block text-sm font-semibold text-slate-300">
                Cash Received
              </label>

              <div className="flex items-center rounded-2xl border border-slate-600 bg-[#091827] px-5 focus-within:border-emerald-500">
                <span className="text-3xl text-slate-400">$</span>

                <input
                  type="text"
                  inputMode="decimal"
                  value={cashInput}
                  onChange={(event) => {
                    let value = event.target.value;

                    // Allow only numbers and one decimal point.
                    value = value.replace(/[^0-9.]/g, "");

                    // Prevent more than one decimal point.
                    const parts = value.split(".");

                    if (parts.length > 2) {
                      return;
                    }

                    // Maximum 2 decimal places.
                    if (parts[1]?.length > 2) {
                      return;
                    }

                    setCashInput(value);

                    const numericValue = Number(value);

                    setCashReceived(
                      Number.isNaN(numericValue) ? 0 : numericValue,
                    );
                  }}
                  placeholder="0.00"
                  className="w-full bg-transparent p-5 text-4xl font-bold outline-none"
                  autoFocus
                />
              </div>
            </div>

            {/* QUICK AMOUNTS INSIDE MANUAL SCREEN */}
            <div className="mt-5 grid grid-cols-6 gap-3">
              {[5, 10, 20, 50, 100].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    const newAmount = Number((cashReceived + value).toFixed(2));

                    setCashReceived(newAmount);
                    setCashInput(newAmount.toFixed(2));
                  }}
                  className="rounded-xl border border-slate-600 bg-[#132943] p-5 font-bold hover:border-emerald-500"
                >
                  ${value}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setCashReceived(cashTotal);
                  setCashInput(cashTotal.toFixed(2));
                }}
                className="rounded-xl bg-teal-700 p-5 font-bold hover:bg-teal-600"
              >
                Exact
              </button>
            </div>

            {/* CASH SUMMARY */}
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
                <div className="text-sm text-slate-400">Sale Total</div>

                <div className="mt-2 text-3xl font-bold tabular-nums">
                  ${total.toFixed(2)}
                </div>
              </div>

              <div className="rounded-2xl border border-amber-900 bg-amber-950/20 p-5">
                <div className="text-sm text-amber-400">Cash Amount Due</div>

                <div className="mt-2 text-3xl font-bold text-amber-300 tabular-nums">
                  ${cashTotal.toFixed(2)}
                </div>

                {Math.abs(cashRoundingAdjustment) >= 0.001 && (
                  <div className="mt-2 text-xs text-amber-300">
                    Cash rounding: {cashRoundingAdjustment > 0 ? "+" : ""}$
                    {cashRoundingAdjustment.toFixed(2)}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-blue-900 bg-blue-950/30 p-5">
                <div className="text-sm text-blue-400">Customer Paid</div>

                <div className="mt-2 text-3xl font-bold text-blue-300 tabular-nums">
                  ${cashReceived.toFixed(2)}
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 p-5">
                <div className="text-sm text-emerald-400">Change to Return</div>

                <div className="mt-2 text-3xl font-bold text-emerald-300 tabular-nums">
                  ${change.toFixed(2)}
                </div>

                {cashReceived > 0 && cashReceived < cashTotal && (
                  <div className="mt-2 text-xs text-amber-300">
                    Still due: ${(cashTotal - cashReceived).toFixed(2)}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setCashReceived(0);
                  setCashInput("");
                }}
                className="rounded-xl border border-slate-600 bg-[#132943] py-4 font-bold hover:border-blue-500"
              >
                Reset Cash Entered
              </button>

              <button
                type="button"
                onClick={() => {
                  setCashReceived(0);
                  setCashInput("");
                  setSelectedTender("");
                  setCashOpen(false);
                  setPaymentOpen(false);
                }}
                className="rounded-xl border border-red-800 bg-red-950/30 py-4 font-bold text-red-300 hover:bg-red-950/50"
              >
                Cancel Cash Payment
              </button>
            </div>

            <button
              type="button"
              disabled={cashReceived <= 0}
              onClick={() => {
                if (isCheckoutLocked()) {
                  console.warn("Cash payment blocked by checkout lock.");
                  return;
                }

                if (cashReceived <= 0) {
                  return;
                }

                // Payment was already fully applied.
                // Finalize using existing payment lines without adding cash again.
                if (remainingBalance <= 0) {
                  if (paymentLines.length > 0) {
                    saveTransaction(paymentLines);
                  }

                  return;
                }

                const amountApplied = roundMoney(remainingBalance);

                const roundedCashDue = roundMoney(roundCash(amountApplied));

                const roundingAdjustment = roundMoney(
                  roundedCashDue - amountApplied,
                );

                const tenderedAmount = roundMoney(cashReceived);

                const cashCoversRemaining = tenderedAmount >= roundedCashDue;

                const appliedCashAmount = cashCoversRemaining
                  ? amountApplied
                  : roundMoney(Math.min(tenderedAmount, remainingBalance));

                const changeGiven = cashCoversRemaining
                  ? roundMoney(Math.max(0, tenderedAmount - roundedCashDue))
                  : 0;

                const updatedLines = mergeCashPaymentLine(paymentLines, {
                  amountApplied: appliedCashAmount,
                  amountTendered: tenderedAmount,
                  changeGiven,
                }).map((line) =>
                  line.method === "Cash"
                    ? {
                        ...line,
                        cashRounding: roundMoney(
                          Number(line.cashRounding || 0) +
                            (cashCoversRemaining ? roundingAdjustment : 0),
                        ),
                      }
                    : line,
                );

                setPaymentLines(updatedLines);

                const updatedApplied = roundMoney(
                  updatedLines.reduce(
                    (sum, line) => sum + Number(line.amountApplied || 0),
                    0,
                  ),
                );

                setCashOpen(false);
                setPaymentOpen(false);
                setCashInput("");

                if (roundMoney(updatedApplied) >= roundMoney(total)) {
                  saveTransaction(updatedLines);
                } else {
                  setCashReceived(
                    roundMoney(
                      updatedLines
                        .filter((line) => line.method === "Cash")
                        .reduce(
                          (sum, line) => sum + Number(line.amountTendered || 0),
                          0,
                        ),
                    ),
                  );
                }
              }}
              className="mt-5 w-full rounded-xl bg-emerald-600 py-5 text-xl font-bold hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-30"
            >
              {remainingBalance <= 0
                ? "Complete Cash Payment"
                : cashReceived >= roundMoney(roundCash(remainingBalance))
                  ? `Complete Cash Payment · Return $${Math.max(
                      0,
                      cashReceived - roundMoney(roundCash(remainingBalance)),
                    ).toFixed(2)}`
                  : `Apply $${cashReceived.toFixed(
                      2,
                    )} Cash · Remaining $${Math.max(
                      0,
                      remainingBalance - cashReceived,
                    ).toFixed(2)}`}
            </button>
          </div>
        </div>
      )}

      {/* CREDIT PAYMENT MODAL */}
      {paymentOpen && creditOpen && !paymentComplete && (
        <div className="modal">
          <div className="panel w-[620px]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-bold uppercase tracking-wide text-blue-400">
                  Credit Card
                </div>

                <h2 className="mt-1 text-3xl font-bold">
                  Confirm Credit Payment
                </h2>

                <p className="mt-2 text-sm text-slate-400">
                  Review the surcharge and final amount before charging the
                  card.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedTender("");
                  setCreditOpen(false);
                  setPaymentOpen(false);
                }}
                className="rounded-xl border border-slate-700 bg-[#132943] p-3 hover:border-red-500"
                aria-label="Close credit payment"
              >
                <X size={22} />
              </button>
            </div>

            <div className="mt-7 rounded-2xl border border-slate-700 bg-[#091827] p-5">
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-400">Remaining Balance</span>
                <b className="text-xl tabular-nums">
                  ${creditPaymentAmount.toFixed(2)}
                </b>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800 py-3">
                <div>
                  <div className="text-slate-300">Credit Card Surcharge</div>

                  <div className="mt-1 text-xs text-slate-500">
                    {(creditSurchargeRate * 100).toFixed(2)}% of credit portion
                  </div>
                </div>

                <b className="text-xl text-amber-300 tabular-nums">
                  ${creditSurcharge.toFixed(2)}
                </b>
              </div>

              <div className="flex items-center justify-between border-t border-slate-600 pt-5">
                <span className="text-2xl font-bold">Total to Charge</span>

                <b className="text-4xl text-emerald-300 tabular-nums">
                  ${creditTotal.toFixed(2)}
                </b>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-blue-900 bg-blue-950/30 p-4 text-sm text-blue-200">
              Confirm that the customer has been informed of the credit-card
              surcharge before completing the payment.
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setCreditOpen(false);
                  setPaymentOpen(false);
                }}
                className="rounded-xl border border-slate-600 bg-[#132943] py-4 font-bold hover:border-blue-500"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isCheckoutLocked()) return;
                  if (creditPaymentAmount <= 0) return;

                  const creditLine = createPaymentLine({
                    method: "Credit",
                    amountApplied: creditPaymentAmount,
                    amountTendered: creditTotal,
                    surchargeRate: creditSurchargeRate,
                    surchargeAmount: creditSurcharge,
                  });

                  const updatedLines = [...paymentLines, creditLine];

                  setPaymentLines(updatedLines);

                  saveTransaction(updatedLines);

                  setCreditOpen(false);
                  setCashOpen(false);
                  setPaymentOpen(false);
                }}
                className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-4 text-lg font-bold hover:bg-blue-500"
              >
                <CreditCard size={22} />
                Charge ${creditTotal.toFixed(2)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENT COMPLETE MODAL */}
      {paymentComplete && (
        <div className="modal">
          <div className="panel w-[480px] text-center">
            <CheckCircle2 className="mx-auto text-emerald-400" size={68} />

            <h2 className="mt-3 text-3xl font-bold">Payment Approved</h2>

            <div className="mt-2 text-slate-400">
              {selectedPaymentMethod} payment completed successfully.
            </div>

            {selectedPaymentMethod === "Cash" && (
              <div className="mt-4 rounded-xl border border-emerald-900 bg-emerald-950/30 p-4">
                <div className="text-sm text-emerald-400">Change to Return</div>

                <div className="mt-1 text-4xl font-bold text-emerald-300 tabular-nums">
                  ${change.toFixed(2)}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setCancelTransactionOpen(false);
                setCart([]);
                setPaymentComplete(false);
                setPaymentOpen(false);
                setCreditOpen(false);
                setCashOpen(false);
                setCashReceived(0);
                setCashInput("");
                setSelectedTender("");
                setSelectedPaymentMethod("");
                resetPaymentFlow();
              }}
              className="mt-5 w-full rounded-xl bg-blue-600 py-4 font-bold hover:bg-blue-500"
            >
              New Sale
            </button>
          </div>
        </div>
      )}

      {/* CANCEL TRANSACTION MODEL*/}
      {cancelTransactionOpen && (
        <div className="modal">
          <div className="panel w-[480px]">
            <div className="text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-red-950/50 text-3xl">
                !
              </div>

              <h2 className="mt-4 text-3xl font-bold">Cancel Transaction?</h2>

              <p className="mt-3 text-slate-400">
                This will remove all items and clear the current payment
                progress.
              </p>

              {paymentLines.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-800 bg-amber-950/20 p-4 text-left">
                  <div className="font-bold text-amber-300">
                    Payment activity exists
                  </div>

                  <div className="mt-1 text-sm text-slate-400">
                    This transaction already has payment activity. The current
                    sandbox will clear those payment lines when the transaction
                    is cancelled.
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  /*
        Close the confirmation only.
        Do not change the cart or payments.
      */
                  setCancelTransactionOpen(false);
                }}
                className="rounded-xl border border-slate-600 bg-[#132943] py-4 font-bold hover:border-blue-500"
              >
                Keep Transaction
              </button>

              <button
                type="button"
                onClick={() => {
                  /*
        Clear the current sale only after confirmation.
      */
                  if (checkoutInProgress.current || pendingSaleId.current) {
                    setCancelTransactionOpen(false);
                    setCheckoutError(
                      "This sale has a pending inventory reference. " +
                        "Do not cancel or change the cart until its status is resolved.",
                    );
                    return;
                  }

                  setCart([]);
                  setSearch("");
                  setLotteryAction(null);
                  setCustomAmount("");
                  setAgeProduct(null);

                  setCheckoutError("");
                  resetPaymentFlow();

                  setCancelTransactionOpen(false);
                }}
                className="rounded-xl bg-red-700 py-4 font-bold hover:bg-red-600"
              >
                Yes, Cancel Transaction
              </button>
            </div>
          </div>
        </div>
      )}

      <style>
        {`
        .control-card {
          min-height: 190px;
          border-width: 1px;
          background: #10233a;
          border-radius: 20px;
          padding: 22px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 12px;
          text-align: left;
        }

        .control-card b {
          font-size: 20px;
        }

        .control-card span {
          color: #94a3b8;
        }

        .metric {
          background: #132943;
          border: 1px solid #334155;
          border-radius: 16px;
          padding: 18px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .metric span {
          color: #94a3b8;
          font-size: 14px;
        }

        .metric b {
          font-size: 26px;
          font-variant-numeric: tabular-nums;
        }

        .report-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          border-bottom: 1px solid #1e293b;
          padding: 12px 0;
        }

        .report-row span {
          color: #cbd5e1;
        }

        .report-row b {
          margin-left: auto;
          text-align: right;
          font-variant-numeric: tabular-nums;
        }

        .product-card {
          min-height: 135px;
          border: 1px solid #334155;
          background: #10233a;
          border-radius: 16px;
          padding: 12px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
        }

        .product-card small {
          color: #94a3b8;
        }

        .modal {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.76);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 50;
          padding: 20px;
        }

        .panel {
          max-height: 94vh;
          overflow-y: auto;
          background: #0c1c30;
          border: 1px solid #1d4ed8;
          border-radius: 24px;
          padding: 28px;
        }
      `}
      </style>
    </POSPage>
  );
}
