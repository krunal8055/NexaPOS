import { useEffect, useState } from "react";
import { Truck, RefreshCw, Plus, Pencil, X } from "lucide-react";

const API_URL = "http://localhost:3001";

const emptyForm = {
  name: "",
  email: "",
  phone: "",
  address: "",
  active: true,
};

export default function VendorManagement() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const loadVendors = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        `${API_URL}/api/vendors?includeInactive=true`,
      );

      if (!response.ok) {
        throw new Error("Unable to load vendors.");
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("Invalid vendor response.");
      }

      setVendors(data);
    } catch (err) {
      console.error(err);
      setError("Could not load vendors from PostgreSQL.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVendors();
  }, []);

  const openAddForm = () => {
    setEditingVendor(null);
    setForm({ ...emptyForm });
    setFormError("");
    setShowForm(true);
  };

  const openEditForm = (vendor) => {
    setEditingVendor(vendor);

    setForm({
      name: vendor.name || "",
      email: vendor.email || "",
      phone: vendor.phone || "",
      address: vendor.address || "",
      active: vendor.active !== false,
    });

    setFormError("");
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;

    setShowForm(false);
    setEditingVendor(null);
    setFormError("");
  };

  const saveVendor = async (event) => {
    event.preventDefault();

    if (saving) return;

    const name = form.name.trim();

    if (!name) {
      setFormError("Vendor name is required.");
      return;
    }

    try {
      setSaving(true);
      setFormError("");

      const isEditing = Boolean(editingVendor);

      const url = isEditing
        ? `${API_URL}/api/vendors/${editingVendor.id}`
        : `${API_URL}/api/vendors`;

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          active: form.active,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(data.message || "Unable to save vendor.");
      }

      await loadVendors();

      setShowForm(false);
      setEditingVendor(null);
      setForm({ ...emptyForm });
    } catch (err) {
      console.error(err);
      setFormError(err.message || "Unable to save vendor.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">Vendor Management</h3>

          <p className="mt-1 text-sm text-slate-400">
            Manage suppliers and vendor information for your products.
          </p>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={loadVendors}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-slate-600 bg-[#132943] px-4 py-3 font-semibold hover:border-blue-500 disabled:opacity-40"
          >
            <RefreshCw size={18} />
            Refresh
          </button>

          <button
            type="button"
            onClick={openAddForm}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold hover:bg-blue-500"
          >
            <Plus size={20} />
            Add Vendor
          </button>
        </div>
      </div>

      {/* ERROR */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-800 bg-red-950/20 p-4 text-red-300"
        >
          {error}
        </div>
      )}

      {/* VENDOR TABLE */}
      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#091827]">
        <table className="w-full text-left">
          <thead className="bg-[#132943] text-sm uppercase text-slate-300">
            <tr>
              <th className="px-5 py-4">Vendor</th>
              <th className="px-5 py-4">Email</th>
              <th className="px-5 py-4">Phone</th>
              <th className="px-5 py-4">Address</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Action</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan="6"
                  className="px-5 py-12 text-center text-slate-400"
                >
                  Loading vendors...
                </td>
              </tr>
            ) : vendors.length === 0 ? (
              <tr>
                <td
                  colSpan="6"
                  className="px-5 py-12 text-center text-slate-500"
                >
                  <Truck size={38} className="mx-auto mb-3" />
                  No vendors found.
                </td>
              </tr>
            ) : (
              vendors.map((vendor) => (
                <tr
                  key={vendor.id}
                  className="border-t border-slate-800 hover:bg-[#10233a]"
                >
                  <td className="px-5 py-4 font-semibold">{vendor.name}</td>

                  <td className="px-5 py-4 text-slate-300">
                    {vendor.email || "Not Set"}
                  </td>

                  <td className="px-5 py-4 text-slate-300">
                    {vendor.phone || "Not Set"}
                  </td>

                  <td className="px-5 py-4 text-slate-300">
                    {vendor.address || "Not Set"}
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        vendor.active
                          ? "bg-emerald-950/40 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {vendor.active ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => openEditForm(vendor)}
                      className="flex items-center gap-2 rounded-lg border border-blue-700 bg-blue-950/30 px-3 py-2 text-sm font-semibold text-blue-300 hover:bg-blue-900/40"
                    >
                      <Pencil size={15} />
                      Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ADD / EDIT VENDOR MODAL */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="vendor-form-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-[#10233a] p-6 shadow-2xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <h3 id="vendor-form-title" className="text-2xl font-bold">
                {editingVendor ? "Edit Vendor" : "Add Vendor"}
              </h3>

              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close vendor form"
                className="text-slate-400 hover:text-white disabled:opacity-40"
              >
                <X size={24} />
              </button>
            </div>

            <form onSubmit={saveVendor} className="space-y-5">
              <div>
                <label
                  htmlFor="vendor-name"
                  className="mb-2 block text-sm font-semibold"
                >
                  Vendor Name *
                </label>

                <input
                  id="vendor-name"
                  type="text"
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  required
                  maxLength={200}
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder="Example: Atlantic Wholesale"
                />
              </div>

              <div>
                <label
                  htmlFor="vendor-email"
                  className="mb-2 block text-sm font-semibold"
                >
                  Email
                </label>

                <input
                  id="vendor-email"
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      email: event.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder="sales@example.com"
                />
              </div>

              <div>
                <label
                  htmlFor="vendor-phone"
                  className="mb-2 block text-sm font-semibold"
                >
                  Phone
                </label>

                <input
                  id="vendor-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder="902-555-0100"
                />
              </div>

              <div>
                <label
                  htmlFor="vendor-address"
                  className="mb-2 block text-sm font-semibold"
                >
                  Address
                </label>

                <textarea
                  id="vendor-address"
                  value={form.address}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      address: event.target.value,
                    }))
                  }
                  rows={3}
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder="Vendor mailing address"
                />
              </div>

              {editingVendor && (
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-[#091827] p-4">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        active: event.target.checked,
                      }))
                    }
                    className="h-5 w-5 accent-blue-600"
                  />

                  <span className="font-semibold">Active Vendor</span>
                </label>
              )}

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
                  {saving
                    ? "Saving..."
                    : editingVendor
                      ? "Save Changes"
                      : "Create Vendor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
