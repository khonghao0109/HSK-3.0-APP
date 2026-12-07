-- M7.4c4 (docs/ai/chat-spec.md §4, §6.1, §8; Q397): two nullable columns.
-- `AiConversation.scenario`: what the learner typed to open a roleplay, kept so
-- every later turn sends it. Learner-owned text: exported, and deleted with the
-- conversation and by account anonymization (row deletes that already exist).
-- `AiTurn.ragCalledAt`: set right before rag-api is called, so the sweep of
-- stale reservations never refunds a turn the provider may have received.
-- Additive only: existing rows keep NULL in both, so there is no backfill and
-- no preflight.

-- AlterTable
ALTER TABLE "AiConversation" ADD COLUMN     "scenario" TEXT;

-- AlterTable
ALTER TABLE "AiTurn" ADD COLUMN     "ragCalledAt" TIMESTAMP(3);

-- Integrity rules Prisma cannot express.
ALTER TABLE "AiConversation"
  ADD CONSTRAINT "AiConversation_scenario_length_check" CHECK ("scenario" IS NULL OR char_length("scenario") BETWEEN 1 AND 200),
  ADD CONSTRAINT "AiConversation_scenario_roleplay_only_check" CHECK ("scenario" IS NULL OR "kind" = 'roleplay');
