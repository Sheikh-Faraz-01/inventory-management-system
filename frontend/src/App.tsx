import { useEffect, useRef, useState } from "react";
import ImportReview from "./components/ImportReview";
import CatalogManagement from "./components/CatalogManagement";
import AuthScreen from "./components/AuthScreen";
import { Card } from "./components/ui/card";
import { useToast } from "./components/ui/toaster";
import { useAuth } from "./context/AuthContext";
import { useTheme } from "./context/ThemeContext";
import { ChatWidget } from "./chatbot";

function App() {
  const [activeTab, setActiveTab] = useState<"import" | "catalog">("import");
  const [userPopoverOpen, setUserPopoverOpen] = useState(false);
  const userPopoverRef = useRef<HTMLDivElement>(null);
  const { user, isLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();

  useEffect(() => {
    if (!userPopoverOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !userPopoverRef.current?.contains(event.target)) {
        setUserPopoverOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setUserPopoverOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [userPopoverOpen]);

  const handleLogout = async () => {
    try {
      setUserPopoverOpen(false);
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
      <main className="flex min-h-screen items-center justify-center bg-neutral-50 text-neutral-500 dark:bg-neutral-950 dark:text-neutral-400">
        <p className="text-sm">Checking your session...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen />
        <ChatWidget
          config={{
            title: "Inventory assistant",
            subtitle: "Ask anything",
            greeting: "Hi! I'm your inventory assistant. How can I help you today?",
            context: { app: "inventory-management" },
          }}
        />
      </>
    );
  }

  const initials = user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <main className="min-h-screen bg-neutral-50 text-neutral-900 transition-colors dark:bg-neutral-950 dark:text-neutral-100">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white shadow-sm dark:bg-white dark:text-neutral-950">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden="true">
                <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12.1V21M8 5.3l8 4.6" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400">Inventory workspace</p>
              <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-neutral-950 dark:text-white">Inventory management</h1>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 sm:justify-end">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">Welcome back</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Manage your inventory in one place</p>
            </div>

            <div className="relative" ref={userPopoverRef}>
              <button
                type="button"
                aria-label="Open account menu"
                aria-haspopup="dialog"
                aria-expanded={userPopoverOpen}
                onClick={() => setUserPopoverOpen((open) => !open)}
                className="flex size-11 items-center justify-center rounded-full border border-neutral-300 bg-neutral-900 text-sm font-semibold tracking-wide text-white shadow-sm transition hover:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 focus-visible:ring-offset-2 dark:border-neutral-600 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
              >
                {initials || "U"}
              </button>

              {userPopoverOpen && (
                <div
                  role="dialog"
                  aria-label="Account options"
                  className="absolute right-0 z-50 mt-3 w-72 overflow-hidden rounded-xl border border-neutral-200 bg-white text-neutral-900 shadow-xl shadow-black/10 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  <div className="border-b border-neutral-200 px-4 py-4 dark:border-neutral-800">
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white dark:bg-white dark:text-neutral-950">{initials || "U"}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{user.name}</p>
                        <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{user.email}</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-2">
                    <button type="button" onClick={toggleTheme} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm transition hover:bg-neutral-100 dark:hover:bg-neutral-900">
                      <span className="flex items-center gap-2.5"><span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>{theme === "light" ? "Switch to dark mode" : "Switch to light mode"}</span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">{theme === "light" ? "Light" : "Dark"}</span>
                    </button>
                    <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" />
                    <button type="button" onClick={() => void handleLogout()} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30">
                      <svg className="size-4" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M8 3.5H4.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H8m4-3 3.5-3.5L12 6.5m3.5 3.5H7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      Log out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{activeTab === "import" ? "Import and review" : "Catalogue overview"}</p>
            <p className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">{activeTab === "import" ? "Upload a spreadsheet, resolve issues, and import valid products." : "Manage products, organize categories, and define measurement units."}</p>
          </div>
          <span className="text-xs text-neutral-400 dark:text-neutral-500">Workspace · {activeTab === "import" ? "Imports" : "Catalogue"}</span>
        </div>

        <Card className="overflow-hidden border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800 sm:px-5">
            <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800">
              <button onClick={() => setActiveTab("import")} className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${activeTab === "import" ? "bg-white text-neutral-950 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-neutral-500 hover:bg-white/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-700/70 dark:hover:text-neutral-100"}`}>CSV / Excel Import</button>
              <button onClick={() => setActiveTab("catalog")} className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${activeTab === "catalog" ? "bg-white text-neutral-950 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-neutral-500 hover:bg-white/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-700/70 dark:hover:text-neutral-100"}`}>Product catalog</button>
            </div>
          </div>
          <div className="p-4 sm:p-5 lg:p-6">
            {activeTab === "catalog" ? <CatalogManagement /> : <ImportReview />}
          </div>
        </Card>
      </div>

      <ChatWidget
        config={{
          title: "Inventory assistant",
          subtitle: "Ask about products or imports",
          greeting: `Hi ${user.name.split(/\s+/)[0] || "there"}! I'm your inventory assistant. How can I help you today?`,
          context: { app: "inventory-management", page: activeTab },
        }}
      />
    </main>
  );
}

export default App;
