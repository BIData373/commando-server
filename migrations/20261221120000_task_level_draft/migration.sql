-- AlterTable: the draft state moves from the source to its tasks.
ALTER TABLE "tasks" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;

-- Tasks that were hidden because their source was a draft stay hidden until they are published.
UPDATE "tasks" AS t
SET "draft" = true
FROM "sources" AS s
WHERE t."source_id" = s."id" AND s."draft" = true;

-- AlterTable
ALTER TABLE "sources" DROP COLUMN "draft";

-- AlterTable: a task remembers the document it was extracted from.
ALTER TABLE "tasks" ADD COLUMN "source_attachment_id" INTEGER;

-- An existing draft came from its source's latest extracted document.
UPDATE "tasks" AS t
SET "source_attachment_id" = (
  SELECT a."id"
  FROM "source_attachments" AS a
  WHERE a."source_id" = t."source_id" AND a."extraction_status" IS NOT NULL
  ORDER BY a."id" DESC
  LIMIT 1
)
WHERE t."draft" = true;

-- CreateIndex
CREATE INDEX "tasks_source_attachment_id_idx" ON "tasks"("source_attachment_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_source_attachment_id_fkey" FOREIGN KEY ("source_attachment_id") REFERENCES "source_attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
