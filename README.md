# Inventory Management System

A tenant-aware inventory management application with business onboarding, authentication, product/catalog management, and a staged CSV/XLSX import workflow. Uploaded rows are stored in PostgreSQL, reviewed and corrected in a paginated grid, validated on the server, and committed as products in batches.

## Features

- Business registration and sign-in with cookie-based sessions.
- Tenant-scoped users, categories, units, products, and import data.
- Product catalog management with server-side pagination and search.
- Category and unit creation, editing, and deletion.
- CSV and XLSX uploads (up to 50 MB).
- Streaming file parsing and batched staging for large imports.
- Header normalization and common aliases for product fields.
- Server-side validation with field-level errors.
- AG Grid review with cell editing, save, and revalidation.
- Server-side pagination, status filters, and SKU/name search.
- Duplicate SKU detection within the import and against the tenant's product catalog.
- Batch product commits with individual-row fallback when a batch fails.
- Failed-row tracking so failed rows can be corrected and retried.

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling and UI | Tailwind CSS, AG Grid |
| Backend | Node.js, Express (ES modules) |
| Database | PostgreSQL, Prisma ORM |
| File imports | Multer, csv-parse, ExcelJS |
| Authentication | bcrypt, HTTP-only session cookie |

## Repository Structure

```text
inventory-management-system/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── lib/
│   │   │   ├── import-parser.js
│   │   │   └── prisma.js
│   │   ├── middleware/
│   │   │   └── auth.js
│   │   ├── routes/
│   │   │   ├── auth.js
│   │   │   ├── categories.js
│   │   │   ├── imports.js
│   │   │   ├── products.js
│   │   │   └── units.js
│   │   └── index.js
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── ui/
│   │   │   ├── AuthScreen.tsx
│   │   │   ├── CatalogManagement.tsx
│   │   │   └── ImportReview.tsx
│   │   ├── context/
│   │   │   └── AuthContext.tsx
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

- Node.js (a current LTS release is recommended)
- npm
- PostgreSQL database (local PostgreSQL or a hosted provider such as Neon)
- Git

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/Sheikh-Faraz-01/inventory-management-system.git
cd inventory-management-system
```

To use the import-row-editing development branch:

```bash
git checkout feature/import-row-editing
```

### 2. Configure the backend

```bash
cd backend
npm install
```

Create `.env` from the example file:

**Windows PowerShell:**
```powershell
Copy-Item .env.example .env
```

**macOS/Linux:**
```bash
cp .env.example .env
```

Set the active backend variables in `backend/.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public"
TSPORT=5001
CLIENT_URL=http://localhost:5173
```

- `DATABASE_URL`: PostgreSQL connection string used by Prisma.
- `TSPORT`: API port. The server defaults to `5001` when this variable and `PORT` are not set.
- `CLIENT_URL`: exact frontend origin allowed by CORS and the trusted-origin check.

Generate the Prisma client and apply the existing migrations to your development database:

```bash
npx prisma generate
npx prisma migrate dev
```

Start the backend:

```bash
npm run dev
```

The API will normally be available at `http://localhost:5001`.

### 3. Configure the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
```

Create the frontend environment file:

**Windows PowerShell:**
```powershell
Copy-Item .env.example .env
```

**macOS/Linux:**
```bash
cp .env.example .env
```

Set the tenant-aware API URL in `frontend/.env`:

```env
VITE_TENANT_API_URL=http://localhost:5001/api
```

Start the frontend:

```bash
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

## Environment Variables

### Backend — `backend/.env`

| Variable | Purpose | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string for Prisma | `postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public` |
| `TSPORT` | Port for the tenant-aware API | `5001` |
| `CLIENT_URL` | Allowed frontend origin | `http://localhost:5173` |

### Frontend — `frontend/.env`

| Variable | Purpose | Example |
|---|---|---|
| `VITE_TENANT_API_URL` | Base URL for authentication, catalog, and import APIs | `http://localhost:5001/api` |

Do not commit real `.env` files or share database credentials. Use the example files as templates. In deployment, set the frontend API URL to the deployed backend's `/api` URL and set `CLIENT_URL` to the exact deployed frontend origin (without an extra trailing slash).

## Database and Tenant Isolation

The application uses PostgreSQL through Prisma. Business data is associated with a tenant, and authenticated API queries are scoped to the tenant identified by the session.

Important models include:

- **Tenant** — a business account boundary.
- **User** and **AuthSession** — account details and hashed session-token records.
- **Category** and **Unit** — tenant-specific product catalog lookups.
- **Product** — saved inventory products.
- **ImportSession** — metadata and processing state for an uploaded file.
- **ImportRow** — staged source data, validation errors, and row import status.

The schema and migration history are in `backend/prisma/`. Do not use destructive database reset commands against a database containing data you need to preserve.

## Import File Format

The importer accepts:

- `.csv`
- `.xlsx`

The upload endpoint currently limits one uploaded file to 50 MB. XLSX processing reads the first worksheet. Both formats are parsed incrementally rather than loading the entire file into the browser.

The first row must contain column headers, and the file must contain at least one data row.

### Product fields

The importer recognizes common aliases for these fields:

| Field | Required | Notes |
|---|---|---|
| SKU | Yes | Must be unique within the tenant; matching is case-insensitive and trims surrounding whitespace. |
| Name | Yes | Product name. |
| Category | Yes | Must match a category already created for the business. |
| Unit | Yes | Must match a unit already created for the business. |
| Cost price | Yes | Non-negative amount with up to two decimal places. |
| Selling price | Yes | Non-negative amount with up to two decimal places. |
| Quantity | Yes | Non-negative whole number. |
| Barcode | No | Duplicate barcodes are allowed. |
| Brand | No | Optional product brand. |
| Description | No | Optional product description. |

Header matching ignores spaces, underscores, hyphens, and other punctuation and supports common alternate names such as `productsku`, `productname`, `purchaseprice`, and `qty`.

A sample CSV is available at `sample-data/inventory-sample.csv`. Ensure its category and unit values exist in the signed-in business before validating the import.

## Import Workflow

1. Register a business or sign in.
2. Create the categories and units needed by the products in the file.
3. Upload a CSV or XLSX file.
4. The backend streams the file and stages rows in batches.
5. Validate the staged rows. The response identifies valid, invalid, and duplicate rows.
6. Review the results in the grid. Edit individual cells and save row changes when corrections are needed.
7. Revalidate after editing so row statuses and field errors are recalculated.
8. Commit the valid rows.
9. If a commit batch fails, the backend retries its rows individually to identify failures while preserving successful rows.
10. Correct failed or otherwise unimported rows, revalidate, and retry as appropriate.

Each upload creates a new import session. A duplicate SKU already present in the product catalog will be rejected during validation; uploading the same file again does not reopen an earlier session.

## API Reference

Base URL for local development:

```text
http://localhost:5001/api
```

All business and import routes require an authenticated session. The browser session is sent using an HTTP-only cookie. The frontend request helpers use `credentials: "include"`.

### Health

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Check that the API process is running. |
| GET | `/health/database` | Check database connectivity. |

### Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Create a business and its first owner account. |
| POST | `/auth/login` | Sign in and create a session. |
| POST | `/auth/logout` | End the current session. |
| GET | `/auth/me` | Return the current authenticated user and tenant context. |

Registration expects `name`, `businessName`, `email`, and `password`. Passwords must contain at least eight characters.

### Categories and units

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/categories` | List the current tenant's categories. |
| POST | `/categories` | Create a category. |
| PATCH | `/categories/:id` | Rename a category. |
| DELETE | `/categories/:id` | Delete a category if it is not assigned to products. |
| GET | `/units` | List the current tenant's units. |
| POST | `/units` | Create a unit. |
| PATCH | `/units/:id` | Update a unit's name or symbol. |
| DELETE | `/units/:id` | Delete a unit if it is not assigned to products. |

### Products

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/products?page=1&pageSize=20&search=` | List products with server-side pagination and search. |
| POST | `/products` | Create a product. |
| PATCH | `/products/:id` | Update a product. |
| DELETE | `/products/:id` | Delete a product. |

### Imports

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/imports` | Upload a CSV/XLSX file using multipart field `file` and stage its rows. |
| PATCH | `/imports/:id/rows/:rowId` | Save edited data for one staged row. |
| POST | `/imports/:id/validate` | Validate unimported rows and update their statuses. |
| GET | `/imports/:id/rows` | Retrieve a page of rows, optionally filtered by status and SKU/name search. |
| POST | `/imports/:id/commit` | Commit valid rows in batches. |

Example row-list query:

```text
GET /imports/IMPORT_ID/rows?page=1&pageSize=25&status=INVALID&search=SKU
```

Supported row status filters are `ALL`, `PENDING`, `VALID`, `INVALID`, `DUPLICATE`, `IMPORTED`, and `FAILED`. The API caps page size at 100.

Example upload using cURL (after signing in and retaining the session cookie):

```bash
curl -X POST http://localhost:5001/api/imports \
  -b cookies.txt \
  -F "file=@inventory-sample.csv"
```

A row edit request uses a `data` object containing the complete edited row values:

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

### Typical error responses

The API returns a JSON response with `success: false` and a human-readable `message` for request errors. Common status codes include:

| Status | Meaning |
|---|---|
| 400 | Invalid input or unsupported file content. |
| 401 | Authentication is required or the session has expired. |
| 403 | The request origin is not allowed. |
| 404 | The tenant-scoped resource was not found. |
| 409 | Conflict, such as duplicate SKU or an invalid workflow transition. |
| 503 | Database health check failed. |

## Development Commands

### Backend (run inside `backend/`)

| Command | Purpose |
|---|---|
| `npm install` | Install backend dependencies. |
| `npm run dev` | Start the API with Node watch mode. |
| `npm start` | Start the API normally. |
| `npm run build` | Run Node syntax checks on backend source files. |
| `npx prisma generate` | Generate the Prisma client. |
| `npx prisma migrate dev` | Apply development migrations. |

### Frontend (run inside `frontend/`)

| Command | Purpose |
|---|---|
| `npm install` | Install frontend dependencies. |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Run TypeScript checks and create the production build. |
| `npm run lint` | Run Oxlint. |
| `npm run preview` | Preview the production build. |

## Notes

- The backend is JavaScript using ES modules; the frontend is TypeScript.
- The import flow is server-driven: the browser requests pages of staged rows rather than downloading the entire import at once.
- Import-session resume after a browser refresh is not documented as a supported workflow.
- Automated Vitest coverage has been deferred; verify changes with the build commands and the application's manual workflows.
