import { markRefundedAction } from "@/app/actions/payments";
import { ConfirmButton } from "@/components/confirm-button";
export function RefundExpansion({ id, reference, enabled }: { id: string; reference: string; enabled: boolean }) {
  if (!enabled) return null;
  return <details className="manual-refund"><summary>Refunded in Xendit dashboard?</summary><form action={markRefundedAction} className="manual-refund-panel"><p className="subtle">Record a refund you already sent from Xendit.</p><input type="hidden" name="id" value={id} /><label><span className="hidden-label">Xendit refund ID or note for {reference}</span><input name="reference" required maxLength={200} placeholder="Xendit refund ID" /></label><ConfirmButton className="button secondary" title={`Mark ${reference} refunded?`} message="Only do this for a refund you already sent from the Xendit dashboard. It cannot be undone." confirmLabel="Mark refunded" danger>Mark refunded</ConfirmButton></form></details>;
}
