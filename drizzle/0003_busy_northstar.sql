ALTER TABLE "forward_attempts" ADD COLUMN "chain_id" uuid;
--> statement-breakpoint
UPDATE "forward_attempts" SET "chain_id" = "id" WHERE "chain_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "forward_attempts" ALTER COLUMN "chain_id" SET NOT NULL;
