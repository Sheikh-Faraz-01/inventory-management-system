import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { Button } from "./ui/button";

export default function AuthScreen() {
  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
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
    "mt-2 h-11 w-full rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-4 focus:ring-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-800";

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-10 transition-colors dark:bg-neutral-950">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-[0_24px_80px_-36px_rgba(15,15,15,0.22)] transition-colors dark:border-neutral-800 dark:bg-neutral-900 md:grid-cols-[1fr_0.9fr]">
        <section className="hidden flex-col justify-between bg-neutral-100 p-10 text-neutral-900 transition-colors dark:bg-neutral-950 dark:text-neutral-100 md:flex lg:p-14">
          <div>
            <div className="mb-14 flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-neutral-900 text-lg font-bold text-white dark:bg-white dark:text-neutral-950">I</div>
              <span className="text-sm font-semibold tracking-wide">INVENTORY</span>
            </div>
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500 dark:text-neutral-400">Inventory, made clearer</p>
            <h1 className="max-w-sm text-4xl font-semibold leading-tight tracking-tight">A better way to keep your business in sync.</h1>
            <p className="mt-5 max-w-sm text-sm leading-7 text-neutral-600 dark:text-neutral-400">Manage products, review imports, and keep your stock data organized in one place.</p>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-500">Simple tools for confident day-to-day decisions.</p>
        </section>

        <section className="p-7 sm:p-10 lg:p-14">
          <div className="mb-8 flex items-center justify-between gap-3">
            <div className="md:hidden">
              <p className="text-xs font-semibold tracking-[0.18em] text-neutral-500 dark:text-neutral-400">INVENTORY MANAGEMENT</p>
            </div>
            <div className="ml-auto">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                aria-pressed={theme === "dark"}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 shadow-sm transition hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>
                {theme === "light" ? "Dark mode" : "Light mode"}
              </button>
            </div>
          </div>

          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400">
            {mode === "register" ? "Get started" : "Welcome back"}
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">
            {mode === "register" ? "Create your workspace" : "Sign in to your account"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-neutral-500 dark:text-neutral-400">
            {mode === "register" ? "Set up your business and owner account." : "Enter your details to continue to your inventory."}
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            {mode === "register" && (
              <>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Your name
                  <input className={inputClass} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                </label>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Business name
                  <input className={inputClass} autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
                </label>
              </>
            )}
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Email address
              <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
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
                  className="absolute inset-y-0 right-3 text-xs font-semibold text-neutral-500 transition hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:text-white"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {mode === "register" && <span className="mt-1.5 block text-xs text-neutral-400 dark:text-neutral-500">Use at least 8 characters.</span>}
            </label>

            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

            <Button type="submit" disabled={isSubmitting} className="mt-2 w-full">
              {isSubmitting ? "Please wait..." : mode === "register" ? "Create business account" : "Sign in"}
            </Button>
          </form>

          <p className="mt-7 text-center text-sm text-neutral-500 dark:text-neutral-400">
            {mode === "register" ? "Already have an account?" : "New to inventory management?"}{" "}
            <button type="button" className="font-semibold text-neutral-900 underline-offset-4 hover:underline dark:text-white" onClick={() => { setMode(mode === "register" ? "login" : "register"); setError(""); }}>
              {mode === "register" ? "Sign in" : "Create an account"}
            </button>
          </p>
        </section>
      </div>
    </main>
  );
}
