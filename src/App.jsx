import React, { useEffect, useMemo, useState } from "react";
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
import { categories } from "./data/categories";
import { lotteryActions } from "./data/lotteryActions";
import { cashDenominations } from "./data/cashDenominations";
import { posSettings } from "./config/posSettings";

export default function App() {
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

  const saveTransaction = (finalPaymentLines) => {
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
    if (finalAmountApplied + 0.001 < total) {
      return;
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
      id: `TXN-${Date.now()}`,
      receiptNumber: transactions.length + 1,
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

    setPaymentLines(finalPaymentLines);
    setSelectedPaymentMethod(paymentMethod);
    setPaymentComplete(true);

    setPaymentOpen(false);
    setCashOpen(false);
    setCreditOpen(false);
  };

  const visibleProducts = products.filter(
    (p) =>
      (category === "Popular" || p.category === category) &&
      p.name.toLowerCase().includes(search.toLowerCase()),
  );
  const addProduct = (product) => {
    if (productsLoading || productsError) {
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
  const changeQty = (id, delta) =>
    setCart((current) =>
      current
        .map((item) =>
          item.id === id ? { ...item, qty: item.qty + delta } : item,
        )
        .filter((item) => item.qty > 0),
    );
  const addLottery = () => {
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

  const finalizeClosingDay = () => {
    const finalZReport = {
      id: `Z-${Date.now()}`,
      generatedAt: new Date().toISOString(),
      businessDate: new Date().toLocaleDateString("en-CA"),

      openedAt: registerOpenedAt,
      closedAt: new Date().toISOString(),

      storeId: activeStore.id,
      store: activeStore.name,

      registerId: activeRegister.id,
      register: activeRegister.name,

      cashier: "Alex",

      openingFloat: Number(openingAmount || 0),

      grossSales,
      hstCollected: totalTax,
      bottleDeposits: totalDeposits,

      transactionCount,

      cashSales,

      positiveCashRounding,
      negativeCashRounding,
      netCashRounding,

      debitSales,

      creditAppliedSales,
      creditSales,
      creditSurcharges: totalCreditSurcharges,

      giftCardSales,

      mixedTenderTransactionCount,

      lottoSales,
      lottoPayouts,
      scratchSales,
      scratchPayouts,

      expectedDrawerCash: expectedCash,
      countedDrawerCash: countedClosingCash,
      variance: closingVariance,

      denominations: {
        ...closingDraft.denominations,
      },

      closingNotes: closingDraft.notes || "",

      transactions: transactions.map((transaction) => ({
        ...transaction,
      })),
    };

    const updatedZReports = [...zReports, finalZReport];

    setZReports(updatedZReports);

    localStorage.setItem("nexapos-z-reports", JSON.stringify(updatedZReports));

    setCurrentZReport(finalZReport);

    /*
    Close the current register and business day.
  */
    setRegisterOpen(false);
    setDayClosed(true);

    localStorage.setItem("nexapos-register-open", "false");
    localStorage.removeItem("nexapos-register-opened-at");
    localStorage.removeItem("nexapos-opening-amount");

    /*
    Remove the editable closing draft.
  */
    localStorage.removeItem("nexapos-closing-draft");
    setClosingDraft(emptyClosingDraft);

    /*
    Clear active-day transactions only after the Z Report
    has captured and archived them.
  */
    setTransactions([]);
    localStorage.setItem("nexapos-transactions", JSON.stringify([]));

    setCart([]);
    resetPaymentFlow();

    setClosingAmount("");
    setOpeningAmount("200.00");

    setScreen("zcomplete");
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
            onClick={() => {
              const openedAt = new Date().toISOString();

              localStorage.setItem("nexapos-register-open", "true");
              localStorage.setItem("nexapos-register-opened-at", openedAt);
              localStorage.setItem("nexapos-opening-amount", openingAmount);

              setRegisterOpenedAt(openedAt);
              setRegisterOpen(true);
              setDayClosed(false);
              setScreen("pos");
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
                disabled={countedClosingCash <= 0}
                className="mt-5 w-full rounded-xl bg-purple-700 py-5 text-xl font-bold hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-35"
              >
                Finalize Count, Generate Z Report & Close Day
              </button>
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
                ${grossSales.toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                HST Collected
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-white">
                ${totalTax.toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700 bg-[#132943] p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                Transactions
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-white">
                {transactionCount}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 p-5">
              <div className="text-sm font-semibold uppercase tracking-wide text-emerald-400">
                Expected Drawer Cash
              </div>

              <div className="mt-2 text-3xl font-bold tabular-nums text-emerald-300">
                ${expectedCash.toFixed(2)}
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
                +${positiveCashRounding.toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Negative Cash Rounding</span>
              <b className="text-red-300">
                -${Math.abs(negativeCashRounding).toFixed(2)}
              </b>
            </div>

            <div className="report-row">
              <span>Net Cash Rounding</span>
              <b
                className={
                  netCashRounding >= 0 ? "text-emerald-300" : "text-red-300"
                }
              >
                {netCashRounding > 0 ? "+" : ""}${netCashRounding.toFixed(2)}
              </b>
            </div>
          </div>

          {/* PAYMENT BREAKDOWN */}
          <div className="rounded-2xl border border-slate-700 bg-[#091827] p-5">
            {/* CASH */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Cash Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${cashSales.toFixed(2)}
              </b>
            </div>

            {/* DEBIT */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Debit Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${debitSales.toFixed(2)}
              </b>
            </div>

            {/* CREDIT APPLIED */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Credit Applied to Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${creditAppliedSales.toFixed(2)}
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
                ${totalCreditSurcharges.toFixed(2)}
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
                ${creditSales.toFixed(2)}
              </b>
            </div>

            {/* GIFT CARD */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
              <span className="text-slate-300">Gift Card Sales</span>

              <b className="min-w-[120px] text-right tabular-nums">
                ${giftCardSales.toFixed(2)}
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
                {mixedTenderTransactionCount}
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
                  ${lottoSales.toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Lotto Payouts</span>
                <b className="min-w-[120px] text-right tabular-nums text-purple-300">
                  -${Math.abs(lottoPayouts).toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Scratch Sales</span>
                <b className="min-w-[120px] text-right tabular-nums">
                  ${scratchSales.toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 border-b border-slate-800 py-3">
                <span className="text-slate-300">Scratch Payouts</span>
                <b className="min-w-[120px] text-right tabular-nums text-purple-300">
                  -${Math.abs(scratchPayouts).toFixed(2)}
                </b>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-center gap-x-8 py-3">
                <span className="text-slate-300">Bottle Deposits</span>
                <b className="min-w-[120px] text-right tabular-nums text-teal-300">
                  ${totalDeposits.toFixed(2)}
                </b>
              </div>
            </div>
          </div>

          {/* ACTION */}

          {isZ ? (
            <button
              type="button"
              onClick={() => {
                setRegisterOpen(false);
                setDayClosed(true);

                setScreen("control");
              }}
              className="mt-8 w-full rounded-xl bg-purple-700 hover:bg-purple-600 py-5 font-bold text-xl"
            >
              Finalize Z Report and Close Day
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setScreen("control")}
              className="mt-8 w-full rounded-xl bg-blue-600 hover:bg-blue-500 py-5 font-bold text-xl"
            >
              Return Without Changes
            </button>
          )}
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
        setPaymentLines((currentLines) =>
          currentLines.filter((paymentLine) => paymentLine.method !== "Cash"),
        );

        setCashReceived(0);
        setCashInput("");
        setSelectedTender("");
      }}
      onCompleteQuickCash={() => {
        const appliedAmount = paymentLines.reduce(
          (sum, paymentLine) => sum + Number(paymentLine.amountApplied || 0),
          0,
        );

        if (roundMoney(appliedAmount) + 0.001 < total) {
          return;
        }

        saveTransaction(paymentLines);
      }}
      onCashPayment={() => {
        setSelectedTender("Cash");
        setCashReceived(0);
        setCashInput("");
        setCreditOpen(false);
        setCashOpen(true);
        setPaymentOpen(true);
      }}
      onDebitPayment={() => {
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
        setSelectedTender("Credit");
        setCashOpen(false);
        setCreditOpen(true);
        setPaymentOpen(true);
      }}
      onGiftCardPayment={() => {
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
                if (cashReceived <= 0 || remainingBalance <= 0) {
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

                if (updatedApplied + 0.001 >= total) {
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
              {cashReceived >= roundMoney(roundCash(remainingBalance))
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
                  setCart([]);
                  setSearch("");
                  setLotteryAction(null);
                  setCustomAmount("");
                  setAgeProduct(null);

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
