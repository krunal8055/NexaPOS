import { Package, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";

export default function ProductManagement() {
  const [search, setSearch] = useState("");

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadProducts = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await fetch("http://localhost:3001/api/products");

        if (!response.ok) {
          throw new Error("Unable to load products");
        }

        const data = await response.json();

        setProducts(data);
      } catch (err) {
        console.error(err);
        setError("Could not connect to the NexaPOS database.");
      } finally {
        setLoading(false);
      }
    };

    loadProducts();
  }, []);

  const filteredProducts = products.filter((product) => {
    const query = search.trim().toLowerCase();

    return (
      String(product.name || "")
        .toLowerCase()
        .includes(query) ||
      String(product.sku || "")
        .toLowerCase()
        .includes(query) ||
      String(product.barcode || "")
        .toLowerCase()
        .includes(query)
    );
  });

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">Item Management</h3>
          <p className="mt-1 text-sm text-slate-400">
            Manage products, pricing, categories, vendors and POS availability.
          </p>
        </div>

        <button
          type="button"
          className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold hover:bg-blue-500"
        >
          <Plus size={20} />
          Add New Item
        </button>
      </div>

      {/* SEARCH */}
      <div className="relative">
        <Search size={20} className="absolute left-4 top-3.5 text-slate-400" />

        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by item name, SKU or barcode..."
          className="w-full rounded-xl border border-slate-700 bg-[#091827] py-3 pl-12 pr-4 outline-none focus:border-blue-500"
        />
      </div>

      {loading && (
        <div className="rounded-xl border border-blue-800 bg-blue-950/20 p-4 text-blue-300">
          Loading products from PostgreSQL...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-800 bg-red-950/20 p-4 text-red-300">
          {error}
        </div>
      )}

      {/* ITEM TABLE */}
      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#091827]">
        <table className="w-full text-left">
          <thead className="bg-[#132943] text-sm uppercase text-slate-300">
            <tr>
              <th className="px-5 py-4">Item</th>
              <th className="px-5 py-4">SKU</th>
              <th className="px-5 py-4">Category</th>
              <th className="px-5 py-4">Cost</th>
              <th className="px-5 py-4">Price</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Action</th>
            </tr>
          </thead>

          <tbody>
            {filteredProducts.length === 0 ? (
              <tr>
                <td
                  colSpan="7"
                  className="px-5 py-12 text-center text-slate-500"
                >
                  No matching products found.
                </td>
              </tr>
            ) : (
              filteredProducts.map((product) => (
                <tr
                  key={product.id}
                  className="border-t border-slate-800 hover:bg-[#10233a]"
                >
                  <td className="px-5 py-4">
                    <div className="font-semibold">{product.name}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      ID: {product.id}
                    </div>
                  </td>

                  <td className="px-5 py-4 text-slate-300">
                    {product.sku || "Not assigned"}
                  </td>

                  <td className="px-5 py-4">
                    {product.category?.name || "Uncategorized"}
                  </td>

                  <td className="px-5 py-4 tabular-nums">
                    {product.cost !== null && product.cost !== undefined
                      ? `$${Number(product.cost).toFixed(2)}`
                      : "Not Set"}
                  </td>

                  <td className="px-5 py-4 font-bold tabular-nums">
                    ${Number(product.price || 0).toFixed(2)}
                  </td>

                  <td className="px-5 py-4">
                    <span className="rounded-full bg-emerald-950/40 px-3 py-1 text-xs font-bold text-emerald-300">
                      {product.active ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <button
                      type="button"
                      disabled
                      className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-500"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
