# Inventory Data Import & Spreadsheet Management Tool

A MERN application for staging inventory imports from CSV, editing records in a spreadsheet-style grid, validating changes, and explicitly finalizing them into MongoDB.

## Features
- CSV upload with drag-and-drop, header mapping, preview, record count and preliminary required-field, numeric-format and duplicate-SKU issue summary.
- Persistent import staging sessions; imported records remain separate from saved inventory until finalization.
- AG Grid spreadsheet with inline editing, sorting, column filters, resizing, pagination, multi-row selection, bulk edits, add/duplicate/delete, quick search and category/brand/warehouse/status/stock filters.
- New, modified, deleted and invalid record indicators.
- Backend validation for required fields, duplicate SKUs, non-negative prices, whole-number non-negative quantities and Active/Inactive status.
- Review summary and explicit confirmation before MongoDB writes.
- Saved inventory search, sorting, filters and inline editing.

## Requirements
- Node.js 20+ recommended
- MongoDB (local or hosted)
- npm

## Run locally

### Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Set `MONGODB_URI` in `backend/.env` to your MongoDB connection string. Set `CLIENT_URL=http://localhost:5173` for the Vite frontend. The API defaults to port 5000; health check: `GET /api/health`.

### Frontend
In a second terminal:
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Set `VITE_API_URL=http://localhost:5000/api` in `frontend/.env` if the backend URL differs. Open the local URL printed by Vite.

## CSV format
Required columns: `SKU`, `Product Name`, `Category`, `Cost Price`, `Selling Price`, `Quantity`, `Warehouse`, `Status`.
Optional columns: `Brand`, `Supplier`. Headers are normalized for spaces, underscores and punctuation. A 150-record sample is provided at `sample-data/inventory-sample.csv`.

## Import workflow
1. Upload the CSV. The backend parses it and creates a persistent staging session.
2. Review mapped columns, record count, preliminary duplicate SKU issues and the first rows.
3. Continue to the spreadsheet; save staged edits in batches rather than making a request for each cell.
4. Validate records. Correct highlighted errors, save, then validate again.
5. Review the new/modified/deleted/unchanged/invalid summary.
6. Explicitly confirm finalization. Only then are staged changes applied to the inventory collection.
7. Search, filter, sort and edit finalized records in Saved inventory.

Cancelling an import deletes its unfinalized staging session and does not modify saved inventory.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | API health check |
| POST | `/api/imports` | Upload CSV and create a staging session |
| GET | `/api/imports/:id` | Retrieve a staging session |
| PUT | `/api/imports/:id/records` | Batch-update staged rows |
| POST | `/api/imports/:id/validate` | Validate staged rows |
| GET | `/api/imports/:id/summary` | Retrieve finalization summary |
| POST | `/api/imports/:id/finalize` | Finalize after explicit confirmation |
| DELETE | `/api/imports/:id` | Cancel and discard an unfinalized session |
| GET | `/api/inventory` | List saved inventory |
| POST | `/api/inventory` | Create a saved inventory record |
| PUT | `/api/inventory/:id` | Update a saved inventory record |

## Spreadsheet implementation
The spreadsheet uses **AG Grid Community** (`ag-grid-react` and `ag-grid-community`). AG Grid provides cell editing, sorting, column filtering, resizing, pagination and row selection. React state tracks staged edits and batches them through the import records endpoint. Backend validation and finalization remain authoritative.

## Notes
- Import sessions and finalized inventory are stored in MongoDB.
- Keep production secrets in local environment files; do not commit them.
- Run the frontend build and exercise the full import workflow before deployment. No automated test suite is currently defined.
