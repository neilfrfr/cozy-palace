import { activityKind, activityOutcome } from "@/lib/activity";
import { formatLabel } from "@/lib/format";

/** The action, coloured by its type, with a dot for what it did: red ended something, green finished it. */
export function ActionTag({ action }: { action: string }) {
  const outcome = activityOutcome(action);
  return (
    <span className={`action-tag kind-${activityKind(action) ?? "other"}`}>
      {outcome && (
        <i className={`action-dot is-${outcome}`} aria-hidden="true" />
      )}
      {formatLabel(action)}
    </span>
  );
}

// Eight hues far enough apart to tell people apart at a glance.
const hues = [212, 28, 152, 280, 350, 190, 48, 100];
const hueOf = (key: string) => {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return hues[h % hues.length];
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** Who did it: the same person always gets the same coloured initials, and their role as a badge. */
export function ActorTag({
  id,
  name,
  role,
  detail,
}: {
  id: string | null;
  name: string;
  role: string;
  detail?: string;
}) {
  const system = role === "system" || !id;
  return (
    <span className="actor-tag">
      <span
        className={"actor-mark" + (system ? " is-system" : "")}
        style={system ? undefined : { "--hue": hueOf(id!) } as React.CSSProperties}
        aria-hidden="true"
      >
        {system ? "⚙" : initials(name)}
      </span>
      <span className="actor-text">
        <span className="actor-name">{name}</span>
        <span className={`role-badge role-${role}`}>{formatLabel(role)}</span>
        {detail && <small>{detail}</small>}
      </span>
    </span>
  );
}
