-- Public "Contact us" form store. The API (backend/controllers/contactController.js, model Contact -> table `contacts`) has always
-- written here, but no migration created the table, so on a database built from migrations every submission failed with a 500.
-- OWNER-RUN, additive and idempotent. If the hosted database already has this table, the statements are no-ops.
-- Only the backend (service role) reads or writes it; no client policy exists.
CREATE TABLE IF NOT EXISTS public.contacts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        varchar(100)  NOT NULL,
  email       varchar(254)  NOT NULL,
  subject     varchar(150)  NOT NULL,
  message     text          NOT NULL CHECK (char_length(message) <= 5000),
  read        boolean       NOT NULL DEFAULT false,
  created_at  timestamptz   NOT NULL DEFAULT now(),
  updated_at  timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contacts_created_at ON public.contacts (created_at DESC);
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contacts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.contacts TO service_role;
COMMENT ON TABLE public.contacts IS 'Public contact-form messages. Server reads and writes with the service role only.';
