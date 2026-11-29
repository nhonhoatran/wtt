-- CreateEnum
CREATE TYPE "PlayerClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PlayerClaimKind" AS ENUM ('CLAIM_EXISTING', 'NEW_PROFILE');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "AuditActorType" ADD VALUE 'PUBLIC_USER';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "registrationClosesAt" TIMESTAMP(3),
ADD COLUMN     "registrationOpensAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PlayerClaim" (
    "id" TEXT NOT NULL,
    "publicUserId" TEXT NOT NULL,
    "kind" "PlayerClaimKind" NOT NULL DEFAULT 'CLAIM_EXISTING',
    "playerId" TEXT,
    "proposedFullName" TEXT,
    "proposedGender" "Gender",
    "proposedBirthDate" DATE,
    "proposedClub" TEXT,
    "status" "PlayerClaimStatus" NOT NULL DEFAULT 'PENDING',
    "locale" TEXT NOT NULL,
    "decisionNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Registration" (
    "id" TEXT NOT NULL,
    "registrantId" TEXT NOT NULL,
    "subEventId" TEXT NOT NULL,
    "playerAId" TEXT NOT NULL,
    "playerBId" TEXT,
    "status" "RegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "locale" TEXT NOT NULL,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "decisionNote" TEXT,
    "entryId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Registration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlayerClaim_playerId_status_idx" ON "PlayerClaim"("playerId", "status");

-- CreateIndex
CREATE INDEX "PlayerClaim_publicUserId_idx" ON "PlayerClaim"("publicUserId");

-- CreateIndex
CREATE INDEX "PlayerClaim_status_createdAt_idx" ON "PlayerClaim"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_entryId_key" ON "Registration"("entryId");

-- CreateIndex
CREATE INDEX "Registration_subEventId_status_idx" ON "Registration"("subEventId", "status");

-- CreateIndex
CREATE INDEX "Registration_registrantId_createdAt_idx" ON "Registration"("registrantId", "createdAt");

-- CreateIndex
CREATE INDEX "Registration_playerAId_idx" ON "Registration"("playerAId");

-- CreateIndex
CREATE INDEX "Registration_playerBId_idx" ON "Registration"("playerBId");

-- CreateIndex
CREATE INDEX "Registration_status_createdAt_idx" ON "Registration"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "PlayerClaim" ADD CONSTRAINT "PlayerClaim_publicUserId_fkey" FOREIGN KEY ("publicUserId") REFERENCES "PublicUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerClaim" ADD CONSTRAINT "PlayerClaim_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_registrantId_fkey" FOREIGN KEY ("registrantId") REFERENCES "PublicUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_subEventId_fkey" FOREIGN KEY ("subEventId") REFERENCES "SubEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_playerAId_fkey" FOREIGN KEY ("playerAId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_playerBId_fkey" FOREIGN KEY ("playerBId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "Entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

