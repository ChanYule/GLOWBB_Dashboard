import {
  CANONICAL_COUNTING_RULE,
  canonicalTotalsStripItems,
} from "../shared/canonical-totals.js";
import type { CanonicalTotals } from "../shared/canonical-totals.js";

const fmt = (n: number | null | undefined) =>
  n == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-SG", { maximumFractionDigits: 1 }).format(n);

// The canonical totals strip: one set of numbers, the same on every page
// for the same centre and period. It exists because Overview used to
// count only sessions with attendance while Programme Analysis counted
// delivered sessions, and domain rows were shown as if they added up.
// The strip names both counts, so the gap between them is visible
// instead of looking like an error.
export function CanonicalTotalsStrip({
  canonical,
  centreName,
}: {
  canonical?: CanonicalTotals | null;
  centreName?: string;
}) {
  if (!canonical) return null;
  const items = canonicalTotalsStripItems(canonical);
  const coverage =
    canonical.coverage.from && canonical.coverage.to
      ? `${canonical.coverage.from} – ${canonical.coverage.to}`
      : canonical.scope.from && canonical.scope.to
        ? `${canonical.scope.from} – ${canonical.scope.to}`
        : "Available history";
  return (
    <section
      className="panel canonical-totals"
      aria-label="Canonical totals for this centre and period"
    >
      <h2>Canonical totals</h2>
      <p className="note">
        {centreName ? `${centreName} · ` : ""}
        {coverage} · Official reporting · The same numbers appear on every
        page for this period.
      </p>
      <div className="canonical-kpis">
        {items.map((item) => (
          <article className="canonical-kpi" key={item.label}>
            <span>{item.label}</span>
            <strong>{fmt(item.value)}</strong>
            <small>{item.note}</small>
          </article>
        ))}
      </div>
      <p className="note">{CANONICAL_COUNTING_RULE}</p>
      <p className="note">
        Why the chart and the monthly table differ: the chart shows unique
        seniors (age 60+, age known); the monthly table shows unique
        participants of all ages. The gap is the{" "}
        {fmt(canonical.uniqueUnder60OrMissingAge)} people under 60 or with
        no recorded age.
      </p>
    </section>
  );
}
