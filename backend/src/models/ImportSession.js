import mongoose from "mongoose";

// Defines the structure of an individual imported inventory row during staging.
const stagedRecordSchema = new mongoose.Schema(
  {
    rowId: {
      type: String,
      required: true,
    },

    sku: { type: String, default: "" },
    productName: { type: String, default: "" },
    category: { type: String, default: "" },
    brand: { type: String, default: "" },
    costPrice: { type: String, default: "" },
    sellingPrice: { type: String, default: "" },
    quantity: { type: String, default: "" },
    warehouse: { type: String, default: "" },
    supplier: { type: String, default: "" },
    status: { type: String, default: "" },

    action: {
      type: String,
      enum: ["new", "unchanged", "modified", "deleted"],
      default: "new",
    },

    originalInventoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Inventory",
      default: null,
    },

    validationErrors: [
      {
        field: String,
        message: String,
      },
    ],
  },
  {
    _id: false,
  }
);


// Defines an import session containing all staged rows and tracks the overall import status.
const importSessionSchema = new mongoose.Schema(
  {
    fileName: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: ["editing", "validated", "finalized", "cancelled"],
      default: "editing",
    },

    totalRecords: {
      type: Number,
      default: 0,
    },

    records: {
      type: [stagedRecordSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

const ImportSession = mongoose.model(
  "ImportSession",
  importSessionSchema
);

export default ImportSession;
