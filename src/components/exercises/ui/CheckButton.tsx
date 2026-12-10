import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { buttonClass } from "@/components/ui/button-styles";

/** The label of every exercise's own check button. The checkpoint player provides "ยืนยันคำตอบ" (no right/wrong is shown there). */
export const CheckLabelContext = createContext("ตรวจคำตอบ");

/**
 * Where a player wants the check button drawn: an element in its fixed bottom bar (PlayerFrame), so the main action stays
 * at the same spot on every step however long the exercise is (ui-v3 audit #3). Undefined outside a player; null in a player
 * whose bar is not on the page yet (the server's HTML and the first client render).
 */
export const CheckSlotContext = createContext<HTMLElement | null | undefined>(undefined);

/** The id ExerciseShell gives its form inside a player, so the submit button in the bar still belongs to it. */
export const EXERCISE_FORM_ID = "exercise-form";

/**
 * The "ตรวจคำตอบ" button every exercise owns. `hidden` renders nothing (after a result the player shows feedback).
 * In a player it is drawn in the bar's slot (a portal; the bar comes after the step in the DOM, so Tab reaches it after the
 * exercise's own controls); a submit button joins its form by id (EXERCISE_FORM_ID, set by ExerciseShell). Elsewhere
 * (review, previews, tests of one exercise) it stays in place, where mt-auto keeps it at the bottom of a short step.
 *
 * `inPlace`: stay in the step even in a player. For an answer typed in a multi-line <textarea> (free_write, use_in_sentence):
 * on an iPhone the sticky bar is behind the open keyboard and Return makes a new line instead of submitting, so a button in
 * the bar could not be reached while typing. Under the box it scrolls with the field (use_in_sentence keeps it above the
 * keyboard). Single-line answers stay in the bar: Return submits them. Guard: CheckButton.test.tsx.
 */
export function CheckButton({
  disabled,
  onClick,
  type = "button",
  hidden = false,
  inPlace = false,
}: {
  disabled: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  hidden?: boolean;
  /** Render here even when a player offers a slot in its bar (multi-line answers; see above). */
  inPlace?: boolean;
}) {
  const label = useContext(CheckLabelContext);
  const offered = useContext(CheckSlotContext);
  const slot = inPlace ? undefined : offered;
  // In a player before its bar exists: nothing, not a button in the step that would jump into the bar at hydration.
  if (hidden || slot === null) return null;
  const button = (
    <button
      type={type}
      form={slot && type === "submit" ? EXERCISE_FORM_ID : undefined}
      disabled={disabled}
      onClick={onClick}
      className={buttonClass("primary", slot ? "" : "mt-auto")}
    >
      {label}
    </button>
  );
  return slot ? createPortal(button, slot) : button;
}
