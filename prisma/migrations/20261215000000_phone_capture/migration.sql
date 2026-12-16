-- AlterTable
ALTER TABLE "Automation" ALTER COLUMN "isActive" SET DEFAULT false;

ALTER TABLE "Automation" ADD COLUMN "afterCaptureLinkUrl" TEXT, ADD COLUMN "afterCaptureMessageEn" TEXT, ADD COLUMN "afterCaptureMessageEs" TEXT;
ALTER TABLE "DmLog" ADD COLUMN "sourceMediaId" TEXT;

-- CreateTable
CREATE TABLE "CaptureSettings" (
    "id" TEXT NOT NULL,
    "accountId" TEXT,
    "pageId" TEXT,
    "automationId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "language" TEXT NOT NULL DEFAULT 'en',
    "confirmEn" TEXT,
    "confirmEs" TEXT,
    "askEn" TEXT,
    "askEs" TEXT,
    "url" TEXT,
    "secret" TEXT,

    CONSTRAINT "CaptureSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhoneLead" (
    "id" TEXT NOT NULL,
    "contactId" TEXT,
    "pageId" TEXT,
    "recipientId" TEXT NOT NULL,
    "automationId" TEXT,
    "keyword" TEXT,
    "mediaId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "handoff" BOOLEAN NOT NULL DEFAULT false,
    "phone" TEXT,
    "reply" TEXT,
    "messageId" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "repliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "afterCaptureLinkUrl" TEXT,
    "afterCaptureLinkSent" BOOLEAN,
    "webhookPending" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PhoneLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CaptureSettings_accountId_key" ON "CaptureSettings"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "CaptureSettings_pageId_key" ON "CaptureSettings"("pageId");

-- CreateIndex
CREATE UNIQUE INDEX "CaptureSettings_automationId_key" ON "CaptureSettings"("automationId");

-- CreateIndex
CREATE UNIQUE INDEX "PhoneLead_contactId_key" ON "PhoneLead"("contactId");

-- CreateIndex
CREATE INDEX "PhoneLead_webhookPending_idx" ON "PhoneLead"("webhookPending");

-- CreateIndex
CREATE UNIQUE INDEX "PhoneLead_pageId_recipientId_key" ON "PhoneLead"("pageId", "recipientId");

-- AddForeignKey
ALTER TABLE "CaptureSettings" ADD CONSTRAINT "CaptureSettings_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureSettings" ADD CONSTRAINT "CaptureSettings_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "MessengerPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureSettings" ADD CONSTRAINT "CaptureSettings_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhoneLead" ADD CONSTRAINT "PhoneLead_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhoneLead" ADD CONSTRAINT "PhoneLead_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "MessengerPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Prevent cross-account ambiguity between Instagram and Facebook records.
ALTER TABLE "CaptureSettings" ADD CONSTRAINT "CaptureSettings_one_owner"
  CHECK (num_nonnulls("accountId", "pageId", "automationId") = 1);
ALTER TABLE "PhoneLead" ADD CONSTRAINT "PhoneLead_one_owner"
  CHECK (num_nonnulls("contactId", "pageId") = 1);
