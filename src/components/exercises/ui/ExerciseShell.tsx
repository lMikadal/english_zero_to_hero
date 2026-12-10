import { useContext, type FormEvent, type ReactNode } from "react";
import { CheckSlotContext, EXERCISE_FORM_ID } from "./CheckButton";

/**
 * Root of every exercise: a column that fills the step. With `onSubmit` it is a <form> (Enter submits) and the reload is
 * prevented here. In a player the check button is drawn in the bottom bar, outside the form, and joins it by id (the `form`
 * attribute, CheckButton): the player shows one exercise at a time, so one fixed id is unique there. Elsewhere the button
 * stays inside and the form needs no id.
 */
export function ExerciseShell({ children, onSubmit }: { children: ReactNode; onSubmit?: () => void }) {
  const inPlayer = useContext(CheckSlotContext) !== undefined;
  const cls = "flex flex-1 flex-col gap-4";
  if (!onSubmit) return <section className={cls}>{children}</section>;
  return (
    <form id={inPlayer ? EXERCISE_FORM_ID : undefined} className={cls} onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
      {children}
    </form>
  );
}
