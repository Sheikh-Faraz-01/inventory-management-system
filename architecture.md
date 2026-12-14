# System Architecture

## 1. Overview

The Inventory Management System is a multi-tenant web application for managing product catalogs and importing inventory data from CSV and Excel files.

The application has three main parts:

- **Frontend:** React, TypeScript, and Vite. It provides the authenticated workspace, product catalog, and paginated import review interface.
- **Backend:** Node.js and Express (JavaScript ES modules). It exposes the API, handles authentication, validates requests, processes uploads, and coordinates database operations.
- **Database:** PostgreSQL accessed through Prisma. It stores tenant accounts, users, sessions, active catalog records, persisted product drafts, and import staging records.

The frontend communicates with the backend through the API base URL configured by `VITE_TENANT_API_URL`. The backend listens on the port configured by `PORT` (5001 in local development).

## 2. High-Level Architecture

```mermaid
flowchart TB
    Browser["Browser"]
    UI["React application<br/>Auth, Catalog, Import Review"]
    API["Express API<br/>/api"]
    Auth["Authentication middleware<br/>Session and tenant context"]
    Services["API route handlers<br/>Auth, Products, Product Drafts,<br/>Categories, Units, Imports"]
    Prisma["Prisma ORM"]
    DB[("PostgreSQL")]

    Browser --> UI
    UI -->|"HTTP requests<br/>credentials: include"| API
    API --> Auth
    Auth --> Services
    Services --> Prisma
    Prisma --> DB
```

### Request lifecycle

1. The user interacts with the React application.
2. Frontend service modules send requests to the Express API. Authenticated requests include browser credentials so the HTTP-only session cookie is sent.
3. Express applies CORS and trusted-origin checks where required.
4. Protected routes validate the session and resolve the authenticated user and their `tenantId`.
5. Route handlers use Prisma to read or modify PostgreSQL records.
6. The API returns the result; the frontend updates the relevant screen and displays feedback.

## 3. Frontend Structure

The frontend source is under `frontend/src/`.

| Area | Responsibility |
|---|---|
| `App.tsx` | Main authenticated workspace and navigation between Import and Product Catalog. |
| `components/AuthScreen.tsx` | Registration and login interface. |
| `components/CatalogManagement.tsx` | Unified Products grid for active products and drafts, plus category and unit management. |
| `components/ImportReview.tsx` | File upload, paginated row review, save-only editing, and check-then-import interface. |
| `components/ui/` | Shared interface components, dialogs, alerts, and toast utilities. |
| `context/AuthContext.tsx` | Current user and authentication state. |
| `context/ThemeContext.tsx` | Light/dark theme state. |
| `services/` | Frontend API calls for authentication, catalog resources, and imports. |

The UI uses Tailwind CSS and reusable shadcn-style components. AG Grid is used for both the import review table and the unified Products grid. The Products grid combines active product records and draft records for display only; they remain separate database models.

The frontend does not hold the complete import dataset. It requests the required page from the API. The active import session ID is kept in browser `localStorage`; saved rows remain in PostgreSQL. Cell edits are saved to the API shortly after they are made without revalidation; rows are only (re)checked on upload and when the user presses Import. Only an edit still inside the short auto-save delay is held in React state.

## 4. Backend Structure

The backend source is under `backend/src/`.

| Area | Responsibility |
|---|---|
| `index.js` | Creates the Express app, configures middleware, mounts API routes, and starts the server. |
| `middleware/auth.js` | Handles session authentication and trusted-origin checks. |
| `routes/auth.js` | Business registration, login, current-user lookup, and logout. |
| `routes/products.js` | Active product catalog API operations. | 
| `routes/product-drafts.js` | Create, list, update, finalize, and delete persisted product drafts. |
| `routes/categories.js` | Category API operations. |
| `routes/units.js` | Unit-of-measure API operations. |
| `routes/imports.js` | Upload, staging, validation, review, editing, and commit operations. |
| `lib/import-parser.js` | Reads CSV and XLSX data and yields normalized rows. |
| `lib/prisma.js` | Shared Prisma client. |

The API routes are mounted under `/api`:

- `/api/auth`
- `/api/products`
- `/api/product-drafts`
- `/api/categories`
- `/api/units`
- `/api/imports`

Health endpoints are available at `/api/health` and `/api/health/database`.

## 5. Authentication and Tenant Isolation

Each business is represented by a `Tenant`. Users belong to a tenant, and business data is associated with that tenant.

### Authentication flow

```mermaid
sequenceDiagram
    actor User
    participant UI as React Frontend
    participant API as Express API
    participant DB as PostgreSQL

    User->>UI: Register or log in
    UI->>API: Auth request
    API->>DB: Create tenant/user or verify credentials
    API->>DB: Store session token hash
    API-->>UI: Set HTTP-only session cookie
    UI->>API: Request protected resource
    API->>DB: Validate session and expiry
    API->>API: Resolve user and tenantId
    API->>DB: Query tenant-scoped records
    API-->>UI: Return authorized data
```

The session token is held in an HTTP-only cookie; its hash is stored in the database. Protected requests resolve the authenticated identity on the server. The tenant context must come from this validated session, not from a tenant ID supplied by the browser.

**Tenant isolation rule:** every business-data query and mutation must be scoped to the authenticated `tenantId`. This applies to products, product drafts, categories, units, import sessions, and staged import rows. Product drafts are additionally scoped to the authenticated user. New endpoints must preserve this boundary.

## 6. Database Model

The Prisma schema is located at `backend/prisma/schema.prisma`.

| Model | Purpose |
|---|---|
| `Tenant` | Business/account boundary. |
| `User` | User identity and password hash, associated with a tenant. |
| `AuthSession` | Hashed session token, expiry, user, and tenant relationship. |
| `Category` | Tenant-specific product category. |
| `Unit` | Tenant-specific unit of measure. |
| `Product` | Active product catalog data, including SKU, prices, and quantity. |
| `ProductDraft` | In-progress product fields stored as JSON and scoped to tenant and user; excluded from active product queries until finalized. |
| `ImportSession` | Uploaded file metadata, processing state, and summary counters. |
| `ImportRow` | Individual staged source row, normalized lookup fields, validation errors, and import status. |

The import models separate the uploaded file's processing session from its individual rows. This allows rows to be queried, edited, validated, and committed without sending the complete dataset to the browser.

## 7. Product Catalog and Draft Flow

The Products page displays active products and unfinished product drafts in one AG Grid, but the records remain separate in PostgreSQL. The grid provides **All**, **Active**, and **Drafts** filters and a Status column. Draft rows are visually distinct and show a red exclamation indicator when required values are missing or invalid.

```mermaid
flowchart TD
    A["User opens Products"] --> B["Load active products"]
    A --> C["Load user's tenant-scoped drafts"]
    B --> D["Combine records for grid display"]
    C --> D
    D --> E["User edits a draft row"]
    E --> F["Debounced PATCH /api/product-drafts/:id"]
    F --> G["Persist draft JSON in ProductDraft"]
    G --> E
    D --> H{"Draft action"}
    H -->|Delete| I["DELETE /api/product-drafts/:id"]
    H -->|Create| J["POST /api/product-drafts/:id/finalize"]
    J --> K["Validate required fields and tenant-owned lookups"]
    K --> L{"Valid and SKU available?"}
    L -->|No| M["Return validation or conflict error"]
    M --> D
    L -->|Yes| N["Transaction: create Product and delete ProductDraft"]
    N --> O["Refresh active product list and drafts"]
```

### Draft lifecycle and boundaries

1. **Create:** The frontend calls `POST /api/product-drafts`. The backend creates an empty `ProductDraft` associated with the authenticated tenant and user.
2. **Load:** `GET /api/product-drafts` returns the current user's drafts for the current tenant. The frontend loads these alongside the normal paginated active product list.
3. **Edit:** Draft fields are edited inline in the Products grid. Changes are saved with a short debounce through `PATCH /api/product-drafts/:id`; incomplete values are allowed while the user is working.
4. **Validate and finalize:** `POST /api/product-drafts/:id/finalize` performs server-side validation of SKU, name, category, unit, prices, and quantity. Category and unit must belong to the same tenant. The server creates the active Product and deletes the ProductDraft in one transaction. A duplicate SKU returns a conflict instead of creating a duplicate.
5. **Delete:** `DELETE /api/product-drafts/:id` removes only the draft.
6. **Refresh:** Draft data remains in PostgreSQL and is loaded again when the Products page is reopened.

Barcode and description are optional; duplicate barcodes are allowed. Drafts are not active products and must not be included in active product counts, normal product API results, or inventory calculations. Only finalization moves the data into the active Product model.

## 8. Product Import Flow

Import is a staged workflow: uploaded data is not immediately inserted into the product catalog.

```mermaid
flowchart TD
    A["User selects CSV or XLSX"] --> B["POST /api/imports"]
    B --> C["Multer receives file<br/>memory storage, max 50 MB"]
    C --> D["Parser reads CSV or first XLSX worksheet"]
    D --> E["Rows normalized and yielded incrementally"]
    E --> F["Create ImportSession and stage ImportRows<br/>database batches of 500"]
    F --> G["Upload validation<br/>row statuses and session counters"]
    G --> H["Frontend requests one page of rows"]
    H --> I["User reviews and edits a cell"]
    I --> J["PATCH row: save only<br/>no validation"]
    J --> K{"Import pressed?"}
    K -->|"No"| I
    K -->|"Yes"| L["POST /api/imports/:id/import<br/>validate unimported rows, then commit VALID rows<br/>batches of 100"]
    L --> M{"Valid rows available?"}
    M -->|"No"| N["409 with checked session<br/>rows stay for fixing"]
    N --> I
    M -->|"Yes"| O["Update row and session statuses"]
    O --> P["Product catalog"]
```

### Processing details

1. **Upload:** The authenticated user uploads one CSV or XLSX file. The current upload limit is 50 MB.
2. **Parse:** Multer uses memory storage. The parser reads CSV data or the first worksheet of an XLSX file and yields normalized rows incrementally.
3. **Stage:** The backend creates an `ImportSession` and inserts `ImportRow` records in batches of 500.
4. **Review:** The frontend shows a workspace with a collapsible left panel for upload, filters, and import actions, plus an editable row table. It fetches a page of staged rows at a time. The default page size is 25 and the API caps it at 100. Before any file is uploaded the table renders empty rather than showing placeholder rows.
5. **Validate on upload:** After upload, the backend checks required fields, numeric values, tenant-owned category/unit references, and duplicate SKUs. Counters and row statuses are stored on the session.
6. **Edit (save only):** Each committed cell edit is saved with a short debounce through the row endpoint. Saving does not revalidate rows or recompute counters; the edited cell's previous error highlight is cleared locally while the row keeps its last checked status. Pending saves are flushed before changing page, filter, search, or leaving the screen.
7. **Import (check then commit):** Pressing Import calls `POST /api/imports/:id/import`, which validates every unimported row with the shared rules and then commits the rows that pass in batches of 100. If no rows pass, the API returns 409 with the checked session so the UI can switch to the rows-needing-fixing filter and keep the invalid rows in place.
8. **Commit:** Valid rows are committed to `Product` in batches of 100. If a batch fails, individual retries are used to identify row-level failures. Successful rows remain imported; failed rows stay staged and can be fixed and retried with another Import.


### Important distinction about large files

The browser does not load the entire import into memory for review. Parsing and staging are incremental, but the uploaded file itself is buffered in backend memory by Multer. The 50 MB limit therefore remains an operational constraint and should be considered when deploying or increasing upload limits.

## 9. Environment and Local Communication

The frontend and backend are configured independently.

**Backend — `backend/.env`**

```env
DATABASE_URL="your_postgresql_connection_string"
PORT=5001
CLIENT_URL=http://localhost:5173
```

**Frontend — `frontend/.env`**

```env
VITE_TENANT_API_URL=http://localhost:5001/api
```

- `PORT` controls the Express listening port.
- `CLIENT_URL` is the allowed frontend origin for credentialed browser requests and must match the frontend origin.
- `VITE_TENANT_API_URL` is the single frontend base URL for authentication, catalog, and import API calls. It includes the `/api` suffix.

## 10. Key Design Principles

- **Tenant isolation:** business data is accessed within the authenticated tenant context.
- **Database-backed staging:** imported rows are stored in PostgreSQL, not kept entirely in browser memory.
- **Paginated review:** the frontend retrieves only the rows needed for the current page.
- **Incremental processing:** parsing and staging use row iteration and database batches.
- **Recoverable saved work:** staged rows save as they are edited (without revalidation) and can be loaded again using the active import session ID.
- **Two-point validation:** rows are checked on upload and again when the user presses Import; a partial import keeps invalid rows staged.
- **Draft separation:** unfinished product drafts are persisted separately from active products and become active only after server-side validation and transactional finalization.

## 11. Areas for Continued Review

The following are useful areas for ongoing engineering review as the application evolves:

- Memory and performance behavior for uploads near the 50 MB limit.
- Consistent tenant scoping and authorization in every route.
- Session lifecycle, expiry, cookie settings, and deployment CORS configuration.
- Import consistency, transaction boundaries, and retry behavior.
- Automated backend and frontend tests (Vitest is not currently configured).
- Optional CSV export of rows that need fixing, for offline correction.

---

For installation steps, environment setup, API details, and development commands, see [README.md](./README.md).
