"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useConfirm } from "@/components/confirm-dialog";

type FormAction = (formData: FormData) => void | Promise<void>;

/**
 * A submit button that asks before a step that is hard to undo (refunds, payments, cancelling).
 * `{amount}` in the title or message becomes the form's `amount` field, in pesos.
 */
export function ConfirmButton({
  title,
  message,
  confirmLabel,
  danger = false,
  className = "button",
  pendingLabel,
  formAction,
  formNoValidate,
  children,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  className?: string;
  /** Shown, and the button disabled, while the form is submitting, so a double click posts once. */
  pendingLabel?: string;
  formAction?: FormAction;
  formNoValidate?: boolean;
  children: ReactNode;
}) {
  const [ask, dialog] = useConfirm();
  const { pending } = useFormStatus();
  return (
    <>
      <button
        className={className}
        formAction={formAction}
        formNoValidate={formNoValidate}
        disabled={pending}
        onClick={async (event) => {
          event.preventDefault();
          const button = event.currentTarget;
          const form = button.form;
          if (!form) return;
          // Let the browser point out a bad entry first; there is nothing to confirm yet.
          if (!formNoValidate && !form.checkValidity()) return form.reportValidity();
          const amount = new FormData(form).get("amount");
          const fill = (text: string) =>
            text.replace(
              "{amount}",
              "₱" + Number(amount).toLocaleString("en-PH", { minimumFractionDigits: 2 }),
            );
          if (await ask({ title: fill(title), message: fill(message), confirmLabel, danger }))
            form.requestSubmit(button);
        }}
      >
        {pending && pendingLabel ? pendingLabel : children}
      </button>
      {dialog}
    </>
  );
}
