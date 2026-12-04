-- CreateEnum
CREATE TYPE "FormPurpose" AS ENUM ('EVENT_REGISTRATION', 'PROGRAM_ADMISSION', 'SURVEY', 'DATA_COLLECTION', 'RESEARCH_CALL', 'GENERAL');

-- CreateEnum
CREATE TYPE "FormFieldType" AS ENUM ('TEXT', 'TEXTAREA', 'EMAIL', 'PHONE', 'NUMBER', 'SELECT', 'RADIO', 'CHECKBOX', 'DATE', 'URL');

-- CreateEnum
CREATE TYPE "FormSubmissionStatus" AS ENUM ('NEW', 'REVIEWED', 'CONFIRMED', 'WAITLISTED', 'ARCHIVED', 'SPAM');

-- AlterTable
ALTER TABLE "ProgramEvent" ADD COLUMN "registrationFormId" TEXT;

-- CreateTable
CREATE TABLE "FormDefinition" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "purpose" "FormPurpose" NOT NULL DEFAULT 'GENERAL',
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "submitButtonLabel" TEXT NOT NULL DEFAULT 'Submit Response',
    "successMessage" TEXT,
    "maxSubmissions" INTEGER,
    "closesAt" TIMESTAMPTZ(3),
    "sendConfirmationEmail" BOOLEAN NOT NULL DEFAULT true,
    "sendAdminNotification" BOOLEAN NOT NULL DEFAULT true,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FormDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormField" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fieldType" "FormFieldType" NOT NULL DEFAULT 'TEXT',
    "placeholder" TEXT,
    "helpText" TEXT,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "optionsJson" JSONB,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FormField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormSubmission" (
    "id" TEXT NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "eventId" TEXT,
    "programId" TEXT,
    "submitterName" TEXT,
    "submitterEmail" TEXT,
    "answersJson" JSONB NOT NULL,
    "status" "FormSubmissionStatus" NOT NULL DEFAULT 'NEW',
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FormDefinition_slug_key" ON "FormDefinition"("slug");

-- CreateIndex
CREATE INDEX "FormDefinition_status_idx" ON "FormDefinition"("status");

-- CreateIndex
CREATE INDEX "FormDefinition_purpose_idx" ON "FormDefinition"("purpose");

-- CreateIndex
CREATE INDEX "FormField_formId_orderIndex_idx" ON "FormField"("formId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "FormField_formId_key_key" ON "FormField"("formId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "FormSubmission_referenceNumber_key" ON "FormSubmission"("referenceNumber");

-- CreateIndex
CREATE INDEX "FormSubmission_formId_createdAt_idx" ON "FormSubmission"("formId", "createdAt");

-- CreateIndex
CREATE INDEX "FormSubmission_eventId_status_idx" ON "FormSubmission"("eventId", "status");

-- CreateIndex
CREATE INDEX "FormSubmission_status_idx" ON "FormSubmission"("status");

-- CreateIndex
CREATE INDEX "FormSubmission_submitterEmail_idx" ON "FormSubmission"("submitterEmail");

-- CreateIndex
CREATE INDEX "ProgramEvent_registrationFormId_idx" ON "ProgramEvent"("registrationFormId");

-- AddForeignKey
ALTER TABLE "ProgramEvent" ADD CONSTRAINT "ProgramEvent_registrationFormId_fkey" FOREIGN KEY ("registrationFormId") REFERENCES "FormDefinition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormField" ADD CONSTRAINT "FormField_formId_fkey" FOREIGN KEY ("formId") REFERENCES "FormDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_formId_fkey" FOREIGN KEY ("formId") REFERENCES "FormDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ProgramEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE SET NULL ON UPDATE CASCADE;
