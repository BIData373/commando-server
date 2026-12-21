-- AlterTable: the draft state moves from the source to its tasks.
ALTER TABLE "tasks" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;

-- Tasks that were hidden because their source was a draft stay hidden until they are published.
UPDATE "tasks" AS t
SET "draft" = true
FROM "sources" AS s
WHERE t."source_id" = s."id" AND s."draft" = true;

-- AlterTable
ALTER TABLE "sources" DROP COLUMN "draft";
