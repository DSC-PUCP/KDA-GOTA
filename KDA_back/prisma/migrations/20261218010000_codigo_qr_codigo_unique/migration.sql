-- Preflight duplicate codes before applying this migration:
-- SELECT codigo, COUNT(*) AS cantidad
-- FROM "CodigoQR"
-- GROUP BY codigo
-- HAVING COUNT(*) > 1;
--
-- Creating this index fails safely if duplicates exist; it does not delete or
-- rewrite existing QR records. Resolve duplicates deliberately before retrying.
CREATE UNIQUE INDEX "CodigoQR_codigo_key" ON "CodigoQR"("codigo");
