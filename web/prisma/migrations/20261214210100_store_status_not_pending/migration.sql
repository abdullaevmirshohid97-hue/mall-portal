-- "pending" is for products under review only (F9); a store card is never pending.
ALTER TABLE "stores" ADD CONSTRAINT "stores_status_not_pending" CHECK ("status" <> 'pending');
