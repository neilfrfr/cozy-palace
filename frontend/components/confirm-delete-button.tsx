"use client";
import { ConfirmButton } from "@/components/confirm-button";

type DeleteAction = (formData: FormData) => void | Promise<void>;

export function ConfirmDeleteButton({
  action,
  title,
  message,
  label = "Delete",
}: {
  action: DeleteAction;
  title: string;
  message: string;
  label?: string;
}) {
  return (
    <ConfirmButton
      className="button secondary"
      formAction={action}
      formNoValidate
      title={title}
      message={message}
      confirmLabel={label}
      danger
    >
      {label}
    </ConfirmButton>
  );
}
