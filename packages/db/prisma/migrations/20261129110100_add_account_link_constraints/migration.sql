-- Prisma cannot model WHERE/CHECK, so these constraints live only in SQL (same rule as *_single_default).
-- NULL playerId rows (pending NEW_PROFILE) never collide in either partial unique (NULLs are distinct).
CREATE UNIQUE INDEX "PlayerClaim_player_approved_key" ON "PlayerClaim"("playerId") WHERE "status" = 'APPROVED';

CREATE UNIQUE INDEX "PlayerClaim_user_player_active_key" ON "PlayerClaim"("publicUserId", "playerId") WHERE "status" IN ('PENDING', 'APPROVED');

ALTER TABLE "PlayerClaim" ADD CONSTRAINT "PlayerClaim_kind_shape_check" CHECK (
  ("kind" = 'CLAIM_EXISTING' AND "playerId" IS NOT NULL AND "proposedFullName" IS NULL AND "proposedGender" IS NULL AND "proposedBirthDate" IS NULL AND "proposedClub" IS NULL)
  OR ("kind" = 'NEW_PROFILE' AND "proposedFullName" IS NOT NULL));

ALTER TABLE "PlayerClaim" ADD CONSTRAINT "PlayerClaim_new_profile_state_check" CHECK ("kind" <> 'NEW_PROFILE' OR (
  ("status" = 'PENDING' AND "playerId" IS NULL AND "proposedGender" IS NOT NULL AND "proposedBirthDate" IS NOT NULL)
  OR ("status" = 'REJECTED' AND "playerId" IS NULL AND "proposedGender" IS NULL AND "proposedBirthDate" IS NULL)
  OR ("status" IN ('APPROVED', 'REVOKED', 'CANCELLED') AND "playerId" IS NOT NULL AND "proposedGender" IS NULL AND "proposedBirthDate" IS NULL)));

ALTER TABLE "Registration" ADD CONSTRAINT "Registration_pair_order_check" CHECK ("playerBId" IS NULL OR "playerAId" < "playerBId");

ALTER TABLE "Event" ADD CONSTRAINT "Event_registration_window_check" CHECK (
  ("registrationOpensAt" IS NULL) = ("registrationClosesAt" IS NULL)
  AND ("registrationOpensAt" IS NULL OR "registrationOpensAt" < "registrationClosesAt"));
