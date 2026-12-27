import { useEffect, useState } from "react";
import { Building2, RefreshCw, Plus, Pencil, X } from "lucide-react";

const API_URL = "http://localhost:3001";

const emptyForm = {
  name: "",
  code: "",
  active: true,
};

export default function DepartmentManagement() {
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const loadDepartments = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        `${API_URL}/api/departments?includeInactive=true`,
      );

      if (!response.ok) {
        throw new Error("Unable to load departments.");
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("Invalid department response.");
      }

      setDepartments(data);
    } catch (err) {
      console.error(err);
      setError("Could not load departments from PostgreSQL.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDepartments();
  }, []);

  const openAddForm = () => {
    setEditingDepartment(null);
    setForm({ ...emptyForm });
    setFormError("");
    setShowForm(true);
  };

  const openEditForm = (department) => {
    setEditingDepartment(department);

    setForm({
      name: department.name || "",
      code: department.code || "",
      active: department.active !== false,
    });

    setFormError("");
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;

    setShowForm(false);
    setEditingDepartment(null);
    setFormError("");
  };

  const saveDepartment = async (event) => {
    event.preventDefault();

    if (saving) return;

    const name = form.name.trim();
    const code = form.code.trim().toUpperCase();

    if (!name) {
      setFormError("Department name is required.");
      return;
    }

    try {
      setSaving(true);
      setFormError("");

      const isEditing = Boolean(editingDepartment);

      const url = isEditing
        ? `${API_URL}/api/departments/${editingDepartment.id}`
        : `${API_URL}/api/departments`;

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          code: code || null,
          active: form.active,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(data.message || "Unable to save department.");
      }

      await loadDepartments();

      setShowForm(false);
      setEditingDepartment(null);
      setForm({ ...emptyForm });
    } catch (err) {
      console.error(err);
      setFormError(err.message || "Unable to save department.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">Department Management</h3>

          <p className="mt-1 text-sm text-slate-400">
            Manage departments used to organize products and sales reports.
          </p>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={loadDepartments}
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
            Add Department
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

      {/* DEPARTMENT TABLE */}
      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#091827]">
        <table className="w-full text-left">
          <thead className="bg-[#132943] text-sm uppercase text-slate-300">
            <tr>
              <th className="px-5 py-4">Department</th>
              <th className="px-5 py-4">Code</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Action</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan="4"
                  className="px-5 py-12 text-center text-slate-400"
                >
                  Loading departments...
                </td>
              </tr>
            ) : departments.length === 0 ? (
              <tr>
                <td
                  colSpan="4"
                  className="px-5 py-12 text-center text-slate-500"
                >
                  <Building2 size={38} className="mx-auto mb-3" />
                  No departments found.
                </td>
              </tr>
            ) : (
              departments.map((department) => (
                <tr
                  key={department.id}
                  className="border-t border-slate-800 hover:bg-[#10233a]"
                >
                  <td className="px-5 py-4 font-semibold">{department.name}</td>

                  <td className="px-5 py-4 text-slate-300">
                    {department.code || "Not Set"}
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        department.active
                          ? "bg-emerald-950/40 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {department.active ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => openEditForm(department)}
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

      {/* ADD / EDIT DEPARTMENT MODAL */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="department-form-title"
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#10233a] p-6 shadow-2xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <h3 id="department-form-title" className="text-2xl font-bold">
                {editingDepartment ? "Edit Department" : "Add Department"}
              </h3>

              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close department form"
                className="text-slate-400 hover:text-white disabled:opacity-40"
              >
                <X size={24} />
              </button>
            </div>

            <form onSubmit={saveDepartment} className="space-y-5">
              <div>
                <label
                  htmlFor="department-name"
                  className="mb-2 block text-sm font-semibold"
                >
                  Department Name *
                </label>

                <input
                  id="department-name"
                  type="text"
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                  placeholder="Example: Frozen Foods"
                />
              </div>

              <div>
                <label
                  htmlFor="department-code"
                  className="mb-2 block text-sm font-semibold"
                >
                  Department Code
                </label>

                <input
                  id="department-code"
                  type="text"
                  value={form.code}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 uppercase outline-none focus:border-blue-500"
                  placeholder="Example: FROZEN"
                />
              </div>

              {editingDepartment && (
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

                  <span className="font-semibold">Active Department</span>
                </label>
              )}

              {editingDepartment && !form.active && (
                <p className="rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-200">
                  Deactivating a department does not automatically deactivate
                  its assigned products. Review those products before saving.
                </p>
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
                    : editingDepartment
                      ? "Save Changes"
                      : "Create Department"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
