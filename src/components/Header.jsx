import { ShoppingCart, ArrowLeft } from "lucide-react";

export default function Header({ back = false, onBack }) {
  return (
    <div className="flex items-center gap-4 mb-6">
      {back && (
        <button
          type="button"
          onClick={onBack}
          className="p-3 rounded-xl bg-[#132943] border border-slate-700"
        >
          <ArrowLeft />
        </button>
      )}

      <div className="p-3 rounded-2xl bg-blue-600">
        <ShoppingCart size={30} />
      </div>

      <div>
        <h1 className="text-3xl font-bold">NexaPOS</h1>

        <p className="text-slate-400">Royal Foodland · Sandbox</p>
      </div>

      <div className="flex-1" />

      <span className="text-xs rounded-full border border-blue-700 bg-blue-950 px-3 py-1 text-blue-300">
        DEMO MODE
      </span>
    </div>
  );
}
