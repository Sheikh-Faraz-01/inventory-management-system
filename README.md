
# Inventory Management System

A MERN-stack inventory management application that allows users to import inventory data from CSV files, review and edit records in a spreadsheet-style interface, validate changes, and explicitly finalize them into MongoDB.

## Features

- CSV upload with automatic header mapping and data preview.
- Persistent import staging sessions.
- Spreadsheet-style editing using AG Grid.
- Inline cell editing, sorting, filtering, pagination, and column resizing.
- Add, duplicate, delete, and bulk-edit records.
- Search inventory records by SKU, product name, brand, and category.
- Detect new, modified, deleted, unchanged, and invalid records.
- Backend validation for required fields, duplicate SKUs, numeric values, and inventory status.
- Review import summaries before finalization.
- Explicit confirmation before applying changes to saved inventory.
- Saved inventory management with search, filtering, sorting, and inline editing.

## Technology Stack

### Frontend
- React
- TypeScript
- Vite
- Tailwind CSS
- AG Grid Community

### Backend
- Node.js
- Express.js
- MongoDB
- Mongoose
- Multer
- CSV Parse

## Requirements

Make sure the following are installed before setting up the project:

- Node.js 20 or later recommended
- npm
- MongoDB (local installation or MongoDB Atlas account)
- Git

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/Sheikh-Faraz-01/inventory-management-system.git

cd inventory-management-system
```

Switch to the development branch if you want to use the version documented here:

```bash
git checkout ui/tailwind-shadcn-refresh
```

### 2. Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Install dependencies:

```bash
npm install
```

Create your environment file:

```bash
cp .env.example .env
```

On Windows Command Prompt, you can use:

```cmd
copy .env.example .env
```

Configure the environment variables in `backend/.env`:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
MONGODB_URI=your_mongodb_connection_string
```

Start the backend development server:

```bash
npm run dev
```

The backend runs on:

```text
http://localhost:5000
```

Check whether the API is running:

```text
GET http://localhost:5000/api/health
```

### 3. Frontend Setup

Open another terminal and navigate to the frontend directory:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Create the frontend environment file:

```bash
cp .env.example .env
```

On Windows Command Prompt:

```cmd
copy .env.example .env
```

Configure `frontend/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

Start the frontend development server:

```bash
npm run dev
```

Open the local URL displayed by Vite, usually:

```text
http://localhost:5173
```

## Environment Variables

The application uses separate environment files for the frontend and backend.

### Backend Environment Variables

File: `backend/.env`

| Variable | Description | Example |
|---|---|---|
| `PORT` | Port on which the Express server runs. Defaults to 5000. | `5000` |
| `CLIENT_URL` | Frontend origin allowed by the CORS configuration. | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection string. | `mongodb://127.0.0.1:27017/inventory` |

### Frontend Environment Variables

File: `frontend/.env`

| Variable | Description | Example |
|---|---|---|
| `VITE_API_URL` | Base URL used by the frontend to communicate with the backend API. | `http://localhost:5000/api` |

**Important:**
- Never commit `.env` files or expose database credentials.
- Use the provided `.env.example` files as templates.
- In production, update `CLIENT_URL` to the deployed frontend origin.
- Update `VITE_API_URL` to the deployed backend API URL.
- Keep the `/api` prefix in `VITE_API_URL`.

## Project Structure

```text
inventory-management-system/
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   └── db.js
│   │   │
│   │   ├── controllers/
│   │   │   ├── importController.js
│   │   │   └── inventoryController.js
│   │   │
│   │   ├── middleware/
│   │   │   ├── errorMiddleware.js
│   │   │   └── uploadMiddleware.js
│   │   │
│   │   ├── models/
│   │   │   ├── ImportSession.js
│   │   │   └── Inventory.js
│   │   │
│   │   ├── routes/
│   │   │   ├── importRoutes.js
│   │   │   └── inventoryRoutes.js
│   │   │
│   │   ├── services/
│   │   │   ├── csvImportService.js
│   │   │   └── validationService.js
│   │   │
│   │   ├── utils/
│   │   │   └── asyncHandler.js
│   │   │
│   │   └── server.js
│   │
│   ├── .env.example
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── services/
│   │   ├── types/
│   │   ├── App.tsx
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.tsx
│   │
│   ├── .env.example
│   └── package.json
│
├── sample-data/
│   └── inventory-sample.csv
│
├── .gitignore
└── README.md
```

### Backend Directory Responsibilities

| Directory | Responsibility |
|---|---|
| `config/` | Database connection configuration. |
| `controllers/` | Handles API requests and application logic. |
| `middleware/` | Handles file uploads and centralized error responses. |
| `models/` | Defines MongoDB schemas using Mongoose. |
| `routes/` | Defines API endpoints and connects them to controllers. |
| `services/` | Contains CSV parsing and inventory validation logic. |
| `utils/` | Contains reusable utility functions. |

### Frontend Directory Responsibilities

| Directory | Responsibility |
|---|---|
| `components/` | Reusable UI components and application screens. |
| `services/` | API communication with the backend. |
| `types/` | TypeScript interfaces and type definitions. |
| `assets/` | Static frontend assets. |
| `App.tsx` | Main application component. |
| `main.tsx` | Frontend entry point. |

## CSV Import Format

The application accepts CSV files containing inventory records.

### Required Columns

| Column | Description |
|---|---|
| `SKU` | Unique product identifier. |
| `Product Name` | Name of the product. |
| `Category` | Product category. |
| `Cost Price` | Purchase or cost price. |
| `Selling Price` | Selling price. |
| `Quantity` | Available stock quantity. |
| `Warehouse` | Warehouse or storage location. |
| `Status` | Product status (`Active` or `Inactive`). |

### Optional Columns

- `Brand`
- `Supplier`

CSV headers are normalized automatically. Spaces, underscores, and special characters are ignored when matching supported column names.

For example, `Product Name`, `product_name`, and `Product-Name` are recognized as the same column.

A sample CSV containing 150 inventory records is available at:

```text
sample-data/inventory-sample.csv
```

## Import Workflow

1. Upload a CSV file through the frontend.
2. The backend parses the CSV and maps its columns.
3. A persistent staging session is created in MongoDB.
4. Review imported records in the spreadsheet interface.
5. Edit, add, duplicate, or delete staged records as required.
6. Save staged changes and run backend validation.
7. Correct any validation errors and validate again.
8. Review the import summary, including new, modified, deleted, unchanged, and invalid records.
9. Explicitly confirm finalization.
10. The backend applies the approved changes to the saved inventory collection.

Import sessions have different states:

| Status | Description |
|---|---|
| `editing` | Records can be edited and validated. |
| `validated` | Records passed validation and are ready for finalization. |
| `finalized` | Changes have been applied to saved inventory. |

Unfinalized imports can be cancelled. Finalized imports cannot be cancelled because their changes have already been applied to inventory.

---

# API Documentation

## Base URL

For local development:

```text
http://localhost:5000/api
```

All endpoints below are relative to this base URL.

### Standard Error Response

The API returns errors in the following format:

```json
{
  "success": false,
  "message": "Error description"
}
```

Common HTTP status codes:

| Status Code | Meaning |
|---|---|
| `200` | Request successful. |
| `201` | Resource created successfully. |
| `400` | Invalid request or operation not allowed. |
| `404` | Requested resource not found. |
| `413` | Uploaded file exceeds the configured size limit. |
| `500` | Internal server error. |

## 1. Health Check

Checks whether the backend API is running.

**Endpoint:**

```http
GET /api/health
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "message": "Inventory API is running"
}
```

## 2. Import Endpoints

### Upload CSV and Create Import Session

Uploads a CSV file, parses its records, matches existing inventory using SKUs, and creates a staging session.

**Endpoint:**

```http
POST /api/imports
```

**Content-Type:**

```text
multipart/form-data
```

**Request:**

| Field | Type | Required | Description |
|---|---|---|---|
| `file` | File | Yes | CSV file containing inventory records. |

Example using cURL:

```bash
curl -X POST http://localhost:5000/api/imports \
  -F "file=@inventory-sample.csv"
```

**Successful Response — `201 Created`**

```json
{
  "success": true,
  "message": "CSV imported successfully",
  "data": {
    "importId": "IMPORT_SESSION_ID",
    "fileName": "inventory-sample.csv",
    "headers": [
      "sku",
      "productName",
      "category",
      "costPrice",
      "sellingPrice",
      "quantity",
      "warehouse",
      "status"
    ],
    "totalRecords": 150,
    "records": []
  }
}
```

The `records` array contains the staged records created from the uploaded CSV.

### Get Import Session

Retrieves an import session, including its staged records and current status.

**Endpoint:**

```http
GET /api/imports/:id
```

**Path Parameters:**

| Parameter | Description |
|---|---|
| `id` | MongoDB ID of the import session. |

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "data": {
    "_id": "IMPORT_SESSION_ID",
    "fileName": "inventory-sample.csv",
    "status": "editing",
    "totalRecords": 150,
    "records": []
  }
}
```

The `records` array contains the session's staged inventory records.

### Update Staged Import Records

Updates multiple staged records in one request. Supports editing fields, adding new rows, and marking records as deleted.

**Endpoint:**

```http
PUT /api/imports/:id/records
```

**Content-Type:**

```text
application/json
```

**Request Body:**

```json
{
  "records": [
    {
      "rowId": "ROW_ID_1",
      "fields": {
        "productName": "Updated Product Name",
        "quantity": "25",
        "sellingPrice": "1500"
      }
    },
    {
      "rowId": "NEW_ROW_ID",
      "action": "new",
      "fields": {
        "sku": "SKU-NEW-001",
        "productName": "New Product",
        "category": "Electronics",
        "costPrice": "800",
        "sellingPrice": "1200",
        "quantity": "10",
        "warehouse": "Main Warehouse",
        "status": "Active"
      }
    }
  ]
}
```

To mark an existing staged record as deleted:

```json
{
  "records": [
    {
      "rowId": "ROW_ID_1",
      "action": "deleted"
    }
  ]
}
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "message": "Import records updated successfully",
  "data": []
}
```

The `data` array contains the updated staged records.

### Validate Import Session

Validates the staged records against the backend validation rules.

**Endpoint:**

```http
POST /api/imports/:id/validate
```

**Request Body:**

No request body is required.

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "message": "All records passed validation",
  "data": {
    "importId": "IMPORT_SESSION_ID",
    "status": "validated",
    "totalRecords": 150,
    "validRecords": 150,
    "invalidRecords": 0,
    "records": []
  }
}
```

If records contain errors, the response includes their validation errors and the session remains in the `editing` state.

### Get Import Summary

Returns a summary of staged records and whether the session can be finalized.

**Endpoint:**

```http
GET /api/imports/:id/summary
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "status": "validated",
  "canFinalize": true,
  "summary": {
    "totalRecords": 150,
    "newRecords": 20,
    "modifiedRecords": 15,
    "deletedRecords": 5,
    "unchangedRecords": 110,
    "invalidRecords": 0
  }
}
```

### Finalize Import

Applies validated changes to the saved inventory collection.

Explicit confirmation is required.

**Endpoint:**

```http
POST /api/imports/:id/finalize
```

**Content-Type:**

```text
application/json
```

**Request Body:**

```json
{
  "confirm": true
}
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "message": "Import finalized successfully.",
  "summary": {
    "totalRecords": 150,
    "newRecords": 20,
    "modifiedRecords": 15,
    "deletedRecords": 5,
    "unchangedRecords": 110
  }
}
```

Only validated sessions can be finalized. Invalid records or missing explicit confirmation prevent finalization.

### Cancel Import Session

Deletes an unfinalized staging session without changing saved inventory.

**Endpoint:**

```http
DELETE /api/imports/:id
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "message": "Import session cancelled and staged data discarded."
}
```

A finalized import cannot be cancelled.

## 3. Inventory Endpoints

### Get All Inventory Records

Retrieves all saved inventory records, sorted by creation date with newest records first.

**Endpoint:**

```http
GET /api/inventory
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "count": 1,
  "data": [
    {
      "_id": "INVENTORY_RECORD_ID",
      "sku": "SKU-001",
      "productName": "Wireless Mouse",
      "category": "Electronics",
      "brand": "Example Brand",
      "costPrice": 500,
      "sellingPrice": 800,
      "quantity": 25,
      "warehouse": "Main Warehouse",
      "supplier": "Example Supplier",
      "status": "Active"
    }
  ]
}
```

### Create Inventory Record

Creates a new inventory record directly in the saved inventory collection.

**Endpoint:**

```http
POST /api/inventory
```

**Content-Type:**

```text
application/json
```

**Request Body:**

```json
{
  "sku": "SKU-002",
  "productName": "Mechanical Keyboard",
  "category": "Electronics",
  "brand": "Example Brand",
  "costPrice": 2000,
  "sellingPrice": 3000,
  "quantity": 15,
  "warehouse": "Main Warehouse",
  "supplier": "Example Supplier",
  "status": "Active"
}
```

**Successful Response — `201 Created`**

```json
{
  "success": true,
  "message": "Inventory record created successfully",
  "data": {
    "_id": "INVENTORY_RECORD_ID",
    "sku": "SKU-002",
    "productName": "Mechanical Keyboard",
    "category": "Electronics",
    "brand": "Example Brand",
    "costPrice": 2000,
    "sellingPrice": 3000,
    "quantity": 15,
    "warehouse": "Main Warehouse",
    "supplier": "Example Supplier",
    "status": "Active"
  }
}
```

### Update Inventory Record

Updates an existing saved inventory record.

**Endpoint:**

```http
PUT /api/inventory/:id
```

**Path Parameters:**

| Parameter | Description |
|---|---|
| `id` | MongoDB ID of the inventory record. |

**Request Body:**

Only the fields that need to be updated are required.

```json
{
  "quantity": 40,
  "sellingPrice": 2800,
  "status": "Active"
}
```

**Successful Response — `200 OK`**

```json
{
  "success": true,
  "message": "Inventory item updated successfully.",
  "data": {
    "_id": "INVENTORY_RECORD_ID",
    "sku": "SKU-002",
    "productName": "Mechanical Keyboard",
    "category": "Electronics",
    "quantity": 40,
    "sellingPrice": 2800,
    "status": "Active"
  }
}
```

## Validation Rules

The backend validates staged records before allowing finalization.

The validation process checks:

- Required fields are provided.
- SKUs are unique.
- Duplicate SKUs within the uploaded CSV are detected.
- Cost price and selling price must be non-negative numbers.
- Quantity must be a non-negative whole number.
- Status must be either `Active` or `Inactive`.

The inventory schema also enforces required fields, unique SKUs, non-negative prices and quantities, and valid status values.

## Database Models

### Inventory

Stores finalized inventory records.

Important fields include:

- `sku`
- `productName`
- `category`
- `brand`
- `costPrice`
- `sellingPrice`
- `quantity`
- `warehouse`
- `supplier`
- `status`

The schema also maintains `createdAt` and `updatedAt` timestamps.

### ImportSession

Stores uploaded CSV files as staging sessions before finalization.

Important fields include:

- `fileName`
- `status`
- `totalRecords`
- `records`

Each staged record contains its row ID, inventory fields, action type, original inventory reference (when applicable), and validation errors.

## Scripts

### Backend

| Command | Description |
|---|---|
| `npm install` | Installs backend dependencies. |
| `npm run dev` | Starts the backend development server using Nodemon. |
| `npm start` | Starts the backend server. |

### Frontend

| Command | Description |
|---|---|
| `npm install` | Installs frontend dependencies. |
| `npm run dev` | Starts the Vite development server. |
| `npm run build` | Runs TypeScript build checks and creates the production frontend build. |
| `npm run lint` | Runs Oxlint. |
| `npm run preview` | Previews the production frontend build. |

## Notes

- MongoDB is used to store import sessions and saved inventory records.
- Imported records remain in staging until explicitly finalized.
- Cancelling an unfinalized import discards its staged data.
- Finalization applies new, modified, and deleted record operations to the inventory collection.
- API errors are handled through centralized Express error middleware.
- No automated test suite is currently defined in the project.
- Run the frontend build and manually test the complete import and inventory workflows before deployment.
