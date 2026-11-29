-- A withdrawn Entry can be re-confirmed by a later registration, so several Registrations may reference one Entry.
DROP INDEX "Registration_entryId_key";

CREATE INDEX "Registration_entryId_idx" ON "Registration"("entryId");
