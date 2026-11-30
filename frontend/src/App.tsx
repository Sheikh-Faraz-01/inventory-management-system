import { useState } from "react";
import CsvUploader from "./components/CsvUploader";
import InventoryGrid from "./components/InventoryGrid";
import InventoryManagement from "./components/InventoryManagement";
import type { ImportSession } from "./types/inventory";
import "./App.css";

function App() {
  const [session, setSession] = useState<ImportSession | null>(null);
  const [activeTab, setActiveTab] = useState<"import" | "inventory">("import");

  return (
    <main className="app-container">
      <header className="app-header">
        <div>
          <p className="eyebrow">INVENTORY MANAGEMENT</p>
          <h1>Inventory Import Tool</h1>
          <p className="muted">
            Import, review, and manage your inventory data.
          </p>
        </div>
      </header>

      {/* Navigation */}
      <nav className="app-tabs">
        <button
          className={activeTab === "import" ? "active" : ""}
          onClick={() => setActiveTab("import")}
        >
          CSV Import
        </button>

        <button
          className={activeTab === "inventory" ? "active" : ""}
          onClick={() => setActiveTab("inventory")}
        >
          Saved Inventory
        </button>
      </nav>

      {/* Tab Content */}
      {activeTab === "import" ? (
        !session ? (
          <CsvUploader onUploadSuccess={setSession} />
        ) : (
          <>
            <div className="preview-header">
              <div>
                <p className="eyebrow">CURRENT IMPORT</p>
                <h2>{session.fileName}</h2>
                <p className="muted">
                  {session.totalRecords} records in staging
                </p>
              </div>

              <button
                className="secondary-button"
                onClick={() => setSession(null)}
              >
                Start another import
              </button>
            </div>

            <InventoryGrid session={session} />
          </>
        )
      ) : (
        <InventoryManagement />
      )}
    </main>
  );
}

export default App;
