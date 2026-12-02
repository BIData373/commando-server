-- AlterTable
ALTER TABLE "assignee_task_statuses" ADD COLUMN     "status_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill from the task's creation time
UPDATE "assignee_task_statuses" ats
SET "status_updated_at" = t."updated_at"
FROM "tasks" t
WHERE t."id" = ats."task_id";
