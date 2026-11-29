-- CreateIndex
CREATE INDEX "PublicAuthMail_expiresAt_idx" ON "PublicAuthMail"("expiresAt");

-- CreateIndex
CREATE INDEX "PublicSession_expiresAt_idx" ON "PublicSession"("expiresAt");

-- CreateIndex
CREATE INDEX "PublicVerification_expiresAt_idx" ON "PublicVerification"("expiresAt");

