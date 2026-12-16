ALTER TABLE "Automation"
  ADD COLUMN "afterCaptureLinkButtonLabelEn" TEXT,
  ADD COLUMN "afterCaptureLinkButtonLabelEs" TEXT,
  ADD COLUMN "afterCaptureRequireFollow" BOOLEAN NOT NULL DEFAULT false;
