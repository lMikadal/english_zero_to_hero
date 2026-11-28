// Which stack is this server? The owner runs the real app (make prod, project ezh_prod) and trial stacks next to it (dev,
// stage, e2e, ci); a trial must never be mistaken for the real one. Every stack says what it is in APP_STACK:
// - `real`: the real app. Only the Makefile writes it, and only for the project ezh_prod.
// - anything else, or nothing: a trial. Missing means TRIAL on purpose: a marker too many on the real app is a nuisance
//   that is noticed at once; a marker missing on a trial is how a day of learning ends up in the wrong database.
// Not NODE_ENV: stage and e2e are production builds of the same image. Read at request time on the server (the root layout
// is dynamic), never at build time: one Dockerfile builds the image of every stack.
export type TrialStack = {
  /** The stack's own name when it is a plain short one (dev, stage, e2e, ci ...), else null. */
  name: string | null;
};

const REAL = "real";
const PLAIN_NAME = /^[a-z0-9][a-z0-9_-]{0,15}$/;

/** null = the real app (show nothing); otherwise the trial stack this server belongs to. */
export function trialStack(env: Readonly<Record<string, string | undefined>>): TrialStack | null {
  const value = (env.APP_STACK ?? "").trim();
  if (value === REAL) return null;
  return { name: PLAIN_NAME.test(value) ? value : null };
}
