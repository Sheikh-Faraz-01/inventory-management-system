import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { Button } from "./ui/button";

export default function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      if (mode === "register") {
        await register({ name, businessName, email, password });
      } else {
        await login({ email, password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClass =
    "mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-400 focus:ring-4 focus:ring-slate-100";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4 py-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_24px_80px_-36px_rgba(15,23,42,0.22)] md:grid-cols-[1fr_0.9fr]">
        <section className="hidden flex-col justify-between bg-slate-950 p-10 text-white md:flex lg:p-14">
          <div>
            <div className="mb-14 flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-white text-lg font-bold text-slate-950">I</div>
              <span className="text-sm font-semibold tracking-wide">INVENTORY</span>
            </div>
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Inventory, made clearer</p>
            <h1 className="max-w-sm text-4xl font-semibold leading-tight tracking-tight">A better way to keep your business in sync.</h1>
            <p className="mt-5 max-w-sm text-sm leading-7 text-slate-400">Manage products, review imports, and keep your stock data organized in one place.</p>
          </div>
          <p className="text-xs text-slate-500">Simple tools for confident day-to-day decisions.</p>
        </section>

        <section className="p-7 sm:p-10 lg:p-14">
          <div className="mb-8 md:hidden">
            <p className="text-xs font-semibold tracking-[0.18em] text-slate-500">INVENTORY MANAGEMENT</p>
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            {mode === "register" ? "Get started" : "Welcome back"}
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
            {mode === "register" ? "Create your workspace" : "Sign in to your account"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {mode === "register" ? "Set up your business and owner account." : "Enter your details to continue to your inventory."}
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            {mode === "register" && (
              <>
                <label className="block text-sm font-medium text-slate-700">
                  Your name
                  <input className={inputClass} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Business name
                  <input className={inputClass} autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
                </label>
              </>
            )}
            <label className="block text-sm font-medium text-slate-700">
              Email address
              <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Password
              <div className="relative mt-2">
                <input
                  className={`${inputClass} mt-0 pr-16`}
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  minLength={mode === "register" ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-3 text-xs font-semibold text-slate-500 transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {mode === "register" && <span className="mt-1.5 block text-xs text-slate-400">Use at least 8 characters.</span>}
            </label>

            {error && <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3.5 py-3 text-sm text-red-700">{error}</p>}

            <Button type="submit" disabled={isSubmitting} className="mt-2 w-full">
              {isSubmitting ? "Please wait..." : mode === "register" ? "Create business account" : "Sign in"}
            </Button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-500">
            {mode === "register" ? "Already have an account?" : "New to inventory management?"}{" "}
            <button type="button" className="font-semibold text-slate-900 underline-offset-4 hover:underline" onClick={() => { setMode(mode === "register" ? "login" : "register"); setError(""); }}>
              {mode === "register" ? "Sign in" : "Create an account"}
            </button>
          </p>
        </section>
      </div>
    </main>
  );
}
