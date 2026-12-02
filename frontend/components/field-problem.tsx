"use client";
import { useEffect, useId, useState, type ComponentProps, type FormEvent } from "react";
import { CircleAlert } from "lucide-react";
/** Plain words for why the browser rejected a field; `typo` covers a wrong email format. */
export function problemFor(el: HTMLInputElement, typo = "Check this entry.") {
  const v = el.validity;
  if (v.valueMissing) return "Fill in this field.";
  if (v.typeMismatch || v.patternMismatch) return typo;
  if (v.tooShort) return `Use at least ${el.minLength} characters.`;
  if (v.tooLong) return `Use at most ${el.maxLength} characters.`;
  if (v.rangeUnderflow) return `Use ${el.min} or more.`;
  if (v.rangeOverflow) return `Use ${el.max} or less.`;
  if (v.stepMismatch)
    return !el.step || el.step === "1"
      ? "Use a whole number."
      : el.step.startsWith("0.")
        ? `Use at most ${el.step.length - 2} decimal places.`
        : `Use a multiple of ${el.step}.`;
  if (v.badInput) return "Enter a valid value.";
  if (v.customError) return el.validationMessage;
  return typo;
}
/** Keeps the browser's jump to the first rejected field, which preventing its tooltip loses. */
export function focusIfFirst(el: HTMLElement & { form: HTMLFormElement | null }) {
  // Fieldsets match :invalid too, so look at fields only.
  if (el.form?.querySelector(":is(input, select, textarea):invalid") === el) el.focus();
}
/**
 * Shows the browser's rejection under the field instead of its tooltip, which covers the page.
 * Spread `field` on the input and render `message` after it.
 */
export function useFieldProblem(
  explain: (el: HTMLInputElement) => string = (el) => problemFor(el),
) {
  const id = useId();
  const [problem, setProblem] = useState("");
  return {
    field: {
      "aria-invalid": problem ? true : undefined,
      "aria-describedby": problem ? id : undefined,
      // Tells <FieldProblems> this field shows its own message.
      "data-own-problem": "",
      onInvalid: (event: FormEvent<HTMLInputElement>) => {
        const el = event.currentTarget;
        event.preventDefault();
        focusIfFirst(el);
        setProblem(explain(el));
      },
      onInput: () => setProblem(""),
    },
    message: problem ? (
      <span id={id} role="alert" className="field-hint error field-problem">
        <CircleAlert size={15} aria-hidden="true" />
        {problem}
      </span>
    ) : null,
  };
}
/** A text input that explains its own rejection. */
export function FieldInput(props: ComponentProps<"input">) {
  const { field, message } = useFieldProblem();
  return (
    <>
      <input {...props} {...field} />
      {message}
    </>
  );
}
const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>';
/**
 * Mounted once in the root layout: every other form field (booking, contact, admin) shows the
 * browser's rejection under itself with a red outline, like the account forms, instead of a tooltip.
 */
export function FieldProblems() {
  useEffect(() => {
    const notes = new WeakMap<Element, HTMLElement>();
    let count = 0;
    const onInvalid = (event: Event) => {
      const el = event.target;
      if (
        !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)
      )
        return;
      // Fields with their own message (account forms, phone, date picker) handle it themselves.
      if (el.hasAttribute("data-own-problem")) return;
      if (el.hasAttribute("aria-describedby") && !notes.has(el)) return;
      // Changing a field React hasn't hydrated yet (slow connection) breaks hydration; the tooltip covers that moment.
      if (!Object.keys(el).some((key) => key.startsWith("__reactFiber"))) return;
      event.preventDefault();
      focusIfFirst(el);
      let note = notes.get(el);
      if (!note) {
        note = document.createElement("span");
        note.id = "field-problem-" + ++count;
        note.className = "field-hint error field-problem";
        note.setAttribute("role", "alert");
        // A checkbox's message goes after its label, not inside it.
        (el.type === "checkbox" || el.type === "radio" ? (el.closest("label") ?? el) : el).after(note);
        notes.set(el, note);
      }
      note.innerHTML = ICON;
      note.append(
        problemFor(
          el as HTMLInputElement,
          el.type === "email" ? "Enter a valid email address, like name@example.com." : undefined,
        ),
      );
      el.setAttribute("aria-invalid", "true");
      el.setAttribute("aria-describedby", note.id);
    };
    const onEdit = (event: Event) => {
      const el = event.target as Element;
      const note = notes.get(el);
      if (!note) return;
      note.remove();
      notes.delete(el);
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    };
    // Number fields still accept "e", "+", "-" (and any letter in Firefox): keep typing and pasting to digits and a point.
    const onType = (event: InputEvent) => {
      const el = event.target;
      if (el instanceof HTMLInputElement && el.type === "number" && event.data && /[^\d.]/.test(event.data))
        event.preventDefault();
    };
    let stopped = false;
    const listen = () => {
      if (stopped) return;
      // `invalid` doesn't bubble, so listen in the capture phase.
      document.addEventListener("beforeinput", onType, true);
      document.addEventListener("invalid", onInvalid, true);
      document.addEventListener("input", onEdit, true);
      document.addEventListener("change", onEdit, true);
    };
    // Parts of the page can still be hydrating after this effect; a note added there makes React discard and
    // re-render them (losing focus and typing). Start once the page has loaded and the main thread is idle.
    // shortcut: browsers without requestIdleCallback (older Safari) just wait a moment after load.
    const whenIdle = () => (window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 300)))(listen);
    if (document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle, { once: true });
    return () => {
      stopped = true;
      window.removeEventListener("load", whenIdle);
      document.removeEventListener("beforeinput", onType, true);
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onEdit, true);
      document.removeEventListener("change", onEdit, true);
    };
  }, []);
  return null;
}
