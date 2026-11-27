-- A WearLog records what was worn, not the current existence of a saved outfit.
-- Keep user ownership (and account-deletion cascade), but retain history when an outfit is deleted.
ALTER TABLE "WearLog" DROP CONSTRAINT "WearLog_outfitId_fkey";
