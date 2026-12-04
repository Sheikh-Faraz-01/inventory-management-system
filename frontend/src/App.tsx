import { useState } from "react";

import type { ImportSession } from "./types/inventory";
import { cancelImport } from "./services/api";

import CsvUploader from "./components/CsvUploader";
import InventoryGrid from "./components/InventoryGrid";
import InventoryManagement from "./components/InventoryManagement";
import CatalogManagement from "./components/CatalogManagement";
import AuthScreen from "./components/AuthScreen";

import { Card } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { useToast } from "./components/ui/toaster";
import { useAuth } from "./context/AuthContext";

function App() {
  const [session, setSession] = useState<ImportSession | null>(null);
  const [activeTab, setActiveTab] = useState<"import" | "catalog" | "inventory">("import");
  const { toast } = useToast();
  const { user, tenant, isLoading, logout } = useAuth();

  const handleCancelImport = async () => {
    if (!session || !window.confirm("Cancel this import and discard all staged changes?")) return;

    try {
      await cancelImport(session.importId);
      setSession(null);
      toast({ title: "Import cancelled", description: "The staging session has been discarded.", variant: "success" });
    } catch (error) {
      toast({
        title: "Could not cancel import",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      setSession(null);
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
      <main className="flex min-h-screen items-center justify-center bg-[#f7f8fa]">
        <p className="text-sm text-slate-500">Checking your session...</p>
      </main>
    );
  }

  if (!user) return <AuthScreen />;

  return (
    <main className="min-h-screen bg-[#f7f8fa] text-slate-900">
      <div className="mx-auto w-full max-w-360 px-5 py-8 sm:px-8 sm:py-10 lg:px-10">
        <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              Inventory management
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
              {tenant?.name || "Your workspace"}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
              Import, review, validate, and manage your product inventory.
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 sm:justify-end">
            <div className="text-right">
              <p className="text-sm font-medium text-slate-800">{user.name}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleLogout}>Sign out</Button>
          </div>
        </div>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                onClick={() => setActiveTab("import")}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === "import" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
              >
                CSV Import
              </button>
              <button
                onClick={() => setActiveTab("catalog")}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === "catalog" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
              >
                Product catalog
              </button>
              <button
                onClick={() => setActiveTab("inventory")}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === "inventory" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
              >
                Legacy inventory
              </button>
            </div>

            {activeTab === "import" && session && (
              <Button variant="outline" size="sm" onClick={handleCancelImport}>Cancel import</Button>
            )}
          </div>

          <div className="p-5 sm:p-6 lg:p-7">
            {activeTab === "catalog" ? (
              <CatalogManagement />
            ) : activeTab === "import" ? (
              !session ? (
                <CsvUploader onUploadSuccess={setSession} />
              ) : (
                <>
                  <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <div className="mb-1 flex items-center gap-2">
                        <Badge variant="default">Current import</Badge>
                        <span className="text-xs text-slate-400">Staging area</span>
                      </div>
                      <h2 className="text-lg font-semibold tracking-tight text-slate-950">{session.fileName}</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        {session.totalRecords.toLocaleString()} records ready for review
                      </p>
                    </div>
                  </div>
                  <InventoryGrid
                    key={session.importId}
                    session={session}
                    onStartNewImport={() => {
                      setSession(null);
                      setActiveTab("import");
                    }}
                  />
                </>
              )
            ) : (
              <InventoryManagement />
            )}
          </div>
        </Card>
      </div>
    </main>
  );
}

export default App;
