-- M2.1e (Q448-Q452): Google/Facebook identities and one-time sign-in state.
-- Additive only (runbook §46).

-- CreateEnum
CREATE TYPE "AuthProvider" AS ENUM ('google', 'facebook');

-- CreateTable
CREATE TABLE "AuthIdentity" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "provider" "AuthProvider" NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "providerVerifiedEmail" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthLoginState" (
    "id" SERIAL NOT NULL,
    "stateHash" CHAR(64) NOT NULL,
    "provider" "AuthProvider" NOT NULL,
    "intent" VARCHAR(10) NOT NULL,
    "client" VARCHAR(10) NOT NULL,
    "bindingHash" CHAR(64) NOT NULL,
    "codeVerifier" VARCHAR(128) NOT NULL,
    "nonce" VARCHAR(64) NOT NULL,
    "returnUrl" VARCHAR(200),
    "acceptedDocuments" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "handoffHash" CHAR(64),
    "handoffExpiresAt" TIMESTAMP(3),
    "identitySubject" VARCHAR(255),
    "identityEmail" VARCHAR(320),
    "identityVerified" BOOLEAN,
    "identityTrusted" BOOLEAN,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthLoginState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthIdentity_provider_subject_key" ON "AuthIdentity"("provider", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "AuthIdentity_userId_provider_key" ON "AuthIdentity"("userId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthLoginState_stateHash_key" ON "OAuthLoginState"("stateHash");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthLoginState_handoffHash_key" ON "OAuthLoginState"("handoffHash");

-- CreateIndex
CREATE INDEX "OAuthLoginState_expiresAt_idx" ON "OAuthLoginState"("expiresAt");

-- CreateIndex
CREATE INDEX "OAuthLoginState_handoffExpiresAt_idx" ON "OAuthLoginState"("handoffExpiresAt");

-- AddForeignKey
ALTER TABLE "AuthIdentity" ADD CONSTRAINT "AuthIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthLoginState" ADD CONSTRAINT "OAuthLoginState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "OAuthLoginState"
  ADD CONSTRAINT "OAuthLoginState_intent_check" CHECK (intent IN ('signin', 'signup')),
  ADD CONSTRAINT "OAuthLoginState_client_check" CHECK (client IN ('web', 'mobile'));
