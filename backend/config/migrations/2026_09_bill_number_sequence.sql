-- generateBillNumber() previously computed the next bill number as
-- COUNT(*) + 1 over existing bill_number rows. That collides with an
-- existing row the moment any row matching the pattern has been deleted
-- (a cancelled test order, a manual cleanup, etc.) leaving a gap: COUNT()
-- drops, but the highest number already issued doesn't, so the recomputed
-- "next" number can already belong to a row that's still there. Postgres
-- sequences don't have this problem (concurrency-safe, gaps are fine,
-- never reissues a number), so bill numbering now comes from these instead.
CREATE SEQUENCE IF NOT EXISTS bill_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS preorder_bill_number_seq START 1;

-- Fast-forward each sequence past whatever the old COUNT(*)+1 scheme already
-- issued, so the very first number handed out under the new scheme can't
-- collide with an existing row. Safe to re-run; a no-op on a fresh database.
DO $$
DECLARE
  max_bill int;
  max_preorder int;
BEGIN
  SELECT MAX((regexp_match(bill_number, '^SG\d{4}-(\d+)$'))[1]::int) INTO max_bill
    FROM orders WHERE bill_number ~ '^SG\d{4}-\d+$';
  IF max_bill IS NOT NULL THEN
    PERFORM setval('bill_number_seq', max_bill, true);
  END IF;

  SELECT MAX((regexp_match(bill_number, '^SG\d{4}-PO-(\d+)$'))[1]::int) INTO max_preorder
    FROM orders WHERE bill_number ~ '^SG\d{4}-PO-\d+$';
  IF max_preorder IS NOT NULL THEN
    PERFORM setval('preorder_bill_number_seq', max_preorder, true);
  END IF;
END $$;
