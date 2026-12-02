import Link from "next/link";
import type { Queue, Tone } from "@/lib/operations/overview";

const order: Tone[] = ["urgent", "soon", "info", "clear"];
const toneName: Record<Tone, string> = {
  urgent: "Act now",
  soon: "Today",
  info: "When free",
  clear: "All clear",
};

/**
 * What is waiting on someone, worst first. A queue with work opens in place to show
 * its first few items and a link to the full queue; an empty one just says so.
 */
export function AttentionQueues({ queues }: { queues: Queue[] }) {
  const sorted = [...queues].sort(
    (a, b) => order.indexOf(a.tone) - order.indexOf(b.tone),
  );
  const urgent = queues.filter((q) => q.tone === "urgent").length;
  return (
    <section aria-labelledby="attention-head">
      <div className="section-head attention-head">
        <h2 id="attention-head">Needs attention</h2>
        <p className="subtle">
          {urgent
            ? `${urgent} ${urgent === 1 ? "queue needs" : "queues need"} someone now.`
            : "Nothing urgent. Open a queue to see what's in it."}
        </p>
      </div>
      <div className="attention-grid">
        {sorted.map((q) =>
          q.count ? (
            <details key={q.key} className={`attention-card tone-${q.tone}`}>
              <summary>
                <span className="attention-tone">{toneName[q.tone]}</span>
                <strong className="attention-count">{q.count}</strong>
                <span className="attention-title">{q.title}</span>
                <span className="attention-note">{q.note}</span>
                <span className="attention-chevron" aria-hidden="true" />
              </summary>
              <div className="attention-body">
                <ul>
                  {q.rows.map((r) => (
                    <li key={r.id} className={`tone-${r.tone}`}>
                      <span>{r.name}</span>
                      <small>{r.detail}</small>
                    </li>
                  ))}
                </ul>
                <Link className="text-link" href={q.href}>
                  {q.count > q.rows.length
                    ? `Open all ${q.count}`
                    : "Open the queue"}
                </Link>
              </div>
            </details>
          ) : (
            <Link key={q.key} className="attention-card tone-clear" href={q.href}>
              <span className="attention-tone">{toneName.clear}</span>
              <strong className="attention-count">0</strong>
              <span className="attention-title">{q.title}</span>
            </Link>
          ),
        )}
      </div>
    </section>
  );
}
