-- CreateTable
CREATE TABLE "Friendship" (
    "askerId" INTEGER NOT NULL,
    "askedId" INTEGER NOT NULL,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),

    CONSTRAINT "Friendship_pkey" PRIMARY KEY ("askerId","askedId")
);

-- CreateIndex
CREATE INDEX "Friendship_askedId_idx" ON "Friendship"("askedId");

-- AddForeignKey
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_askerId_fkey" FOREIGN KEY ("askerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_askedId_fkey" FOREIGN KEY ("askedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
