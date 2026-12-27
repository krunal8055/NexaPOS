import {
  History,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Wifi,
} from "lucide-react";

export default function POSPage({
  storeName,
  registerName,
  offline,
  onToggleOffline,
  onRegisterControl,
  onTransactionHistory,
  productsLoading,
  productsError,

  unavailableCartItems = [],

  cart,
  subtotal,
  tax,
  total,

  paymentLines,
  totalAmountApplied,
  remainingBalance,
  totalPaymentSurcharges,
  totalAmountTendered,
  isSaleFullyPaid,

  search,
  onSearchChange,

  categories,
  category,
  onCategoryChange,

  visibleProducts,
  lotteryActions,

  onAddProduct,
  onSelectLotteryAction,
  onChangeQuantity,
  onRemoveItem,

  onQuickCash,
  onExactCash,
  onCompleteQuickCash,
  onResetQuickCash,

  onCashPayment,
  onDebitPayment,
  onCreditPayment,
  onGiftCardPayment,
  onCashPayout,
  onCancelTransaction,

  cashReceived,
  cashTotal,
  change,

  selectedTender,
  creditSurcharge,
  creditTotal,

  children,
}) {
  const roundedCashBalance =
    Math.round(Math.round(Number(remainingBalance || 0) * 100) / 5) * 0.05;

  const cashStillDue = Math.max(0, Number(roundedCashBalance.toFixed(2)));

  const hasUnavailableItems = unavailableCartItems.length > 0;

  const hasSale =
    Array.isArray(cart) &&
    cart.length > 0 &&
    Number(total) > 0 &&
    !hasUnavailableItems &&
    !productsLoading &&
    !productsError;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#071525] text-white">
      {/* POS HEADER */}
      <header className="flex h-[72px] shrink-0 items-center gap-5 border-b border-slate-800 bg-[#0a1a2d] px-5">
        <ShoppingCart className="text-blue-500" size={34} />

        <div>
          <b className="text-2xl">NexaPOS</b>

          <div className="text-xs text-slate-400">{storeName}</div>
        </div>

        <button
          type="button"
          onClick={onRegisterControl}
          className="ml-4 rounded-lg border border-slate-700 px-3 py-2 hover:border-blue-500"
        >
          Register Control
        </button>

        <button
          type="button"
          onClick={onTransactionHistory}
          className="flex items-center gap-2 rounded-lg border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-cyan-300 hover:border-cyan-500"
        >
          <History size={18} />
          Transaction History
        </button>

        <div className="flex-1" />

        <button
          type="button"
          onClick={onToggleOffline}
          className={`rounded-xl border px-4 py-2 ${
            offline
              ? "border-amber-800 text-amber-300"
              : "border-emerald-800 text-emerald-300"
          }`}
        >
          <Wifi className="mr-2 inline" size={18} />

          {offline ? "Offline" : "Online"}
        </button>

        <div>{registerName} · Alex</div>
      </header>

      {/* MAIN POS WORKSPACE */}
      <main className="flex min-h-0 flex-1">
        {/* CURRENT SALE */}
        <section className="flex w-[36%] min-w-[420px] flex-col border-r border-slate-800 bg-[#0a1829] p-4">
          <h2 className="mb-3 text-2xl font-bold">Current Sale</h2>

          {unavailableCartItems.length > 0 && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-700 bg-red-950/30 p-4"
            >
              <div className="font-bold text-red-300">Product Unavailable</div>

              <p className="mt-2 text-sm text-red-200">
                One or more items in this transaction are no longer active.
                Review the cart before completing payment.
              </p>

              <ul className="mt-3 list-inside list-disc text-sm text-amber-300">
                {unavailableCartItems.map((item) => (
                  <li key={item.id}>{item.name}</li>
                ))}
              </ul>
            </div>
          )}

          {/* CART */}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {cart.length === 0 && (
              <div className="grid h-full place-items-center text-slate-500">
                Select an item to begin
              </div>
            )}

            {cart.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-700 bg-[#10233a] p-3"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{item.icon}</span>

                  <div className="min-w-0 flex-1">
                    <b className="block truncate">{item.name}</b>

                    <div className="text-xs text-slate-400">
                      ${Math.abs(item.price).toFixed(2)} each
                    </div>
                  </div>

                  <div className="flex items-center rounded-lg border border-slate-700">
                    <button
                      type="button"
                      onClick={() => onChangeQuantity(item.id, -1)}
                      className="p-2"
                      aria-label={`Decrease ${item.name} quantity`}
                    >
                      <Minus size={16} />
                    </button>

                    <b className="min-w-[24px] text-center">{item.qty}</b>

                    <button
                      type="button"
                      onClick={() => onChangeQuantity(item.id, 1)}
                      className="p-2"
                      aria-label={`Increase ${item.name} quantity`}
                    >
                      <Plus size={16} />
                    </button>
                  </div>

                  <b className="min-w-[80px] text-right tabular-nums">
                    {item.price < 0 ? "-" : ""}$
                    {Math.abs(item.price * item.qty).toFixed(2)}
                  </b>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 size={18} className="text-red-400" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* SALE TOTALS */}
          <div className="mt-3 shrink-0 border-t border-slate-700 pt-3">
            <div className="flex justify-between">
              <span>Subtotal</span>

              <b className="tabular-nums">${subtotal.toFixed(2)}</b>
            </div>

            <div className="flex justify-between">
              <span>HST</span>

              <b className="tabular-nums">${tax.toFixed(2)}</b>
            </div>

            <div className="mt-2 flex justify-between text-3xl">
              <b>{selectedTender === "Cash" ? "Cash Total" : "Total"}</b>

              <b className="tabular-nums">
                $
                {selectedTender === "Cash"
                  ? cashTotal.toFixed(2)
                  : total.toFixed(2)}
              </b>
            </div>

            {/* SPLIT-TENDER PAYMENTS */}
            {paymentLines.length > 0 && (
              <div className="mt-4 rounded-2xl border border-slate-700 bg-[#091827] p-4">
                <div className="text-sm font-bold uppercase tracking-wide text-cyan-400">
                  Payments Applied
                </div>

                <div className="mt-3 space-y-3">
                  {paymentLines.map((paymentLine) => (
                    <div
                      key={paymentLine.id}
                      className="border-b border-slate-800 pb-3 last:border-b-0 last:pb-0"
                    >
                      <div className="flex justify-between gap-4">
                        <span className="font-semibold text-slate-300">
                          {paymentLine.method}
                        </span>

                        <b className="tabular-nums">
                          ${Number(paymentLine.amountApplied || 0).toFixed(2)}
                        </b>
                      </div>

                      {paymentLine.method === "Cash" && (
                        <div className="mt-1 flex justify-between text-xs text-slate-500">
                          <span>Cash tendered</span>

                          <span>
                            $
                            {Number(paymentLine.amountTendered || 0).toFixed(2)}
                          </span>
                        </div>
                      )}

                      {paymentLine.method === "Cash" &&
                        Number(paymentLine.changeGiven || 0) > 0 && (
                          <div className="mt-1 flex justify-between text-xs text-emerald-300">
                            <span>Change</span>

                            <span>
                              ${Number(paymentLine.changeGiven || 0).toFixed(2)}
                            </span>
                          </div>
                        )}

                      {paymentLine.method === "Credit" &&
                        Number(paymentLine.surchargeAmount || 0) > 0 && (
                          <>
                            <div className="mt-1 flex justify-between text-xs text-amber-300">
                              <span>Credit surcharge</span>

                              <span>
                                $
                                {Number(
                                  paymentLine.surchargeAmount || 0,
                                ).toFixed(2)}
                              </span>
                            </div>

                            <div className="mt-1 flex justify-between text-xs text-slate-500">
                              <span>Card charged</span>

                              <span>
                                $
                                {Number(
                                  paymentLine.amountTendered || 0,
                                ).toFixed(2)}
                              </span>
                            </div>
                          </>
                        )}
                    </div>
                  ))}

                  <div className="flex justify-between border-t border-slate-700 pt-3">
                    <span className="font-bold">Total Applied</span>

                    <b className="tabular-nums">
                      ${Number(totalAmountApplied || 0).toFixed(2)}
                    </b>
                  </div>

                  <div className="flex justify-between">
                    <span className="font-bold">Remaining Balance</span>

                    <b
                      className={`text-xl tabular-nums ${
                        remainingBalance <= 0.001
                          ? "text-emerald-300"
                          : "text-amber-300"
                      }`}
                    >
                      ${Number(remainingBalance || 0).toFixed(2)}
                    </b>
                  </div>

                  {Number(totalPaymentSurcharges || 0) > 0 && (
                    <div className="flex justify-between text-sm text-amber-300">
                      <span>Total Surcharges</span>

                      <b className="tabular-nums">
                        ${Number(totalPaymentSurcharges || 0).toFixed(2)}
                      </b>
                    </div>
                  )}
                </div>
              </div>
            )}

            {cart.length > 0 && (
              <button
                type="button"
                onClick={onCancelTransaction}
                className="mt-4 w-full rounded-xl border border-red-800 bg-red-950/20 py-3 font-bold text-red-300 transition hover:bg-red-950/50"
              >
                Cancel Transaction
              </button>
            )}
          </div>
        </section>

        {/* PRODUCTS AND PAYMENT */}
        <section className="flex min-w-0 flex-1 flex-col p-4">
          {/* SEARCH */}
          <div className="relative mb-3 shrink-0">
            <Search className="absolute left-4 top-3.5 text-slate-400" />

            <input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              className="w-full rounded-xl border border-slate-600 bg-[#10233a] py-3 pl-12 pr-4 outline-none focus:border-blue-500"
              placeholder="Scan barcode or search..."
            />
          </div>

          {/* CATEGORIES */}
          <div className="mb-3 grid shrink-0 grid-cols-8 gap-2">
            {categories.map((categoryName) => (
              <button
                key={categoryName}
                type="button"
                onClick={() => onCategoryChange(categoryName)}
                className={`rounded-xl border py-3 ${
                  category === categoryName
                    ? "border-blue-500 bg-blue-600"
                    : "border-slate-700 bg-[#10233a]"
                }`}
              >
                {categoryName}
              </button>
            ))}
          </div>

          {productsError && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-red-800 bg-red-950/20 p-3 text-sm text-red-300"
            >
              {productsError}
              <span className="block mt-1">
                New sales are unavailable until the catalog reconnects.
              </span>
            </div>
          )}

          {/* PRODUCTS OR LOTTERY */}
          <div className="grid min-h-0 flex-1 content-start grid-cols-4 gap-3 overflow-y-auto xl:grid-cols-5">
            {category === "Lottery"
              ? lotteryActions.map((action) => (
                  <button
                    key={action.type}
                    type="button"
                    onClick={() => onSelectLotteryAction(action)}
                    className="product-card"
                  >
                    <span className="text-4xl">{action.icon}</span>

                    <b>{action.name}</b>

                    <small>Enter amount</small>
                  </button>
                ))
              : visibleProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => onAddProduct(product)}
                    className="product-card"
                  >
                    <span className="text-4xl">{product.icon}</span>

                    <b>{product.name}</b>

                    <strong>${product.price.toFixed(2)}</strong>
                  </button>
                ))}
          </div>

          {/* PAYMENT AREA */}
          {total < 0 ? (
            <button
              type="button"
              disabled={!cart.length}
              onClick={onCashPayout}
              className="mt-3 shrink-0 rounded-xl bg-purple-700 py-5 text-xl font-bold hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-30"
            >
              Pay Customer ${Math.abs(total).toFixed(2)} Cash
            </button>
          ) : (
            <div className="mt-3 shrink-0 border-t border-slate-700 pt-3">
              {/* QUICK CASH */}
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Quick Cash
              </div>

              <div className="grid grid-cols-5 gap-2">
                {[5, 10, 20, 50, 100].map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    disabled={!hasSale}
                    onClick={() => onQuickCash(amount)}
                    className="rounded-xl border border-slate-600 bg-[#132943] py-3 text-lg font-bold transition hover:border-emerald-500 hover:bg-[#193552] disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    ${amount}
                  </button>
                ))}
              </div>

              {/* PAYMENT METHODS */}
              <div className="mb-2 mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Payment
              </div>

              <div className="grid grid-cols-5 gap-2">
                <button
                  type="button"
                  disabled={!hasSale}
                  onClick={onCashPayment}
                  className="min-h-[68px] rounded-xl border border-emerald-700 bg-emerald-950/30 px-3 py-2 font-bold text-emerald-300 hover:bg-emerald-900/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <div>Cash</div>

                  <div className="mt-1 text-xs font-normal text-slate-400">
                    Enter amount
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!hasSale}
                  onClick={onExactCash}
                  className="min-h-[68px] rounded-xl border border-teal-700 bg-teal-950/30 px-3 py-2 font-bold text-teal-300 hover:bg-teal-900/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <div>Exact</div>

                  <div className="mt-1 text-xs font-normal text-slate-400">
                    ${cashStillDue.toFixed(2)}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!hasSale}
                  onClick={onDebitPayment}
                  className="min-h-[68px] rounded-xl border border-blue-700 bg-blue-950/30 px-3 py-2 font-bold text-blue-300 hover:bg-blue-900/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <div>Debit</div>

                  <div className="mt-1 text-xs font-normal text-slate-400">
                    ${remainingBalance.toFixed(2)}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!hasSale}
                  onClick={onCreditPayment}
                  className="min-h-[68px] rounded-xl border border-amber-700 bg-amber-950/30 px-3 py-2 font-bold text-amber-300 hover:bg-amber-900/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <div>Credit</div>

                  <div className="mt-1 text-xs font-normal text-slate-400">
                    + surcharge
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!hasSale}
                  onClick={onGiftCardPayment}
                  className="min-h-[68px] rounded-xl border border-purple-700 bg-purple-950/30 px-3 py-2 font-bold text-purple-300 hover:bg-purple-900/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <div>Gift Card</div>

                  <div className="mt-1 text-xs font-normal text-slate-400">
                    Process card
                  </div>
                </button>
              </div>

              {/* QUICK CASH COMPLETE */}
              {selectedTender === "Cash" && cashReceived > 0 && (
                <button
                  type="button"
                  disabled={
                    !isSaleFullyPaid ||
                    hasUnavailableItems ||
                    productsLoading ||
                    Boolean(productsError)
                  }
                  onClick={onCompleteQuickCash}
                  className="mt-3 w-full rounded-xl bg-emerald-600 py-3 text-lg font-bold hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isSaleFullyPaid
                    ? "Complete Sale"
                    : `Remaining Balance $${remainingBalance.toFixed(2)}`}
                </button>
              )}
            </div>
          )}
        </section>
      </main>

      {/* MODALS SUPPLIED BY APP.JSX */}
      {children}
    </div>
  );
}
