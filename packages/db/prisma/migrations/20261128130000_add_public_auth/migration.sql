-- CreateEnum
CREATE TYPE "PublicAuthMailKind" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD');

-- CreateTable
CREATE TABLE "PublicUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "image" TEXT,
    "privacyAcceptedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicSession" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicAccount" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicVerification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicAuthMail" (
    "id" TEXT NOT NULL,
    "kind" "PublicAuthMailKind" NOT NULL,
    "userId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicAuthMail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PublicUser_email_key" ON "PublicUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "PublicSession_token_key" ON "PublicSession"("token");

-- CreateIndex
CREATE INDEX "PublicSession_userId_idx" ON "PublicSession"("userId");

-- CreateIndex
CREATE INDEX "PublicAccount_userId_idx" ON "PublicAccount"("userId");

-- CreateIndex
CREATE INDEX "PublicVerification_identifier_idx" ON "PublicVerification"("identifier");

-- CreateIndex
CREATE INDEX "PublicAuthMail_userId_idx" ON "PublicAuthMail"("userId");

-- AddForeignKey
ALTER TABLE "PublicSession" ADD CONSTRAINT "PublicSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "PublicUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicAccount" ADD CONSTRAINT "PublicAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "PublicUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicAuthMail" ADD CONSTRAINT "PublicAuthMail_userId_fkey" FOREIGN KEY ("userId") REFERENCES "PublicUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

