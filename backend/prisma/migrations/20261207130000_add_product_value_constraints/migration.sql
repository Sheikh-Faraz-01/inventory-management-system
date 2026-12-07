ALTER TABLE "Product"
ADD CONSTRAINT "Product_costPrice_nonnegative"
CHECK ("costPrice" >= 0);

ALTER TABLE "Product"
ADD CONSTRAINT "Product_sellingPrice_nonnegative"
CHECK ("sellingPrice" >= 0);

ALTER TABLE "Product"
ADD CONSTRAINT "Product_quantity_nonnegative"
CHECK ("quantity" >= 0);