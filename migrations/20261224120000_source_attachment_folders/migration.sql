-- AlterTable
ALTER TABLE "source_attachments" ADD COLUMN "folder_key" TEXT,
ALTER COLUMN "key" DROP NOT NULL;
