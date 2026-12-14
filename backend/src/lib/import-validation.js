// Shared import-row validation rules.
//
// The bulk validation route and the single-row save route both use these
// helpers so a row is checked with exactly the same rules no matter which
// endpoint touched it.

export const fieldAliases = {
    sku: ["sku", "productsku", "itemsku", "code", "productcode"],
    name: ["name", "productname", "itemname", "title"],
    barcode: ["barcode", "ean", "upc", "gtin"],
    brand: ["brand", "brandname"],
    description: ["description", "productdescription"],
    category: ["category", "categoryname", "productcategory"],
    unit: ["unit", "unitname", "uom"],
    costPrice: ["costprice", "cost", "purchaseprice", "buyingprice"],
    sellingPrice: ["sellingprice", "saleprice", "retailprice", "price"],
    quantity: ["quantity", "qty", "stock", "openingstock"],
};

export function headerKey(value) {
    return value
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, "")
        .replace(/[^a-z0-9]/g, "");
}

export function readValue(data, aliases) {
    const keys = new Set(aliases);
    for (const [key, value] of Object.entries(data ?? {})) {
        if (keys.has(headerKey(key)) && value !== null && value !== undefined) {
            return String(value).trim();
        }
    }
    return "";
}

export function normalizeLookup(value) {
    return value.trim().toLocaleLowerCase();
}

export function addError(errors, field, message) {
    errors[field] ??= [];
    errors[field].push(message);
}

export function validMoney(value) {
    return /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value);
}

export function extractRowValues(data) {
    return {
        sku: readValue(data, fieldAliases.sku),
        name: readValue(data, fieldAliases.name),
        barcode: readValue(data, fieldAliases.barcode),
        brand: readValue(data, fieldAliases.brand),
        description: readValue(data, fieldAliases.description),
        category: readValue(data, fieldAliases.category),
        unit: readValue(data, fieldAliases.unit),
        costPrice: readValue(data, fieldAliases.costPrice),
        sellingPrice: readValue(data, fieldAliases.sellingPrice),
        quantity: readValue(data, fieldAliases.quantity),
    };
}

// Validates one row once its field values and duplicate-SKU result are known.
// `duplicateSku` covers both duplicates in the uploaded file and SKUs that
// already exist in the tenant's product catalogue.
export function buildRowValidation({ values, categoryMap, unitMap, duplicateSku }) {
    const errors = {};

    if (!values.sku) addError(errors, "sku", "SKU is required.");
    if (!values.name) addError(errors, "name", "Product name is required.");

    if (!values.category) {
        addError(errors, "category", "Category is required.");
    } else if (!categoryMap.has(normalizeLookup(values.category))) {
        addError(errors, "category", `Category "${values.category}" does not exist in your business.`);
    }

    if (!values.unit) {
        addError(errors, "unit", "Unit is required.");
    } else if (!unitMap.has(normalizeLookup(values.unit))) {
        addError(errors, "unit", `Unit "${values.unit}" does not exist in your business.`);
    }

    if (!values.costPrice) {
        addError(errors, "costPrice", "Cost price is required.");
    } else if (!validMoney(values.costPrice)) {
        addError(errors, "costPrice", "Enter a non-negative amount with up to 2 decimal places.");
    }

    if (!values.sellingPrice) {
        addError(errors, "sellingPrice", "Selling price is required.");
    } else if (!validMoney(values.sellingPrice)) {
        addError(errors, "sellingPrice", "Enter a non-negative amount with up to 2 decimal places.");
    }

    if (!values.quantity) {
        addError(errors, "quantity", "Quantity is required.");
    } else if (!/^\d+$/.test(values.quantity) || !Number.isSafeInteger(Number(values.quantity)) || Number(values.quantity) > 2147483647) {
        addError(errors, "quantity", "Quantity must be a non-negative whole number.");
    }

    if (duplicateSku) {
        addError(errors, "sku", "This SKU is duplicated in the file or already exists in your products.");
    }

    const status = duplicateSku ? "DUPLICATE" : Object.keys(errors).length ? "INVALID" : "VALID";

    return {
        ...values,
        status,
        fieldErrors: Object.keys(errors).length ? errors : null,
    };
}
