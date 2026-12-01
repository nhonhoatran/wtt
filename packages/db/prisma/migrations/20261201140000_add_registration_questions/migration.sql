-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "registrationQuestions" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "answers" JSONB;

-- Shape guards: both columns hold a JSON array (answers may also be NULL); item shape is validated by the API.
ALTER TABLE "Event" ADD CONSTRAINT "Event_registrationQuestions_array_check"
  CHECK (jsonb_typeof("registrationQuestions") = 'array' AND jsonb_array_length("registrationQuestions") <= 10);
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_answers_array_check"
  CHECK ("answers" IS NULL OR (jsonb_typeof("answers") = 'array' AND jsonb_array_length("answers") <= 10));
