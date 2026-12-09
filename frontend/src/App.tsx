import { useState } from "react";
import ImportReview from "./components/ImportReview";
import CatalogManagement from "./components/CatalogManagement";
import AuthScreen from "./components/AuthScreen";
import { Card } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { useToast } from "./components/ui/toaster";
import { useAuth } from "./context/AuthContext";
import { useTheme } from "./context/ThemeContext";

function App() {
  const [activeTab, setActiveTab] = useState<"import" | "catalog">("import");
  const { user, tenant, isLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();

  const handleLogout = async () => {
    try {
      await logout();
      setActiveTab("import");
    } catch (error) {
      toast({
        title: "Could not sign out",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    }
  };

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        <p className="text-sm">Checking your session...</p>
      </main>
    );
  }

  if (!user) return <AuthScreen />;

  const initials = user.name.trim().split(/\\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-360 px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
        <header className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-2xl bg-slate-900 text-sm font-bold tracking-wide text-white shadow-sm dark:bg-slate-100 dark:text-slate-900">IM</div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Inventory workspace</p>
              <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-950 dark:text-white">{tenant?.name || "Your workspace"}</h1>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 sm:justify-end">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Welcome back</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Manage your inventory in one place</p>
            </div>

            <details className="group relative">
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl border border-slate-200 bg-white py-2 pl-2 pr-3 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden">
                <span className="flex size-9 items-center justify-center rounded-lg bg-slate-900 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">{initials || "U"}</span>
                <span className="min-w-0 text-left">
                  <span className="block max-w-36 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{user.name}</span>
                  <span className="block max-w-36 truncate text-xs text-slate-500 dark:text-slate-400">{user.role}</span>
                </span>
                <svg className="size-4 text-slate-400 transition group-open:rotate-180" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </summary>

              <div className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-950/10 dark:border-slate-700 dark:bg-slate-900">
                <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-100">{initials || "U"}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{user.name}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                    </div>
                  </div>
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"><span className="font-medium">Workspace:</span> {tenant?.name || "Your workspace"}</p>
                </div>
                <div className="p-2">
                  <button type="button" onClick={toggleTheme} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                    <span className="flex items-center gap-2.5"><span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>{theme === "light" ? "Switch to dark mode" : "Switch to light mode"}</span>
                    <span className="text-xs text-slate-400">{theme === "light" ? "Light" : "Dark"}</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button type="button" onClick={() => void handleLogout()} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40">
                    <svg className="size-4" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M8 3.5H4.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H8m4-3 3.5-3.5L12 6.5m3.5 3.5H7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    Log out
                  </button>
                </div>
              </div>
            </details>
          </div>
        </header>

        <div className="mb-5">
          <p className="text-sm text-slate-600 dark:text-slate-400">Import, review, validate, and manage your product inventory.</p>
        </div>

        <Card className="overflow-hidden border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button onClick={() => setActiveTab("import")} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === "import" ? "bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"}`}>CSV / Excel Import</button>
              <button onClick={() => setActiveTab("catalog")} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === "catalog" ? "bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"}`}>Product catalog</button>
            </div>
          </div>
          <div className="p-5 sm:p-6 lg:p-7">
            {activeTab === "catalog" ? <CatalogManagement /> : <ImportReview />}
          </div>
        </Card>
        <footer className="mt-5 flex flex-col justify-between gap-1 text-xs text-slate-400 sm:flex-row">
          <span>{tenant?.name || "Inventory workspace"}</span>
          <span>Inventory management · {new Date().getFullYear()}</span>
        </footer>
      </div>
    </main>
  );
}

export default App;
