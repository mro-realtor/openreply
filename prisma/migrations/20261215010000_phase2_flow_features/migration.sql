ALTER TABLE "Contact" ADD COLUMN "language" TEXT;
ALTER TABLE "Contact" ADD COLUMN "choiceAutomationId" TEXT;
ALTER TABLE "Contact" ADD COLUMN "choiceAt" TIMESTAMP(3);
ALTER TABLE "Contact" ADD COLUMN "choiceRetry" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Contact" ADD COLUMN "choiceTestRun" TEXT;
ALTER TABLE "Contact" ADD COLUMN "testFollowId" TEXT;
ALTER TABLE "Contact" ADD COLUMN "choiceMessageId" TEXT;
ALTER TABLE "Automation" ADD COLUMN "languageChoice" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Automation" ADD COLUMN "defaultLanguage" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "Automation" ADD COLUMN "dmMessageEs" TEXT;
ALTER TABLE "SequenceEnrollment" ADD COLUMN "testRecipient" TEXT;
ALTER TABLE "PhoneLead" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "FlowCode" (
  "kind" TEXT NOT NULL,
  "flowId" TEXT NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  PRIMARY KEY ("kind", "flowId")
);
