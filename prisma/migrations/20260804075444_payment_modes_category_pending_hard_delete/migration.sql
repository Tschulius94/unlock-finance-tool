-- AlterTable
ALTER TABLE "CategoryProposal" ADD COLUMN     "parentIsNew" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "categoryPending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "paymentAuthorizedConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "paymentInfoPath" TEXT,
ADD COLUMN     "paymentMode" TEXT NOT NULL DEFAULT 'reimbursement';

-- AlterTable
ALTER TABLE "Income" ADD COLUMN     "categoryPending" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "RecurringExpense" ADD COLUMN     "paymentMode" TEXT NOT NULL DEFAULT 'reimbursement';

-- Backfill: rows that never needed a reimbursement were paid from the
-- association account directly, which is exactly the "already_paid" mode.
-- Everything else keeps the "reimbursement" default.
UPDATE "Expense" SET "paymentMode" = 'already_paid' WHERE "reimbursementNeeded" = false;
UPDATE "RecurringExpense" SET "paymentMode" = 'already_paid' WHERE "reimbursementNeeded" = false;
