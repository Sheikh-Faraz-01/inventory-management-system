CREATE TABLE "ProductDraft" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductDraft_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProductDraft_tenantId_userId_updatedAt_idx"
    ON "ProductDraft"("tenantId", "userId", "updatedAt");

ALTER TABLE "ProductDraft"
    ADD CONSTRAINT "ProductDraft_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductDraft"
    ADD CONSTRAINT "ProductDraft_tenantId_userId_fkey"
    FOREIGN KEY ("tenantId", "userId") REFERENCES "User"("tenantId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;
