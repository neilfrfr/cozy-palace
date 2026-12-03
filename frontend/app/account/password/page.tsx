export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { requireIdentity } from "@/lib/auth/authorize";
import { WorkspaceNav } from "@/components/workspace-nav";
import { AccountAuthForm } from "@/components/account-auth-form";
import { logoutAction } from "@/app/login/actions";
import { PASSWORD_LOCK } from "@/lib/auth/password-lock";
export default async function Password({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  await requireIdentity("/account/password");
  // Reset-link sessions don't need the current password; Supabase still checks either way.
  // While a reset or invite link's session is locked here, the account menu stays hidden.
  const reset = (await searchParams).reset === "1" || (await cookies()).has(PASSWORD_LOCK);
  return (
    <section className="section">
      {!reset && <WorkspaceNav />}
      <div className="login">
        <h1>Choose a new password</h1>
        <AccountAuthForm mode="password" configured={true} reset={reset} />
        {reset && (
          <form action={logoutAction}>
            <button className="plain">Cancel and sign out</button>
          </form>
        )}
      </div>
    </section>
  );
}
