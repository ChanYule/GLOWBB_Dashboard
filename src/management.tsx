import { useDisplayOption } from "./display-settings";
import {ChartCard,HorizontalRankingChart} from "./chart-system";
import { ParticipationSummary } from "./participation-summary";
import { CanonicalTotalsStrip } from "./canonical-totals";
import { DOMAIN_NON_ADDITIVE_NOTE } from "../shared/canonical-totals.js";
import { useEffect, useState } from "react";
import { api, currentCentre } from "./api";
import { TrendChart } from "./analytics-ui";
import type { Dashboard, Filters } from "./types";
import type { ProtectedSeries } from "./needs-ui";
import {InsightCard} from './experience';

export type Briefing = {
  programmeMix?:null|{domains:{label:string;sessions:number}[];types:{label:string;sessions:number;unique:number|null;repeat:number|null}[];findings:{finding:string;evidence:string;implication:string;investigate:string;action:string}[];note:string};
  generatedAt?: string;
  registryOmitted?: boolean;
  clients: null | {
    available: boolean;
    attendanceAvailable: boolean;
    summary: Record<string, number | null>;
    populationNote: string;
    limitations: string[];
  };
  needs: null | {
    respondents: number | null;
    eligible: number | null;
    note: string;
    interests: ProtectedSeries;
  };
  actions: null | { total: number; stages: Record<string, number> };
};
const fmt = (n: number | null | undefined) =>
  n == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-SG", { maximumFractionDigits: 1 }).format(n);
export function useBriefing(
  filters: Filters,
  revision: number,
  enabled = true,
  includeRegistry = true,
) {
  const [value, setValue] = useState<{ key: string; data: Briefing } | null>(
      null,
    ),
    [error, setError] = useState("");
  const query = new URLSearchParams({
    ...filters,
    ...(includeRegistry ? {} : { includeRegistry: "0" }),
  }).toString();
  const key = query + ":" + revision;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api<Briefing>("/api/reporting/briefing?" + query, {
      signal: controller.signal,
      reuseForMs:60000,
    })
      .then((v) => {
        if (controller.signal.aborted) return;
        setValue({ key, data: v });
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [query, key, enabled]);
  return { value: value?.data || null, error, pending: value?.key !== key };
}
export function ReportBars({
  rows,
  maxValue,
  denominator,
  loading = false,
}: {
  rows: { label: string; value: number | null; detail?: string; colour?:string }[];
  maxValue?: number;
  denominator?: number | null;
  loading?: boolean;
}) {
  return <HorizontalRankingChart rows={rows} maxValue={maxValue} denominator={denominator} loading={loading}/>;
}
export function Cards({
  data,
  briefing,
  ready = true,
  compact = false,
}: {
  data: Dashboard;
  ready?: boolean;
  compact?: boolean;
  briefing: Briefing | null;
}) {
  const percentage = useDisplayOption("values", "number") === "percentage";
  const items = [
    [
      compact ? "Total unique participants" : "Unique seniors",
      data.coverage.from
        ? compact
          ? data.summary.allAges
          : data.summary.unique
        : null,
      compact
        ? `All recorded ages · selected period${data.coverage.from ? ` · ${fmt(data.summary.unique)} aged ${data.settings.seniorAge}+` : ""}`
        : `Age ${data.settings.seniorAge}+ · selected period`,
    ],
    [
      "Male seniors",
      data.coverage.from ? data.summary.male : null,
      data.summary.malePct==null?"Gender share unavailable":`${fmt(data.summary.malePct)}% of ${fmt(data.summary.knownGender)} seniors with known gender`,
    ],
    [
      "Minority seniors",
      data.coverage.from ? data.summary.minority : null,
      data.summary.minorityPct==null?"Race share unavailable":`${fmt(data.summary.minorityPct)}% of ${fmt(data.summary.knownRace)} seniors with known race`,
    ],
    [
      "Programmes with attendance",
      data.coverage.from ? data.summary.programmes : null,
      data.summary.canonical
        ? `Distinct programmes with attendance in the selected period · ${fmt(data.summary.canonical.programmesCatalogue)} in the reporting-layer catalogue`
        : "Distinct programmes with attendance in the selected period",
    ],
    [
      "Sessions with attendance",
      data.coverage.from ? data.summary.sessions : null,
      data.summary.canonical
        ? `${fmt(data.summary.canonical.sessionsDelivered)} delivered · ${fmt(data.summary.canonical.sessionsWithNoAttendance)} with no recorded attendance`
        : "Distinct sessions with attendance · all ages",
    ],
    [
      "Attendance entries",
      data.coverage.from ? data.summary.attendance : null,
      `Recorded participation entries · all ages · ${fmt(data.summary.seniorAttendance)} by seniors aged ${data.settings.seniorAge}+`,
    ],
  ] as const;
  return (
    <div
      className={compact ? "management-kpis compact" : "management-kpis"}
      data-ready={!!briefing && ready}
    >
      {items
        .filter(
          ([label]) =>
            !compact ||
            !["Programmes with attendance", "Sessions with attendance"].includes(label),
        )
        .map(([label, n, note]) => {
          const share = label === "Male seniors" ? data.summary.malePct
            : label === "Minority seniors" ? data.summary.minorityPct : undefined;
          const showShare = percentage && (label === "Male seniors" || label === "Minority seniors");
          const displayValue = showShare
            ? n == null || share == null ? "Unavailable" : `${fmt(share)}%`
            : fmt(n);
          return (
            <article className="management-kpi" key={label}>
              <span>{label}</span>
              <strong>{displayValue}</strong>
              <small>{showShare && n != null ? `${fmt(n)} recorded. ` : ""}{note}</small>
            </article>
          );
        })}
    </div>
  );
}
export function Coverage({ briefing }: { briefing: Briefing | null }) {
  const c = briefing?.clients;
  if (
    !c?.available ||
    !c.attendanceAvailable ||
    c.summary.attending == null ||
    c.summary.noAttendance == null
  )
    return (
      <p className="note">
        Client coverage requires a complete reviewed registry and attendance.
        Audience filters are reported separately from the full registry
        denominator.
      </p>
    );
  return (
    <>
      <div
        className="coverage-bar"
        aria-label={`${fmt(c.summary.attending)} attending; ${fmt(c.summary.noAttendance)} without recorded attendance`}
      >
        <span style={{ width: `${c.summary.rate || 0}%` }} />
        <i />
      </div>
      <div className="coverage-legend">
        <span>
          <b>{fmt(c.summary.attending)}</b> attended
        </span>
        <span>
          <b>{fmt(c.summary.noAttendance)}</b> no recorded attendance
        </span>
      </div>
      <p className="muted">{c.populationNote}</p>
    </>
  );
}
function Findings({
  data,
  briefing,
  navigate,
}: {
  data: Dashboard;
  briefing: Briefing | null;
  navigate: (tab: string) => void;
}) {
  const rows = [
    {
      title: "Review target-group outreach",
      evidence: data.coverage.from
        ? `${fmt(data.summary.male)} male seniors and ${fmt(data.summary.minority)} minority seniors reached in the selected period.`
        : "Import attendance to review target-group reach.",
      why: "Compare target-group reach with agreed outreach targets and programme delivery frequency.",
      next: "Review which programmes attract these groups and where delivery could be adapted.",
      tab: "Programme Performance",
    },
    {
      title: "Read reach alongside delivery",
      evidence: data.coverage.from
        ? `${fmt(data.summary.canonical?.sessionsDelivered ?? data.summary.sessions)} sessions delivered, ${fmt(data.summary.sessions)} with attendance, reached ${fmt(data.summary.unique)} distinct seniors across ${fmt(data.summary.programmes)} programmes.`
        : "Attendance data is required before comparing programme delivery and reach.",
      why: "A programme with more sessions has more opportunities to reach participants.",
      next: "Compare programme frequency, unique reach and average attendance.",
      tab: "Programme Performance",
    },
    {
      title: "Ask before planning",
      evidence:
        briefing?.needs?.respondents == null
          ? "Responses are unavailable or withheld under privacy rules."
          : `${fmt(briefing.needs.respondents)} people supplied recorded responses.`,
      why: "Attendance cannot establish preferences, accessibility needs or barriers.",
      next: "Review recorded interests and missing information before agreeing actions.",
      tab: "Participant Needs & Accessibility",
    },
  ];
  return (
    <div className="management-findings">
      {rows.filter(r=>data.coverage.from&&(r.title!=='Ask before planning'||briefing?.needs?.respondents!=null)).map((r) => (
        <InsightCard key={r.title} title={r.title} finding={r.evidence} why={r.why} check={r.next} action="View supporting analysis" onAction={()=>navigate(r.tab)}/>
      ))}
    </div>
  );
}
export function ManagementHome({
  data,
  filters,
  revision,
  navigate,
  present,
  updating = false,
}: {
  data: Dashboard;
  filters: Filters;
  revision: number;
  navigate: (tab: string) => void;
  present: (briefing: Briefing) => void;
  updating?: boolean;
}) {
  const { value, error, pending } = useBriefing(filters, revision, true, false);
  const [audience, setAudience] = useState<"unique" | "male" | "minority">(
    "unique",
  );
  return (
    <div className="management-home" data-report-from={data.period.from}>
      {!data.coverage.from && (
        <section className="panel">
          <h2>Make every connection count.</h2>
          <p>
            Import and review attendance to populate this dashboard. No sample
            statistics are shown.
          </p>
        </section>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Cards
        data={data}
        briefing={value}
        ready={!pending && !updating}
        compact
      />
      <CanonicalTotalsStrip
        canonical={data.summary.canonical}
        centreName={currentCentre()?.name}
      />
      <div className="report-section-heading">
        <h2>Participation in this period</h2>
        <label>
          Focus
          <select
            aria-label="Chart focus"
            value={audience}
            onChange={(e) => setAudience(e.target.value as typeof audience)}
          >
            <option value="unique">All seniors</option>
            <option value="male">Male seniors</option>
            <option value="minority">Minority seniors</option>
          </select>
        </label>
        <button
          className="button primary"
          onClick={() => value && present(value)}
          disabled={pending || updating || !!error}
        >
          Print summary
        </button>
      </div>
      <div className="management-chart-grid">
        <ChartCard title="How is participation changing?" description="Distinct seniors (age 60+, age known) in each reporting period. People may appear in several periods. The monthly table also includes attendees under 60 and those with no recorded age.">
          <TrendChart rows={data.trends} metric={audience} denominator={data.summary[audience]} />
        </ChartCard>
        <ChartCard title="Which programmes reach the most seniors?" description="Top five by unique seniors in the selected audience (All, Male or Minority seniors). Session frequency adds context." toolbar={<button className="text-button" onClick={()=>navigate('Programme Performance')}>View all programmes</button>}>
          <ReportBars
            loading={updating}
            denominator={data.summary[audience]}
            rows={[...data.programmes]
              .sort((a, b) => b[audience] - a[audience])
              .slice(0, 5)
              .map((p) => ({
                label: p.name,
                value: p[audience],
                detail: `${fmt(p.sessions)} sessions`,
              }))}
          />
        </ChartCard>
      </div>
      <details className="panel">
        <summary>How to read this page</summary>
        <p>
          <strong>IB / OB:</strong> IB means existing clients; OB means
          non-clients. Unknown client status is excluded from both counts.
          The letters themselves are not expanded anywhere in the source
          data, so they are shown as recorded.
        </p>
        <p>
          <strong>Minority seniors:</strong> seniors whose recorded race is
          in the configured set (
          {data.settings.minority?.join(", ") || "MALAY, INDIAN, OTHERS"}).
          Headline and chart figures count minority <em>seniors</em> only;
          the monthly table’s Minority column counts all ages — the two do
          not use the same population.
        </p>
        <p>
          <strong>Regular engagement:</strong> {data.settings.engagement?.regularFrom ?? 6}{" "}
          or more distinct sessions in the reporting period. Repeat
          participation is separate: two or more distinct sessions of the
          same programme.
        </p>
        <p>
          <strong>Repeat opportunity:</strong> participants attending a
          programme with at least two qualifying delivered sessions. A
          one-session programme has no repeat opportunity; its repeat rate
          is unavailable, not a failure.
        </p>
        <p>
          <strong>Period attendance vs recency:</strong> period attendance
          counts distinct sessions in the selected period. Recency is days
          since the latest attendance in full history, anchored to the
          coverage end date. A client can have attended in the period and
          still be inactive for over 60 days — the two views use different
          windows.
        </p>
        <p>
          <strong>Domain rows do not add up:</strong> {DOMAIN_NON_ADDITIVE_NOTE}
        </p>
      </details>
      <ParticipationSummary
        filters={filters}
        revision={revision}
        available={!!data.coverage.from}
      />
      {value?.programmeMix&&<details className="panel" open><summary>Programme Domains <small>{value.programmeMix.types.slice(0, 3).map(t=>`${t.label} ${fmt(t.sessions)} sessions`).join(" · ")}</small></summary><ReportBars rows={value.programmeMix.types.map(t=>({label:t.label,value:t.sessions,detail:`${fmt(t.unique)} unique seniors · ${fmt(t.repeat)} same-programme repeat`}))}/><p className="note">{value.programmeMix.note}</p><button className="button" onClick={()=>navigate('Programme Performance')}>Explore Programme Domains</button></details>}
      <section className="panel simple-next-step">
        <h2>Where should staff focus next?</h2>
        <p>
          Review programme reach, participation gaps and reported needs before
          choosing the next outreach or follow-up action.
        </p>
        <button
          className="button primary"
          onClick={() => navigate("Client Engagement")}
        >
          Review client engagement
        </button>
        <Findings data={data} briefing={value} navigate={navigate} />
      </section>
    </div>
  );
}
export function DomainPortfolio({ data }: { data: Dashboard }) {
  const [metric, setMetric] = useState<"programmes" | "sessions" | "unique">(
    "sessions",
  );
  return (
    <section className="panel">
      <div className="report-section-heading">
        <h2>Programme portfolio by domain</h2>
        <label>
          Measure
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as typeof metric)}
          >
            <option value="programmes">Distinct programmes with attendance</option>
            <option value="sessions">Sessions with attendance</option>
            <option value="unique">Unique seniors</option>
          </select>
        </label>
      </div>
      <ReportBars
        rows={data.domains.map((d) => ({ label: d.label, value: d[metric] }))}
      />
      <p className="muted">{DOMAIN_NON_ADDITIVE_NOTE}</p>
    </section>
  );
}
