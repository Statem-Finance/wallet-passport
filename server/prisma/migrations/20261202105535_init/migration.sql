-- CreateTable
CREATE TABLE "programme" (
    "id" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stamp_label" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "threshold_amount" DECIMAL(14,2) NOT NULL,
    "published_rule" TEXT NOT NULL,
    "basis_note" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "source_name" TEXT NOT NULL,
    "verified_date" DATE NOT NULL,
    "source_kind" TEXT NOT NULL DEFAULT 'secondary',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "programme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "result" (
    "id" TEXT NOT NULL,
    "address_set_hash" TEXT NOT NULL,
    "chains" TEXT[],
    "stamps_met" TEXT[],
    "ladder" TEXT[],
    "next_programme_id" TEXT,
    "progress_percent" INTEGER,
    "stamps_met_jan" INTEGER,
    "year_status" TEXT NOT NULL DEFAULT 'pending',
    "show_address" BOOLEAN NOT NULL DEFAULT false,
    "display_address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "result_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "result_address_set_hash_key" ON "result"("address_set_hash");
