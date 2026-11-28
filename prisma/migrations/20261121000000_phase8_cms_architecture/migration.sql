CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "PerspectiveType" AS ENUM ('COMMENTARY', 'POLICY_BRIEF', 'EXPERT_PERSPECTIVE', 'INSTITUTIONAL_STATEMENT', 'BLOG_POST');
CREATE TYPE "EventFormat" AS ENUM ('IN_PERSON', 'VIRTUAL', 'HYBRID');
CREATE TYPE "EventStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

CREATE TABLE "Perspective" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "type" "PerspectiveType" NOT NULL DEFAULT 'COMMENTARY',
    "excerpt" TEXT NOT NULL,
    "contentJson" JSONB NOT NULL,
    "contentHtml" TEXT,
    "readingTimeMinutes" INTEGER NOT NULL DEFAULT 5,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ(3),
    "scheduledAt" TIMESTAMPTZ(3),
    "publishingClaimedAt" TIMESTAMPTZ(3),
    "publishingWorkerId" TEXT,
    "publishAttempts" INTEGER NOT NULL DEFAULT 0,
    "lastPublishError" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "canonicalUrl" TEXT,
    "authorId" TEXT,
    "institutionalByline" TEXT,
    "coverImageAssetId" TEXT,
    "ogImageAssetId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Perspective_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PerspectiveTag" (
    "perspectiveId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    CONSTRAINT "PerspectiveTag_pkey" PRIMARY KEY ("perspectiveId","tagId")
);

CREATE TABLE "Program" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "subtitle" TEXT,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "coverImageAssetId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProgramEvent" (
    "id" TEXT NOT NULL,
    "programId" TEXT,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "descriptionJson" JSONB,
    "descriptionHtml" TEXT,
    "format" "EventFormat" NOT NULL DEFAULT 'HYBRID',
    "locationName" TEXT,
    "locationAddress" TEXT,
    "virtualMeetingUrl" TEXT,
    "isVirtualUrlPrivate" BOOLEAN NOT NULL DEFAULT true,
    "internalNotes" TEXT,
    "registrationUrl" TEXT,
    "registrationDeadline" TIMESTAMPTZ(3),
    "startDateTime" TIMESTAMPTZ(3) NOT NULL,
    "endDateTime" TIMESTAMPTZ(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "capacity" INTEGER,
    "isCancelled" BOOLEAN NOT NULL DEFAULT false,
    "eventStatus" "EventStatus" NOT NULL DEFAULT 'SCHEDULED',
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ProgramEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SiteContent" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "description" TEXT,
    "publishedVersion" INTEGER NOT NULL DEFAULT 0,
    "publishedJson" JSONB,
    "publishedAt" TIMESTAMPTZ(3),
    "publishedById" TEXT,
    "draftVersion" INTEGER NOT NULL DEFAULT 1,
    "draftJson" JSONB NOT NULL,
    "draftUpdatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draftUpdatedById" TEXT,
    "lockVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "SiteContent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SiteContentHistory" (
    "id" TEXT NOT NULL,
    "siteContentId" TEXT NOT NULL,
    "publishedVersion" INTEGER NOT NULL,
    "contentJson" JSONB NOT NULL,
    "changeSummary" TEXT,
    "restoredFromVersion" INTEGER,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SiteContentHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RedirectRule" (
    "id" TEXT NOT NULL,
    "sourcePath" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL DEFAULT 301,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "hitCount" INTEGER NOT NULL DEFAULT 0,
    "lastHitAt" TIMESTAMPTZ(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "RedirectRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Perspective_slug_key" ON "Perspective"("slug");
CREATE INDEX "Perspective_status_publishedAt_idx" ON "Perspective"("status", "publishedAt");
CREATE INDEX "Perspective_type_idx" ON "Perspective"("type");
CREATE INDEX "Perspective_authorId_idx" ON "Perspective"("authorId");
CREATE INDEX "Perspective_scheduledAt_idx" ON "Perspective"("scheduledAt");

CREATE INDEX "PerspectiveTag_tagId_idx" ON "PerspectiveTag"("tagId");
CREATE INDEX "PerspectiveTag_perspectiveId_idx" ON "PerspectiveTag"("perspectiveId");

CREATE UNIQUE INDEX "Program_slug_key" ON "Program"("slug");
CREATE INDEX "Program_status_idx" ON "Program"("status");
CREATE INDEX "Program_featured_idx" ON "Program"("featured");

CREATE UNIQUE INDEX "ProgramEvent_slug_key" ON "ProgramEvent"("slug");
CREATE INDEX "ProgramEvent_programId_idx" ON "ProgramEvent"("programId");
CREATE INDEX "ProgramEvent_status_startDateTime_idx" ON "ProgramEvent"("status", "startDateTime");
CREATE INDEX "ProgramEvent_eventStatus_idx" ON "ProgramEvent"("eventStatus");

CREATE UNIQUE INDEX "SiteContent_key_key" ON "SiteContent"("key");
CREATE INDEX "SiteContent_group_idx" ON "SiteContent"("group");

CREATE UNIQUE INDEX "SiteContentHistory_siteContentId_publishedVersion_key" ON "SiteContentHistory"("siteContentId", "publishedVersion");
CREATE INDEX "SiteContentHistory_siteContentId_idx" ON "SiteContentHistory"("siteContentId");

CREATE UNIQUE INDEX "RedirectRule_sourcePath_key" ON "RedirectRule"("sourcePath");
CREATE INDEX "RedirectRule_isActive_idx" ON "RedirectRule"("isActive");

ALTER TABLE "Perspective" ADD CONSTRAINT "Perspective_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Author"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Perspective" ADD CONSTRAINT "Perspective_coverImageAssetId_fkey" FOREIGN KEY ("coverImageAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Perspective" ADD CONSTRAINT "Perspective_ogImageAssetId_fkey" FOREIGN KEY ("ogImageAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PerspectiveTag" ADD CONSTRAINT "PerspectiveTag_perspectiveId_fkey" FOREIGN KEY ("perspectiveId") REFERENCES "Perspective"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PerspectiveTag" ADD CONSTRAINT "PerspectiveTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Program" ADD CONSTRAINT "Program_coverImageAssetId_fkey" FOREIGN KEY ("coverImageAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProgramEvent" ADD CONSTRAINT "ProgramEvent_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SiteContent" ADD CONSTRAINT "SiteContent_draftUpdatedById_fkey" FOREIGN KEY ("draftUpdatedById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteContent" ADD CONSTRAINT "SiteContent_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SiteContentHistory" ADD CONSTRAINT "SiteContentHistory_siteContentId_fkey" FOREIGN KEY ("siteContentId") REFERENCES "SiteContent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SiteContentHistory" ADD CONSTRAINT "SiteContentHistory_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "RedirectRule" ADD CONSTRAINT "RedirectRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ProgramEvent" ADD CONSTRAINT "ProgramEvent_endDateTime_gt_startDateTime" CHECK ("endDateTime" > "startDateTime");
ALTER TABLE "ProgramEvent" ADD CONSTRAINT "ProgramEvent_capacity_positive" CHECK ("capacity" IS NULL OR "capacity" > 0);
ALTER TABLE "ProgramEvent" ADD CONSTRAINT "ProgramEvent_registrationDeadline_valid" CHECK ("registrationDeadline" IS NULL OR "registrationDeadline" <= "startDateTime");

ALTER TABLE "Perspective" ADD CONSTRAINT "Perspective_readingTimeMinutes_positive" CHECK ("readingTimeMinutes" > 0);
ALTER TABLE "Perspective" ADD CONSTRAINT "Perspective_published_lifecycle_check" CHECK ("status" != 'PUBLISHED' OR "publishedAt" IS NOT NULL);

ALTER TABLE "RedirectRule" ADD CONSTRAINT "RedirectRule_statusCode_valid" CHECK ("statusCode" IN (301, 302, 307, 308));
ALTER TABLE "RedirectRule" ADD CONSTRAINT "RedirectRule_sourcePath_nonempty" CHECK (length(trim("sourcePath")) > 0);
ALTER TABLE "RedirectRule" ADD CONSTRAINT "RedirectRule_destination_nonempty" CHECK (length(trim("destination")) > 0);
ALTER TABLE "RedirectRule" ADD CONSTRAINT "RedirectRule_no_self_redirect" CHECK ("sourcePath" != "destination");

ALTER TABLE "SiteContent" ADD CONSTRAINT "SiteContent_versions_positive" CHECK ("publishedVersion" >= 0 AND "draftVersion" >= 1 AND "lockVersion" >= 1);
ALTER TABLE "SiteContent" ADD CONSTRAINT "SiteContent_published_state_check" CHECK ("publishedVersion" = 0 OR ("publishedJson" IS NOT NULL AND "publishedAt" IS NOT NULL));

CREATE OR REPLACE FUNCTION trg_enforce_site_content_history_immutability()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'SiteContentHistory records are strictly immutable and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "check_site_content_history_immutable"
BEFORE UPDATE OR DELETE ON "SiteContentHistory"
FOR EACH ROW EXECUTE FUNCTION trg_enforce_site_content_history_immutability();

CREATE INDEX "Perspective_fts_idx" ON "Perspective"
USING GIN (to_tsvector('english', "title" || ' ' || "excerpt" || ' ' || coalesce("contentHtml", '')));

