import { useEffect, useState } from "react";
import { Save, X } from "lucide-react";

const API_URL = "http://localhost:3001";

const initialForm = {
  name: "",
  sku: "",
  barcode: "",
  departmentId: "",
  categoryId: "",
  vendorId: "",
  cost: "",
  price: "",
  deposit: "0.00",
  zeroRated: false,
  restricted: false,
  active: true,
  trackInventory: false,
};

export default function ProductForm({ product = null, onClose, onSaved }) {
  const isEditing = Boolean(product);

  const [form, setForm] = useState(() =>
    product
      ? {
          name: product.name || "",
          sku: product.sku || "",
          barcode: product.barcode || "",
          departmentId: product.departmentId || "",
          categoryId: product.categoryId || "",
          vendorId: product.vendorId || "",
          cost:
            product.cost !== null && product.cost !== undefined
              ? String(product.cost)
              : "",
          price: String(product.price ?? ""),
          deposit: String(product.deposit ?? "0.00"),
          zeroRated: Boolean(product.zeroRated),
          restricted: Boolean(product.restricted),
          active: product.active !== false,
          trackInventory: Boolean(product.trackInventory),
        }
      : initialForm,
  );
  const [departments, setDepartments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [vendors, setVendors] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadOptions() {
      try {
        const responses = await Promise.all([
          fetch(`${API_URL}/api/departments`),
          fetch(`${API_URL}/api/categories`),
          fetch(`${API_URL}/api/vendors`),
        ]);

        if (responses.some((response) => !response.ok)) {
          throw new Error("Unable to load product settings.");
        }

        const [departmentData, categoryData, vendorData] = await Promise.all(
          responses.map((response) => response.json()),
        );

        if (!cancelled) {
          setDepartments(departmentData);
          setCategories(categoryData);
          setVendors(vendorData);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadOptions();

    return () => {
      cancelled = true;
    };
  }, []);

  const update = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === "departmentId" ? { categoryId: "" } : {}),
    }));
  };

  const sellingPrice = Number(form.price);
  const purchaseCost = Number(form.cost);

  const hasValidMargin =
    form.cost !== "" &&
    form.price !== "" &&
    Number.isFinite(sellingPrice) &&
    Number.isFinite(purchaseCost) &&
    sellingPrice > 0 &&
    purchaseCost >= 0;

  const grossProfit = hasValidMargin ? sellingPrice - purchaseCost : null;

  const profitMargin = hasValidMargin
    ? ((sellingPrice - purchaseCost) / sellingPrice) * 100
    : null;

  const availableCategories = categories.filter(
    (category) => category.departmentId === form.departmentId,
  );

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (saving) return;

    setError("");

    if (!form.name.trim()) {
      setError("Item name is required.");
      return;
    }

    if (!form.departmentId) {
      setError("Please select a department.");
      return;
    }

    if (!/^\d+(\.\d{1,2})?$/.test(form.price)) {
      setError("Enter a valid selling price.");
      return;
    }

    if (form.cost !== "" && !/^\d+(\.\d{1,2})?$/.test(form.cost)) {
      setError("Enter a valid purchase cost.");
      return;
    }

    if (!/^\d+(\.\d{1,2})?$/.test(form.deposit)) {
      setError("Enter a valid bottle deposit.");
      return;
    }

    try {
      setSaving(true);

      const response = await fetch(
        isEditing
          ? `${API_URL}/api/products/${product.id}`
          : `${API_URL}/api/products`,
        {
          method: isEditing ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...form,
            name: form.name.trim(),
            sku: form.sku.trim() || null,
            barcode: form.barcode.trim() || null,
            categoryId: form.categoryId || null,
            vendorId: form.vendorId || null,
            cost: form.cost === "" ? null : form.cost,
            taxable: !form.zeroRated,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Unable to save item.");
      }

      onSaved(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 text-white outline-none focus:border-blue-500";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-blue-800 bg-[#0c1c30] p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="product-form-title" className="text-3xl font-bold">
              {isEditing ? "Edit Item" : "Add New Item"}
            </h2>

            <p className="mt-2 text-sm text-slate-400">
              Create a product in the NexaPOS catalog.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close item form"
            className="rounded-xl border border-slate-700 p-3 disabled:opacity-40"
          >
            <X size={22} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-700 bg-red-950/30 p-4 text-red-300"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-slate-400">
            Loading product settings...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-7">
            <section>
              <h3 className="mb-4 text-xl font-bold">Item Information</h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label>
                  <span>Item Name *</span>
                  <input
                    className={inputClass}
                    value={form.name}
                    maxLength={200}
                    onChange={(e) => update("name", e.target.value)}
                    placeholder="Pepsi 2L"
                    required
                  />
                </label>

                <label>
                  <span>SKU</span>
                  <input
                    className={inputClass}
                    value={form.sku}
                    onChange={(e) => update("sku", e.target.value)}
                    placeholder="Internal item code"
                  />
                </label>

                <label>
                  <span>Barcode / UPC</span>
                  <input
                    className={inputClass}
                    value={form.barcode}
                    onChange={(e) => update("barcode", e.target.value)}
                    placeholder="Scan or enter barcode"
                  />
                </label>

                <label>
                  <span>Department *</span>
                  <select
                    className={inputClass}
                    value={form.departmentId}
                    onChange={(e) => update("departmentId", e.target.value)}
                    required
                  >
                    <option value="">Select department</option>
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Category</span>
                  <select
                    className={inputClass}
                    value={form.categoryId}
                    onChange={(e) => update("categoryId", e.target.value)}
                    disabled={!form.departmentId}
                  >
                    <option value="">No category</option>
                    {availableCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Vendor</span>
                  <select
                    className={inputClass}
                    value={form.vendorId}
                    onChange={(e) => update("vendorId", e.target.value)}
                  >
                    <option value="">No vendor assigned</option>
                    {vendors.map((vendor) => (
                      <option key={vendor.id} value={vendor.id}>
                        {vendor.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section>
              <h3 className="mb-4 text-xl font-bold">Pricing & Tax</h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <label>
                  <span>Purchase Cost</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className={inputClass}
                    value={form.cost}
                    onChange={(e) => update("cost", e.target.value)}
                    placeholder="0.00"
                  />
                </label>

                <label>
                  <span>Selling Price *</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className={inputClass}
                    value={form.price}
                    onChange={(e) => update("price", e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </label>

                <label>
                  <span>Bottle Deposit</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className={inputClass}
                    value={form.deposit}
                    onChange={(e) => update("deposit", e.target.value)}
                  />
                </label>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                  <div className="text-sm text-slate-400">
                    Gross Profit Per Unit
                  </div>

                  <div
                    className={`mt-2 text-2xl font-bold ${
                      grossProfit !== null && grossProfit < 0
                        ? "text-red-300"
                        : "text-emerald-300"
                    }`}
                  >
                    {grossProfit === null
                      ? "Not Available"
                      : `$${grossProfit.toFixed(2)}`}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-700 bg-[#132943] p-4">
                  <div className="text-sm text-slate-400">
                    Gross Profit Margin
                  </div>

                  <div
                    className={`mt-2 text-2xl font-bold ${
                      profitMargin !== null && profitMargin < 0
                        ? "text-red-300"
                        : "text-blue-300"
                    }`}
                  >
                    {profitMargin === null
                      ? "Not Available"
                      : `${profitMargin.toFixed(2)}%`}
                  </div>
                </div>
              </div>

              <label className="mt-5 flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={form.zeroRated}
                  onChange={(e) => update("zeroRated", e.target.checked)}
                />
                Zero-rated item (no HST in current sandbox)
              </label>
            </section>

            <section>
              <h3 className="mb-4 text-xl font-bold">POS & Inventory</h3>

              <div className="space-y-4">
                {[
                  ["restricted", "Age-restricted item"],
                  ["active", "Active product"],
                  ["trackInventory", "Track inventory (future module)"],
                ].map(([field, label]) => (
                  <label key={field} className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={form[field]}
                      onChange={(e) => update(field, e.target.checked)}
                    />
                    {label}
                  </label>
                ))}
              </div>

              <p className="mt-4 text-sm text-amber-300">
                Inventory tracking is not operational yet. This setting only
                records the product preference.
              </p>
            </section>

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-700 pt-5">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="rounded-xl border border-slate-600 px-6 py-3 font-bold disabled:opacity-40"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving || departments.length === 0}
                className="flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 font-bold hover:bg-blue-500 disabled:opacity-40"
              >
                <Save size={19} />
                {saving ? "Saving..." : isEditing ? "Update Item" : "Save Item"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
