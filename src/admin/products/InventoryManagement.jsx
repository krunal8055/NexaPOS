import { useEffect, useState } from "react";
import {
  Boxes,
  RefreshCw,
  Plus,
  ArrowDownToLine,
  History,
  X,
} from "lucide-react";

const API_URL = "http://localhost:3001";

export default function InventoryManagement() {
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [movementType, setMovementType] = useState("RECEIVE");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const loadInventory = async () => {
    try {
      setLoading(true);
      setError("");

      const [inventoryResponse, movementsResponse] = await Promise.all([
        fetch(`${API_URL}/api/inventory`),
        fetch(`${API_URL}/api/inventory/movements`),
      ]);

      if (!inventoryResponse.ok || !movementsResponse.ok) {
        throw new Error("Unable to load inventory.");
      }

      const [inventoryData, movementData] = await Promise.all([
        inventoryResponse.json(),
        movementsResponse.json(),
      ]);

      if (!Array.isArray(inventoryData) || !Array.isArray(movementData)) {
        throw new Error("Invalid inventory response.");
      }

      setProducts(inventoryData);
      setMovements(movementData);
    } catch (err) {
      console.error(err);
      setError("Could not load inventory from PostgreSQL.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, []);

  const openMovementForm = (product, type) => {
    setSelectedProduct(product);
    setMovementType(type);
    setQuantity("");
    setReason("");
    setFormError("");
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;
    setShowForm(false);
    setSelectedProduct(null);
  };

  const saveMovement = async (event) => {
    event.preventDefault();

    if (saving || !selectedProduct) return;

    const parsedQuantity = Number(quantity);

    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity === 0 ||
      Math.abs(parsedQuantity) > 1000000
    ) {
      setFormError("Enter a valid non-zero whole-number quantity.");
      return;
    }

    if (movementType === "RECEIVE" && parsedQuantity < 0) {
      setFormError("Received quantity must be positive.");
      return;
    }

    try {
      setSaving(true);
      setFormError("");

      const response = await fetch(`${API_URL}/api/inventory/adjust`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          productId: selectedProduct.id,
          type: movementType,
          quantity: parsedQuantity,
          reason: reason.trim() || null,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "Unable to update inventory.");
      }

      setShowForm(false);
      setSelectedProduct(null);
      await loadInventory();
    } catch (err) {
      console.error(err);
      setFormError(err.message || "Unable to update inventory.");
    } finally {
      setSaving(false);
    }
  };

  const lowStockProducts = products.filter(
    (product) => product.stockQuantity <= product.reorderLevel,
  );

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">Inventory Management</h3>
          <p className="mt-1 text-sm text-slate-400">
            Track stock quantities, receive inventory, and review adjustments.
          </p>
        </div>

        <button
          type="button"
          onClick={loadInventory}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-slate-600 bg-[#132943] px-4 py-3 font-semibold hover:border-blue-500 disabled:opacity-40"
        >
          <RefreshCw size={18} />
          Refresh
        </button>
      </div>

      {/* SUMMARY */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-700 bg-[#10233a] p-5">
          <div className="text-sm text-slate-400">Tracked Products</div>
          <div className="mt-2 text-3xl font-bold">{products.length}</div>
        </div>

        <div className="rounded-2xl border border-slate-700 bg-[#10233a] p-5">
          <div className="text-sm text-slate-400">Total Units in Stock</div>
          <div className="mt-2 text-3xl font-bold">
            {products.reduce((sum, product) => sum + product.stockQuantity, 0)}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-800 bg-amber-950/20 p-5">
          <div className="text-sm text-amber-300">Low Stock Products</div>
          <div className="mt-2 text-3xl font-bold text-amber-300">
            {lowStockProducts.length}
          </div>
        </div>
      </div>

      {/* INVENTORY TABLE */}
      <div className="overflow-x-auto rounded-2xl border border-slate-700 bg-[#091827]">
        <table className="w-full text-left">
          <thead className="bg-[#132943] text-sm uppercase text-slate-300">
            <tr>
              <th className="px-5 py-4">Product</th>
              <th className="px-5 py-4">Department</th>
              <th className="px-5 py-4">Stock</th>
              <th className="px-5 py-4">Reorder Level</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan="6"
                  className="px-5 py-12 text-center text-slate-400"
                >
                  Loading inventory...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td
                  colSpan="6"
                  className="px-5 py-12 text-center text-slate-500"
                >
                  <Boxes size={38} className="mx-auto mb-3" />
                  No inventory-tracked products found.
                </td>
              </tr>
            ) : (
              products.map((product) => {
                const lowStock = product.stockQuantity <= product.reorderLevel;

                return (
                  <tr
                    key={product.id}
                    className="border-t border-slate-800 hover:bg-[#10233a]"
                  >
                    <td className="px-5 py-4 font-semibold">{product.name}</td>

                    <td className="px-5 py-4 text-slate-300">
                      {product.department?.name || "Not Assigned"}
                    </td>

                    <td className="px-5 py-4 font-bold tabular-nums">
                      {product.stockQuantity}
                    </td>

                    <td className="px-5 py-4 tabular-nums">
                      {product.reorderLevel}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          lowStock
                            ? "bg-amber-950/40 text-amber-300"
                            : "bg-emerald-950/40 text-emerald-300"
                        }`}
                      >
                        {lowStock ? "Low Stock" : "In Stock"}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openMovementForm(product, "RECEIVE")}
                          className="flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-950/30 px-3 py-2 text-sm font-semibold text-emerald-300 hover:bg-emerald-900/40"
                        >
                          <ArrowDownToLine size={15} />
                          Receive
                        </button>

                        <button
                          type="button"
                          onClick={() => openMovementForm(product, "ADJUST")}
                          className="flex items-center gap-1 rounded-lg border border-blue-700 bg-blue-950/30 px-3 py-2 text-sm font-semibold text-blue-300 hover:bg-blue-900/40"
                        >
                          <Plus size={15} />
                          Adjust
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* MOVEMENT HISTORY */}
      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#091827]">
        <div className="flex items-center gap-2 border-b border-slate-700 p-5">
          <History size={20} className="text-blue-400" />
          <h4 className="text-xl font-bold">Inventory Movement History</h4>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-[#132943] text-sm uppercase text-slate-300">
              <tr>
                <th className="px-5 py-4">Date</th>
                <th className="px-5 py-4">Product</th>
                <th className="px-5 py-4">Type</th>
                <th className="px-5 py-4">Change</th>
                <th className="px-5 py-4">Previous</th>
                <th className="px-5 py-4">New Stock</th>
                <th className="px-5 py-4">Reason</th>
              </tr>
            </thead>

            <tbody>
              {movements.length === 0 ? (
                <tr>
                  <td
                    colSpan="7"
                    className="px-5 py-10 text-center text-slate-500"
                  >
                    No inventory movements recorded yet.
                  </td>
                </tr>
              ) : (
                movements.map((movement) => (
                  <tr key={movement.id} className="border-t border-slate-800">
                    <td className="px-5 py-4 text-sm text-slate-300">
                      {new Date(movement.createdAt).toLocaleString()}
                    </td>

                    <td className="px-5 py-4 font-semibold">
                      {movement.product?.name || "Unknown Product"}
                    </td>

                    <td className="px-5 py-4">{movement.type}</td>

                    <td
                      className={`px-5 py-4 font-bold ${
                        movement.quantity > 0
                          ? "text-emerald-300"
                          : "text-red-300"
                      }`}
                    >
                      {movement.quantity > 0 ? "+" : ""}
                      {movement.quantity}
                    </td>

                    <td className="px-5 py-4">{movement.previousQuantity}</td>

                    <td className="px-5 py-4 font-bold">
                      {movement.newQuantity}
                    </td>

                    <td className="px-5 py-4 text-slate-300">
                      {movement.reason || "Not specified"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* RECEIVE / ADJUST MODAL */}
      {showForm && selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="inventory-form-title"
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#10233a] p-6 shadow-2xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <h3 id="inventory-form-title" className="text-2xl font-bold">
                {movementType === "RECEIVE"
                  ? "Receive Inventory"
                  : "Adjust Inventory"}
              </h3>

              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close inventory form"
                className="text-slate-400 hover:text-white disabled:opacity-40"
              >
                <X size={24} />
              </button>
            </div>

            <form onSubmit={saveMovement} className="space-y-5">
              <div className="rounded-xl border border-slate-700 bg-[#091827] p-4">
                <div className="font-bold">{selectedProduct.name}</div>
                <div className="mt-1 text-sm text-slate-400">
                  Current Stock: {selectedProduct.stockQuantity}
                </div>
              </div>

              <div>
                <label
                  htmlFor="inventory-quantity"
                  className="mb-2 block text-sm font-semibold"
                >
                  {movementType === "RECEIVE"
                    ? "Quantity Received *"
                    : "Quantity Change (+/-) *"}
                </label>

                <input
                  id="inventory-quantity"
                  type="number"
                  step="1"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder={
                    movementType === "RECEIVE"
                      ? "Example: 24"
                      : "Example: -2 or 5"
                  }
                />
              </div>

              <div>
                <label
                  htmlFor="inventory-reason"
                  className="mb-2 block text-sm font-semibold"
                >
                  Reason
                </label>

                <textarea
                  id="inventory-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={3}
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder="Example: Supplier delivery or damaged stock"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-800 bg-red-950/20 p-3 text-sm text-red-300"
                >
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-xl border border-slate-600 px-5 py-3 font-semibold hover:bg-slate-800 disabled:opacity-40"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-5 py-3 font-bold hover:bg-blue-500 disabled:opacity-40"
                >
                  {saving ? "Saving..." : "Save Inventory"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
