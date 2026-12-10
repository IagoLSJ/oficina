-- Track the amount already received so concurrent partial payments cannot exceed an OS total.
ALTER TABLE "ServiceOrder"
ADD COLUMN "amountPaidCents" INTEGER NOT NULL DEFAULT 0;

-- A tenant can have only one open cash register, even if two operators open it at once.
CREATE UNIQUE INDEX "CashRegister_one_open_per_tenant_key"
ON "CashRegister" ("tenantId")
WHERE "closedAt" IS NULL;

-- Keep previously sent tracking links valid when a new link is generated.
DROP INDEX "PublicTrackingLink_serviceOrderId_key";
CREATE INDEX "PublicTrackingLink_tenantId_serviceOrderId_createdAt_idx"
ON "PublicTrackingLink" ("tenantId", "serviceOrderId", "createdAt");
