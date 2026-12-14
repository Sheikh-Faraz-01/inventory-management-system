# Inventory Management System

A multi-tenant inventory management application for small businesses. Users can create a business account, manage products and their category/unit lookups, and import product data from CSV or Excel files through a staged review workflow.

The import workflow stores uploaded rows in PostgreSQL, validates them on the server, allows corrections in a paginated grid, and imports valid products in batches. The browser does not need to download an entire import file to display or review it.

## Contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Application architecture](#application-architecture)
- [Repository structure](#repository-structure)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Database and tenant isolation](#database-and-tenant-isolation)
- [Product data rules](#product-data-rules)
- [Product drafts](#product-drafts)
- [CSV and Excel import](#csv-and-excel-import)
- [Import session recovery](#import-session-recovery)
- [API reference](#api-reference)
- [Development commands](#development-commands)
- [Testing and current limitations](#testing-and-current-limitations)
- [Security and operational notes](#security-and-operational-notes)

## Features

### Accounts and business onboarding
- Register a business and its first owner account.
- Sign in and sign out using a server-managed, HTTP-only session cookie.
- Restore the signed-in user when the application is refreshed.
- Keep business data separated by tenant.

### Product catalog
- Create, view, edit, and delete products.
- Manage categories and units independently.
- Search products by name, SKU, or barcode.
- Browse active products with server-side pagination.
- Create unfinished product drafts and edit them inline in the same Products AG Grid as active products.
- Filter the combined grid by All, Active, or Drafts; draft rows have a status indicator and validation feedback.
- Automatically save draft edits and restore drafts from PostgreSQL after a refresh.
- Validate and convert a completed draft into an active product, or delete the draft without affecting active products.
- Keep drafts separate from active product records and exclude them from active product totals.
- Prevent deletion of a category or unit that is still referenced by products.

### Product imports
- Upload CSV and XLSX files (one file per upload, maximum 50 MB).
- Parse rows incrementally and stage them in PostgreSQL.
- Review rows in AG Grid without loading the entire import into the browser.
- Use server-side pagination, status filtering, and SKU/name search.
- Edit individual row values; edits save automatically without revalidating.
- Show field-level validation errors and duplicate-SKU results.
- Check rows on upload and again when you press Import, then import the valid rows in batches.
- Isolate row-level failures when a commit batch fails so successful rows can still be imported.
- Correct failed or invalid rows and retry the remaining import.

### User interface
- Responsive React interface styled with Tailwind CSS.
- Reusable UI components with shadcn-style design conventions.
- Light and dark themes, with the selected theme remembered in the browser.
- Toast feedback for successful and failed actions.
- Account menu with user information, theme toggle, and logout.

### Chatbot assistant
- Floating in-app chat widget available on the auth screen and main workspace, with a smooth open/close animation.
- Resizable from any edge/corner and draggable by the header, plus a fullscreen toggle; panel size/position is remembered in the browser.
- ChatGPT-style conversation sidebar: search, grouped history, pin, rename, duplicate, delete, clear-all confirmation, and text export.
- Streaming assistant replies over Server-Sent Events, with stop, retry, regenerate, and edit-and-resend actions. Non-streaming JSON responses remain supported.
- Markdown rendering with GFM tables, syntax-highlighted code blocks, and copy buttons for messages and code.
- File attachments (images and text-based files) through the picker or drag-and-drop, voice input through the browser Web Speech API, and an optional model picker.
- Local thumbs up/down feedback, typing indicators, unread badge, and suggested prompts on the empty screen.
- Versioned browser storage that migrates older saved threads, prunes oversized history, and keeps the widget portable across products.
- Pluggable backend provider: the default `generic` provider works without credentials, while an optional OpenAI-compatible provider can be enabled with environment variables.

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Styling | Tailwind CSS 4 |
| Data grid | AG Grid Community and AG Grid React |
| Backend | Node.js, Express 5 (JavaScript ES modules) |
| Database | PostgreSQL |
| ORM | Prisma 6 |
| CSV parsing | csv-parse |
| Excel parsing | ExcelJS |
| Upload handling | Multer |
| Authentication | bcrypt and HTTP-only cookie sessions |
| Frontend linting | Oxlint |

The backend is JavaScript (ES modules), while the frontend is TypeScript. The project does not currently have a root-level npm workspace or root-level package.json; install dependencies and run scripts separately in `backend/` and `frontend/`.

The UI uses local reusable components styled with Tailwind and shadcn-inspired conventions. It does not depend on the shadcn CLI or a separate shadcn component package.

## Application architecture

```text
Browser (React)
  |
  | fetch requests with credentials: "include"
  v
Express API (/api)
  |
  | session cookie -> hashed token lookup -> authenticated user + tenantId
  v
Prisma ORM
  |
  v
PostgreSQL
```

- The frontend calls the tenant-aware API using `VITE_TENANT_API_URL`.
- Express applies CORS using the configured `CLIENT_URL`.
- Authenticated routes resolve the session cookie and attach the trusted user and `tenantId` to the request context.
- Business data queries are scoped to the authenticated tenant.
- Import rows are stored in PostgreSQL; the frontend fetches only the requested page.
- The chatbot widget calls `POST /api/chat` (streaming by default, JSON fallback) and `GET /api/chat/models` for the model picker. The route delegates to a provider-based backend chatbot service; the default `generic` provider streams a canned reply, and an optional OpenAI-compatible provider can be enabled with environment variables.

## Repository structure

```text
inventory-management-system/
├── backend/
│   ├── prisma/
│   │   ├── migrations/          # Database migration history
│   │   └── schema.prisma        # PostgreSQL data model
│   ├── src/
│   │   ├── chatbot/
│   │   │   ├── service.js        # Provider-based chat reply service
│   │   │   └── README.md
│   │   ├── lib/
│   │   │   ├── import-parser.js # CSV/XLSX row parsing
│   │   │   └── prisma.js        # Shared Prisma client
│   │   ├── middleware/
│   │   │   └── auth.js          # Session, authentication and origin checks
│   │   ├── routes/
│   │   │   ├── auth.js
│   │   │   ├── categories.js
│   │   │   ├── chat.js          # Chat JSON/SSE and model endpoints
│   │   │   ├── imports.js
│   │   │   ├── products.js
│   │   │   └── units.js
│   │   └── index.js             # Express application and API setup
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── chatbot/             # Portable chat widget module (see its README)
│   │   ├── components/
│   │   │   ├── ui/              # Reusable UI, dialog, toast and form components
│   │   │   ├── AuthScreen.tsx
│   │   │   ├── CatalogManagement.tsx
│   │   │   └── ImportReview.tsx
│   │   ├── context/
│   │   │   ├── AuthContext.tsx
│   │   │   └── ThemeContext.tsx
│   │   ├── services/
│   │   │   ├── auth.ts
│   │   │   ├── catalog.ts
│   │   │   └── imports.ts
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── .env.example
│   └── package.json
├── sample-data/
│   └── inventory-sample.csv
└── README.md
```

## Requirements

- Node.js (use a current LTS release).
- npm (installed with Node.js).
- PostgreSQL database, either local or hosted (for example, Neon).
- Git.

## Getting started

Run the backend and frontend in separate terminals.

### 1. Clone the repository

```bash
git clone https://github.com/Sheikh-Faraz-01/inventory-management-system.git
cd inventory-management-system
```

If you are working from a development branch, check out that branch after cloning. Otherwise, use the repository's intended branch.

### 2. Configure and start the backend

From the repository root:

```bash
cd backend
npm install
```

Create the backend environment file.

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

**macOS/Linux**
```bash
cp .env.example .env
```

Set the active tenant-aware API variables in `backend/.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public"
PORT=5001
CLIENT_URL=http://localhost:5173
```

Optional chatbot provider configuration (omit these to keep the built-in `generic` provider):

```env
CHAT_PROVIDER=openai
OPENAI_API_KEY=your-api-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
CHAT_MODELS=gpt-4o-mini,gpt-4o
CHAT_SYSTEM_PROMPT=You are a concise inventory assistant. Use markdown when helpful.
```

Then generate Prisma Client and apply the existing migrations to your development database:

```bash
npx prisma generate
npx prisma migrate dev
```

Start the API:

```bash
npm run dev
```

The API listens on `http://localhost:5001` when `PORT=5001` is configured (or when the default port is used).

Check that the API process is running:

```text
GET http://localhost:5001/api/health
```

Check the database connection:

```text
GET http://localhost:5001/api/health/database
```

### 3. Configure and start the frontend

Open a second terminal at the repository root:

```bash
cd frontend
npm install
```

Create the frontend environment file.

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

**macOS/Linux**
```bash
cp .env.example .env
```

Set the API base URL in `frontend/.env`:

```env
VITE_TENANT_API_URL=http://localhost:5001/api
```

Start Vite:

```bash
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

### 4. First-time application setup

1. Open the frontend in your browser.
2. Register a business account. Registration creates a tenant and its first owner user.
3. Open the Product catalog tab.
4. Create the categories and units that your products will use.
5. Add products manually or open CSV / Excel Import to upload an import file.

Category and unit names in an import must match records already created for the signed-in business. Matching ignores case and surrounding whitespace.

## Environment variables

### Backend: `backend/.env`

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma. |
| `PORT` | No | Port used by the tenant-aware API. Defaults to `5001` when not set. |
| `CLIENT_URL` | Yes for browser use | Exact frontend origin allowed by CORS and the trusted-origin check, e.g. `http://localhost:5173`. |
| `CHAT_PROVIDER` | No | Chat backend provider: `generic` (default) or `openai` / `openai-compatible`. |
| `OPENAI_API_KEY` | Only for `openai` | API key sent to the OpenAI-compatible endpoint. When missing, the backend logs a warning and falls back to `generic`. |
| `OPENAI_BASE_URL` | No | OpenAI-compatible base URL. Defaults to `https://api.openai.com/v1`. |
| `OPENAI_MODEL` | No | Default model for the OpenAI-compatible provider. Defaults to `gpt-4o-mini`. |
| `CHAT_MODELS` | No | Comma-separated model IDs exposed by the model picker. Defaults to the single `OPENAI_MODEL`. |
| `CHAT_SYSTEM_PROMPT` | No | System prompt prepended to OpenAI-compatible requests. |

The current tenant-aware Express/Prisma API uses `PORT` for its listening port. Legacy MongoDB and session-secret settings are not required by this API.

### Frontend: `frontend/.env`

| Variable | Required | Purpose |
|---|---:|---|
| `VITE_TENANT_API_URL` | Yes | Base URL for the current authentication, catalog, and import API, including the `/api` suffix. |

The frontend uses `VITE_TENANT_API_URL` as its single backend base URL for authentication, catalog, and import requests. No legacy `VITE_API_URL` fallback is used. The chat widget derives its default endpoint from the same base URL (`${VITE_TENANT_API_URL}/chat`) and can also be pointed at another service through its `config.apiUrl` prop.

Do not commit real `.env` files or expose database credentials. In deployment, set these variables in the hosting providers' environment configuration. `CLIENT_URL` must exactly match the deployed frontend origin (scheme and hostname, with no path or trailing slash), and `VITE_TENANT_API_URL` must point to the deployed backend's `/api` base URL.

## Database and tenant isolation

The application uses PostgreSQL through Prisma. The Prisma schema is in `backend/prisma/schema.prisma`; migrations are in `backend/prisma/migrations/`.

Core models:

| Model | Purpose |
|---|---|
| `Tenant` | Represents a business and its data boundary. |
| `User` | User account associated with a tenant. |
| `AuthSession` | Hashed session token, expiry, user, and tenant. |
| `Category` | Tenant-specific product category. |
| `Unit` | Tenant-specific unit of measure and optional symbol. |
| `Product` | Active product catalog record, including prices and quantity. |
| `ProductDraft` | In-progress product data stored as JSON and associated with a tenant and user; not included in active product queries. |
| `ImportSession` | Uploaded file metadata, workflow state, and row counters. |
| `ImportRow` | Staged source row, normalized lookup fields, validation errors, and import status. |

Authenticated route handlers obtain `tenantId` from the validated session and include it in business-data queries. Do not trust a tenant ID supplied by the browser as the source of authorization.

**Database safety:** use a dedicated development database when experimenting with migrations. Do not run `prisma migrate reset`, drop tables, or otherwise reset a database containing data you need to preserve. Back up important data before applying schema changes.

## Product data rules

The product catalog and importer use these fields:

| Field | Required | Rules |
|---|---:|---|
| SKU | Yes | Trimmed; duplicate matching during import is case-insensitive within the tenant. |
| Product name | Yes | Must not be empty. |
| Category | Yes | Must refer to a category belonging to the current tenant. |
| Unit | Yes | Must refer to a unit belonging to the current tenant. |
| Cost price | Yes | Non-negative amount, up to two decimal places. |
| Selling price | Yes | Non-negative amount, up to two decimal places. |
| Quantity | Yes | Non-negative whole number. |
| Barcode | No | Optional; duplicate barcodes are allowed by the import validation rules. |
| Brand | No | Optional. |
| Description | No | Optional. |

Warehouse, supplier, and product-status fields are not part of the current product schema/import mapping.

## Product drafts

The Products page uses one AG Grid to display both active products and unfinished drafts. The grid's **All**, **Active**, and **Drafts** filters change which records are shown. A Status column distinguishes active products from drafts; draft rows are visually differentiated and display a red exclamation indicator when required data is missing or invalid.

Drafts are persisted in the PostgreSQL `ProductDraft` model. Each draft belongs to the authenticated tenant and user and stores its in-progress field values in a JSON `data` field. The frontend loads drafts when the catalog opens and automatically saves inline edits. This allows unfinished work to remain available after a page refresh or a later visit.

To create an active product from a draft, complete the required fields and use **Create** on that row. The server validates the SKU, product name, tenant-owned category and unit, non-negative prices, and non-negative whole-number quantity. The product is created and its draft is deleted in one database transaction. A SKU conflict is reported instead of creating a duplicate product. Barcode and description are optional; duplicate barcodes are allowed. **Delete** removes only the selected draft.

Drafts are not active products: they are not returned by the normal products endpoint and are excluded from active product counts, pagination totals, and inventory operations until finalized.

Required draft fields:

- SKU
- Product name
- Category
- Unit
- Cost price
- Selling price
- Quantity

## CSV and Excel import

### Supported files and limits

- CSV: `.csv`
- Excel: `.xlsx` (the first worksheet is processed).
- Maximum upload size: 50 MB.
- One file per upload.
- The first row must contain column headers.
- Files with no data rows are rejected.

The parser accepts common header aliases. Header matching is case-insensitive and ignores spaces, underscores, hyphens, and punctuation. Examples include:

| Product field | Recognized examples |
|---|---|
| SKU | `SKU`, `Product SKU`, `Item SKU`, `Product Code` |
| Name | `Name`, `Product Name`, `Item Name`, `Title` |
| Barcode | `Barcode`, `EAN`, `UPC`, `GTIN` |
| Category | `Category`, `Category Name`, `Product Category` |
| Unit | `Unit`, `Unit Name`, `UOM` |
| Cost price | `Cost Price`, `Cost`, `Purchase Price`, `Buying Price` |
| Selling price | `Selling Price`, `Sale Price`, `Retail Price`, `Price` |
| Quantity | `Quantity`, `Qty`, `Stock`, `Opening Stock` |
| Brand | `Brand`, `Brand Name` |
| Description | `Description`, `Product Description` |

Additional columns that are not mapped to product fields are retained in staged row data but are not saved as product attributes.

### Large-file handling

The backend upload route currently uses Multer memory storage with a 50 MB limit. This means the uploaded file buffer is held in backend memory while it is processed. The CSV/XLSX parser yields rows incrementally, and the upload route inserts staged rows into PostgreSQL in batches of 500.

After upload, the browser does not receive all staged rows. The review screen requests one page at a time (25 rows by default); the API caps requested page size at 100. This avoids loading the full import into browser memory. The 50 MB upload cap and server-side memory use should be considered when deploying or increasing upload limits.

### Import workflow

1. Register or sign in to a business account.
2. Create the categories and units needed by the import.
3. Open the import workspace. The collapsible left panel holds the upload form, row filters, and import actions; the main area is the editable row table.
4. Select a CSV or XLSX file in the panel and upload it.
5. The backend creates an import session, parses the file, and stages rows in batches.
6. Validation runs automatically after upload. The server checks required fields, numeric formats, category/unit references, and duplicate SKUs.
7. Review rows in the paginated grid. The panel's summary chips (All rows, Ready to import, Needs fixing, Imported) filter the list, and SKU/name search narrows it further.
8. Edit any cell. Edits save automatically to the server but are not revalidated; the edited cell's old error highlight clears locally and the row keeps its last checked status until you import.
9. Press **Import & check N rows** in the panel. The server rechecks every unimported row with the shared rules, then imports the rows that pass in batches of 100.
10. If a batch fails, its rows are retried individually to isolate failures. Successful rows remain imported; failed rows remain staged for correction and retry.
11. If no rows pass the checks, the checked session is returned and the panel switches to the **Needs fixing** filter so you can correct the highlighted rows.
12. Correct remaining invalid, duplicate, or failed rows and press Import again. Rows that pass are imported; the rest stay in the review table.

SKU duplicates are checked within the uploaded import and against products already in the same tenant's catalog. Duplicate SKU matching trims surrounding whitespace and ignores case. Duplicate barcodes are allowed. An upload always creates a new import session; uploading the same file again does not reopen an earlier session.

### Sample data

A ready-to-use example file is available at [`sample-data/inventory-sample.csv`](sample-data/inventory-sample.csv). It follows the current importer fields and contains realistic sample products with unique SKUs, category and unit values, prices, and stock quantities. Optional fields (Barcode, Brand, and Description) are intentionally omitted.

**How to use the sample file**

1. Download `inventory-sample.csv` from the repository (open the file and choose **Raw**, then save it), or use the copy already present in your local clone under `sample-data/`.
2. Start the backend and frontend, then register or sign in to your own business account.
3. Open **CSV / Excel Import** and upload `sample-data/inventory-sample.csv`.
4. The file includes example categories and units such as `Electronics`, `Office Supplies`, `Piece`, `Pack`, and `Set`. These are sample lookup values, not automatically preloaded into a new business.
5. If those categories or units do not exist in the signed-in business catalogue, use the **Create them** action in the missing-options banner to add them. You can also create them manually in Product Catalog.
6. Review validation results, correct any issues if needed, and press **Import & check** to import the ready rows. Edits save automatically but are only rechecked on import.

The sample file is safe to reuse for testing in a fresh business account. If you upload it again after importing the same SKUs, the existing products will be reported as duplicate SKUs, because SKU is unique within a business.

## Import session recovery

The frontend stores the active import session ID in browser `localStorage`, scoped by tenant. When the user returns or refreshes the page, the frontend requests that session from the backend and reloads its saved rows from PostgreSQL.

Cell edits are saved to the server automatically a moment after you finish typing. Saving does not revalidate the row; rows are checked on upload and again when you press Import. If a save fails, the typed value stays in the grid, the row is marked **Not saved · Retry**, and the banner offers a retry. Edits waiting on the short auto-save delay are flushed when you change pages, filters, or leave the screen. Only the page load itself is not persisted locally.

The stored session ID is a convenience for reopening the active import; it is not a backup of the import data. Saved import rows remain in PostgreSQL until the import is discarded or removed through the application's workflow.

## API reference

Local development base URL:

```text
http://localhost:5001/api
```

All routes below are mounted under `/api`. Routes for authentication, categories, units, products, and imports use the configured trusted-origin check. Category, unit, product, and import routes require a valid session cookie. Authentication uses an HTTP-only cookie named `inventory_session`; frontend requests include credentials.

### Health

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| GET | `/health` | No | Check that the API process is running. |
| GET | `/health/database` | No | Execute a simple database connectivity check. |

### Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Create a tenant, its first owner user, and a session. |
| POST | `/auth/login` | Authenticate and create a session. |
| POST | `/auth/logout` | Revoke the current session and clear the cookie. |
| GET | `/auth/me` | Return the current authenticated user and tenant context. |

Registration JSON body:

```json
{
  "name": "Account Owner",
  "businessName": "Example Business",
  "email": "owner@example.com",
  "password": "at-least-8-characters"
}
```

The password must contain at least eight characters. The session lifetime is seven days.

### Categories

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/categories` | List categories for the current tenant. |
| POST | `/categories` | Create a category. |
| PATCH | `/categories/:id` | Rename a category. |
| DELETE | `/categories/:id` | Delete a category if no product references it. |

Create/update JSON body: `{ "name": "Electronics" }`.

### Units

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/units` | List units for the current tenant. |
| POST | `/units` | Create a unit. |
| PATCH | `/units/:id` | Update a unit's name and symbol. |
| DELETE | `/units/:id` | Delete a unit if no product references it. |

Create/update JSON body: `{ "name": "Piece", "symbol": "pc" }`. The symbol is optional.

### Products

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/products?page=1&pageSize=20&search=` | List products with server-side pagination and optional search. |
| POST | `/products` | Create a product. |
| PATCH | `/products/:id` | Update a product. |
| DELETE | `/products/:id` | Delete a product. |

The list endpoint also accepts an optional `categoryId` query parameter. Search matches product name, SKU, and barcode. The API caps page size at 100.

Example product JSON body:

```json
{
  "sku": "SKU-1001",
  "barcode": "123456789",
  "name": "Example product",
  "description": "Optional description",
  "categoryId": "CATEGORY_ID",
  "unitId": "UNIT_ID",
  "costPrice": "12.50",
  "sellingPrice": "18.00",
  "quantity": 10
}
```

### Product drafts

All product-draft routes require an authenticated session and trusted origin. Draft reads and mutations are scoped to both the authenticated tenant and user.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/product-drafts` | List the signed-in user's drafts for the current tenant. |
| POST | `/product-drafts` | Create an empty draft. |
| PATCH | `/product-drafts/:id` | Save a partial draft-data update. |
| POST | `/product-drafts/:id/finalize` | Validate the draft, create an active product, and delete the draft transactionally. |
| DELETE | `/product-drafts/:id` | Delete a draft without changing active products. |

The draft update body contains a `data` object with supported product fields. Draft updates allow incomplete values; full validation occurs when the draft is finalized. Finalization returns a validation error for missing or invalid required values and a conflict response if the SKU already exists.

### Imports

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/imports` | Upload one CSV/XLSX file as multipart form field `file` and stage its rows. |
| GET | `/imports/:id` | Retrieve an import session and its counters. |
| GET | `/imports/:id/rows` | Retrieve one page of staged rows. |
| PATCH | `/imports/:id/rows/:rowId` | Save one row's edited data without validating or recomputing counters. |
| POST | `/imports/:id/import` | Check every unimported row, then import the valid rows in batches; returns 409 with the checked session when nothing is ready. |
| POST | `/imports/:id/validate` | Internal/shared helper: recheck every unimported row and refresh statuses and counters. |
| POST | `/imports/:id/commit` | Commit rows currently marked valid (used after an explicit validation). |
| DELETE | `/imports/:id` | Discard an unfinished import session. |

Row-list query parameters:

- `page`: page number (default `1`).
- `pageSize`: rows per page (default `25`, maximum `100`).
- `status`: `ALL`, `PENDING`, `VALID`, `INVALID`, `DUPLICATE`, `IMPORTED`, `FAILED`, or `NEEDS_FIXING` (invalid, duplicate, and failed rows together).
- `search`: case-insensitive search against staged SKU and product name.

Example:

```text
GET /imports/IMPORT_ID/rows?page=1&pageSize=25&status=INVALID&search=SKU
```

A row update sends a `data` object containing the row's edited source values:

```json
{
  "data": {
    "SKU": "SKU-1001",
    "Product Name": "Example product",
    "Category": "Electronics",
    "Unit": "Piece",
    "Cost Price": "12.50",
    "Selling Price": "18.00",
    "Quantity": "10"
  }
}
```

The edit endpoint saves the supplied row data without validating it. It returns the saved row and the refreshed session summary. A failed save leaves the row unchanged and returns an error that the UI surfaces with a retry action. Rows are checked on upload and again when the client calls `POST /imports/:id/import`.

### Chat

The chat routes are not tenant-authenticated. They accept a message, optional prior history, optional request context, an optional model, and optional attachments, then delegate to the configured provider.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/chat/models` | List models exposed by the active provider. Returns an empty array for the default `generic` provider. |
| POST | `/chat` | Generate a reply. Streams over Server-Sent Events when requested; otherwise returns JSON. |

JSON request body:

```json
{
  "message": "Summarize my low-stock products.",
  "history": [
    { "role": "user", "content": "Earlier question" },
    { "role": "assistant", "content": "Earlier answer" }
  ],
  "context": { "page": "catalog" },
  "model": "gpt-4o-mini",
  "stream": false
}
```

`history` is limited to the 20 most recent valid turns, and `message` is capped at 2000 characters. Send only prior turns in `history`; the current message belongs in `message`.

JSON response:

```json
{ "success": true, "reply": "…", "model": "generic" }
```

Streaming: send `"stream": true` or `Accept: text/event-stream`. The response uses these SSE events:

| Event | Data |
|---|---|
| `start` | `{ "ok": true }` |
| `delta` | `{ "delta": "next text chunk" }` |
| `done` | `{ "reply": "full text", "model": "…", "usage": { … } }` |
| `error` | `{ "message": "…" }` |

The stream also ends with a `data: [DONE]` line and periodic `: ping` comments every 15 seconds. If the client disconnects, the provider request is aborted.

Attachments: send the request as multipart form data using the `files` field (up to 5 files, 10 MB each). Images (`png`, `jpeg`, `webp`, `gif`) are forwarded as data URLs; text-based files and common source/extension types are forwarded as UTF-8 text (truncated to 100,000 characters per file). JSON fields such as `message`, `history`, `context`, `model`, and `stream` can be sent alongside the files as form fields.

### Error responses

API errors generally return JSON with `success: false` and a human-readable `message`. Common HTTP status codes:

| Status | Meaning |
|---|---|
| 400 | Missing or invalid input, invalid file content, or unsupported upload type. |
| 401 | Missing or expired authentication session. |
| 403 | Request origin is not allowed by the configured trusted-origin check. |
| 404 | Tenant-scoped resource was not found. |
| 409 | Conflict, such as a duplicate record or an invalid import state transition. |
| 503 | Database health check failed. |

## Development commands

Run commands from the indicated directory.

### Backend (`backend/`)

| Command | Purpose |
|---|---|
| `npm install` | Install backend dependencies. |
| `npm run dev` | Start the API with Node's watch mode. |
| `npm start` | Start the API normally. |
| `npm run build` | Run Node syntax checks on the backend entry point and route/library files. |
| `npm run prisma:generate` | Generate Prisma Client. |
| `npm run prisma:migrate` | Run `prisma migrate dev`. |
| `npx prisma studio` | Open Prisma Studio to inspect development data. |

### Frontend (`frontend/`)

| Command | Purpose |
|---|---|
| `npm install` | Install frontend dependencies. |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Run TypeScript project build checks and create the Vite production build. |
| `npm run lint` | Run Oxlint. |
| `npm run preview` | Preview the production build locally. |

## Testing and current limitations

- There is currently no configured Vitest test script or automated test suite in the package scripts. Vitest coverage has been deferred.
- The backend `build` script performs JavaScript syntax checks; it is not a full automated test suite.
- The frontend `build` script performs TypeScript build checks and a Vite production build.
- Manually verify registration/login/logout, tenant separation, catalog CRUD, CSV/XLSX upload validation, row editing/saving, pagination/filter/search, **Import & check** (including partial imports), and retry of failed rows after making changes.
- Uploads are capped at 50 MB and the backend temporarily holds the uploaded file buffer in memory. This is not an unbounded streaming-to-disk upload implementation.
- The XLSX importer reads the first worksheet only.
- The sample CSV demonstrates the current import format. Category and unit lookup records must exist in the active tenant; the import workflow can help create missing values.

## Security and operational notes

- Never commit `.env` files, database URLs, or credentials.
- Use HTTPS in production. The session cookie is configured as `Secure` and `SameSite=None` when `NODE_ENV=production`; in local development it uses `SameSite=Lax`.
- Configure `CLIENT_URL` to the exact frontend origin. A mismatch (including an unexpected trailing slash) can cause CORS or trusted-origin failures.
- The session token is generated server-side; only its SHA-256 hash is stored in PostgreSQL. Passwords are hashed with bcrypt.
- Keep all tenant-scoped queries constrained by the authenticated `tenantId`.
- Back up the database before applying migrations or making schema changes.
