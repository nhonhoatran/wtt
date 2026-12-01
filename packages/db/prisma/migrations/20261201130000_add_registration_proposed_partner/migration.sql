-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "partnerBirthDate" DATE,
ADD COLUMN     "partnerClub" TEXT,
ADD COLUMN     "partnerFullName" TEXT,
ADD COLUMN     "partnerGender" "Gender";

-- Typed doubles partner (no Player yet): all four NULL, or a name with gender + birth date while PENDING
-- (and no second player yet), and gender + birth date erased once the request left PENDING.
ALTER TABLE "Registration"
  ADD CONSTRAINT "Registration_partner_shape_check" CHECK (
    ("partnerFullName" IS NULL AND "partnerGender" IS NULL AND "partnerBirthDate" IS NULL AND "partnerClub" IS NULL)
    OR ("partnerFullName" IS NOT NULL AND (
      ("status" = 'PENDING' AND "playerBId" IS NULL AND "partnerGender" IS NOT NULL AND "partnerBirthDate" IS NOT NULL)
      OR ("status" <> 'PENDING' AND "partnerGender" IS NULL AND "partnerBirthDate" IS NULL)
    ))
  );
