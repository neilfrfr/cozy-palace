export const dynamic = "force-dynamic";
import { requireIdentity } from "@/lib/auth/authorize";
import { WorkspaceNav } from "@/components/workspace-nav";
import { AccountAuthForm } from "@/components/account-auth-form";
export default async function Password({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; token_hash?: string; type?: string }>;
}) {
  const p = await searchParams;
  // From a reset or invite link no one is signed in yet: the action checks the link when the form is sent.
  const link =
    p.token_hash && (p.type === "recovery" || p.type === "invite")
      ? { tokenHash: p.token_hash, type: p.type as "recovery" | "invite" }
      : undefined;
  if (!link) await requireIdentity("/account/password");
  // Reset sessions don't need the current password; Supabase still checks either way.
  const reset = !!link || p.reset === "1";
  return (
    <section className="section">
      {!reset && <WorkspaceNav />}
      <div className="login">
        <h1>Choose a new password</h1>
        <AccountAuthForm mode="password" configured={true} reset={reset} link={link} />
      </div>
    </section>
  );
}
