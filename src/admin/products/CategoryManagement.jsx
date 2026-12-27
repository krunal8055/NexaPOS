import { useEffect, useState } from "react";
import { FolderTree, RefreshCw, Plus, Pencil, X } from "lucide-react";

const API_URL = "http://localhost:3001";

const emptyForm = {
  name: "",
  departmentId: "",
  active: true,
};

export default function CategoryManagement() {
  const [categories, setCategories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const loadData = async () => {
    try {
      setLoading(true);
      setError("");

      const [categoriesResponse, departmentsResponse] = await Promise.all([
        fetch(`${API_URL}/api/categories?includeInactive=true`),
        fetch(`${API_URL}/api/departments`),
      ]);

      if (!categoriesResponse.ok || !departmentsResponse.ok) {
        throw new Error("Unable to load category data.");
      }

      const [categoryData, departmentData] = await Promise.all([
        categoriesResponse.json(),
        departmentsResponse.json(),
      ]);

      if (!Array.isArray(categoryData) || !Array.isArray(departmentData)) {
        throw new Error("Invalid category data received.");
      }

      setCategories(categoryData);
      setDepartments(departmentData);
    } catch (err) {
      console.error(err);
      setError("Could not load categories or departments from PostgreSQL.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openAddForm = () => {
    setEditingCategory(null);
    setForm({ ...emptyForm });
    setFormError("");
    setShowForm(true);
  };

  const openEditForm = (category) => {
    setEditingCategory(category);

    setForm({
      name: category.name || "",
      departmentId: category.departmentId || "",
      active: category.active !== false,
    });

    setFormError("");
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;

    setShowForm(false);
    setEditingCategory(null);
    setFormError("");
  };

  const saveCategory = async (event) => {
    event.preventDefault();

    if (saving) return;

    const name = form.name.trim();

    if (!name) {
      setFormError("Category name is required.");
      return;
    }

    if (!form.departmentId) {
      setFormError("Select a department.");
      return;
    }

    try {
      setSaving(true);
      setFormError("");

      const isEditing = Boolean(editingCategory);

      const url = isEditing
        ? `${API_URL}/api/categories/${editingCategory.id}`
        : `${API_URL}/api/categories`;

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          departmentId: form.departmentId,
          active: form.active,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(data.message || "Unable to save category.");
      }

      await loadData();

      setShowForm(false);
      setEditingCategory(null);
      setForm({ ...emptyForm });
    } catch (err) {
      console.error(err);
      setFormError(err.message || "Unable to save category.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">Category Management</h3>

          <p className="mt-1 text-sm text-slate-400">
            Organize products into categories within departments.
          </p>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-slate-600 bg-[#132943] px-4 py-3 font-semibold hover:border-blue-500 disabled:opacity-40"
          >
            <RefreshCw size={18} />
            Refresh
          </button>

          <button
            type="button"
            onClick={openAddForm}
            disabled={loading || departments.length === 0}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold hover:bg-blue-500 disabled:opacity-40"
          >
            <Plus size={20} />
            Add Category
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

      {/* CATEGORY TABLE */}
      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#091827]">
        <table className="w-full text-left">
          <thead className="bg-[#132943] text-sm uppercase text-slate-300">
            <tr>
              <th className="px-5 py-4">Category</th>
              <th className="px-5 py-4">Department</th>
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
                  Loading categories...
                </td>
              </tr>
            ) : categories.length === 0 ? (
              <tr>
                <td
                  colSpan="4"
                  className="px-5 py-12 text-center text-slate-500"
                >
                  <FolderTree size={38} className="mx-auto mb-3" />
                  No categories found.
                </td>
              </tr>
            ) : (
              categories.map((category) => (
                <tr
                  key={category.id}
                  className="border-t border-slate-800 hover:bg-[#10233a]"
                >
                  <td className="px-5 py-4 font-semibold">{category.name}</td>

                  <td className="px-5 py-4 text-slate-300">
                    {category.department?.name || "Not Assigned"}
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        category.active
                          ? "bg-emerald-950/40 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {category.active ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => openEditForm(category)}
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

      {/* ADD / EDIT CATEGORY MODAL */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-form-title"
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#10233a] p-6 shadow-2xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <h3 id="category-form-title" className="text-2xl font-bold">
                {editingCategory ? "Edit Category" : "Add Category"}
              </h3>

              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close category form"
                className="text-slate-400 hover:text-white disabled:opacity-40"
              >
                <X size={24} />
              </button>
            </div>

            <form onSubmit={saveCategory} className="space-y-5">
              <div>
                <label
                  htmlFor="category-name"
                  className="mb-2 block text-sm font-semibold"
                >
                  Category Name *
                </label>

                <input
                  id="category-name"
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
                  placeholder="Example: Frozen Vegetables"
                />
              </div>

              <div>
                <label
                  htmlFor="category-department"
                  className="mb-2 block text-sm font-semibold"
                >
                  Department *
                </label>

                <select
                  id="category-department"
                  value={form.departmentId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      departmentId: event.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-xl border border-slate-600 bg-[#091827] px-4 py-3 outline-none focus:border-blue-500"
                >
                  <option value="">Select Department</option>

                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>

              {editingCategory && (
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

                  <span className="font-semibold">Active Category</span>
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
                    : editingCategory
                      ? "Save Changes"
                      : "Create Category"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
