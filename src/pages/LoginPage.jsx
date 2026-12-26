import { ShoppingCart, LogIn } from "lucide-react";
import Shell from "../components/Shell";

export default function LoginPage({ pin, setPin, onLogin }) {
  return (
    <Shell>
      <div className="min-h-[88vh] grid place-items-center">
        <div className="w-full max-w-md rounded-3xl border border-blue-900 bg-[#0c1c30] p-8 shadow-2xl">
          <div className="text-center">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-blue-600 grid place-items-center">
              <ShoppingCart size={34} />
            </div>

            <h1 className="text-4xl font-bold mt-5">NexaPOS</h1>

            <p className="text-slate-400">Royal Foodland · Register 1</p>
          </div>

          <div className="mt-8">
            <label className="text-sm text-slate-400">Cashier PIN</label>

            <input
              value={pin}
              onChange={(event) =>
                setPin(event.target.value.replace(/\D/g, "").slice(0, 4))
              }
              type="password"
              inputMode="numeric"
              placeholder="Enter 1111"
              className="mt-2 w-full rounded-xl border border-slate-600 bg-[#091827] p-4 text-center text-3xl tracking-[.5em] outline-none"
            />

            <button
              type="button"
              onClick={onLogin}
              className="mt-4 w-full min-h-[64px] rounded-xl bg-blue-600 hover:bg-blue-500 font-bold text-xl flex items-center justify-center gap-2"
            >
              <LogIn />
              Login
            </button>

            <p className="mt-4 text-center text-xs text-slate-500">
              Sandbox PIN: 1111
            </p>
          </div>
        </div>
      </div>
    </Shell>
  );
}
