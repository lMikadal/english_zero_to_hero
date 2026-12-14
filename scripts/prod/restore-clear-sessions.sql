-- Run by restore.sh right after the dump is loaded, in the same transaction (docs/plans/login-plan.md H): a restore signs
-- every device out. A dump made before the login tables existed has no sessions table; then this does nothing.
DO $$ BEGIN IF to_regclass('public.sessions') IS NOT NULL THEN DELETE FROM public.sessions; END IF; END $$;
