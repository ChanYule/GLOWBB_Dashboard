import { lazy, Suspense, useEffect, useState } from "react";
import { api, currentCentre } from "./api";
import type { Dashboard, Programme, User } from "./types";
import type { EventReport } from "./event-types-ui";
import { PROGRAMME_DOMAINS } from "../shared/activity-domains.js";
import {
  DOMAIN_NON_ADDITIVE_NOTE,
  PRIMARY_DOMAIN_NOTE,
} from "../shared/canonical-totals.js";
import { CanonicalTotalsStrip } from "./canonical-totals";
import { populations } from "../shared/participation-compat.js";
import { ProgrammeClassificationTable } from "./programme-classification-table";
import { HorizontalRankingChart } from "./chart-system";
import "./patterns.css";
const ProgrammeDialog = lazy(() =>
  import("./main").then((m) => ({ default: m.ProgrammeDialog })),
);
const PresentationFrame = lazy(() =>
  import("./presentation").then((m) => ({ default: m.PresentationFrame })),
);
type Report = EventReport & {
  rankingMetric: string;
  selectedDomain: string;
  unclassified: { sessions: number; programmes: number };
  domainBreadth: { domains: number; members: number }[];
};
type Props = {
  user: User;
  revision?: number;
  initial?: Record<string, string>;
  onProgramme?: (id: string) => void;
  patterns?: boolean;
};
const colours: Record<string, string> = {
  Physical: "#0f766e",
  Cognitive: "#7c3aed",
  Learning: "#2563eb",
  Social: "#a16207",
  Volunteerism: "#15803d",
};
const fmt = (v: number | null | undefined) =>
  v == null
    ? "Unavailable"
    : v.toLocaleString("en-SG", { maximumFractionDigits: 1 });
const factors: Record<string, string> = {
  age: "Age group",
  gender: "Gender",
  race: "Race",
  cfs: "CFS",
  risk: "Social risk factor",
  living: "Living arrangement",
  participation: "Client participation status",
  distance: "Distance",
  block: "Residential area",
};
const domainMeasures = ["programmes","sessions","unique","attendance"] as const;
const domainMeasureLabels = {programmes:"Programmes",sessions:"Delivered sessions",unique:"Unique participants",attendance:"Attendance entries"};

export function ProgrammeDomainAnalysis({
  user,
  revision = 0,
  initial = {},
  onProgramme,
  patterns = false,
}: Props) {
  const [rankingView,setRankingView] = useState("table");
  // Domain view: overlapping assignments (the existing view — one
  // session can carry several domains, so rows do not add up) or
  // primary domain only (each session under exactly one primary domain,
  // so sessions and entries add up to the canonical total).
  const [domainView, setDomainView] = useState<"assignments" | "primary">(
    "assignments",
  );
  const [q, setQ] = useState<Record<string, string>>({
    scope: initial.scope || (patterns ? "clients" : "overall"),
    target: initial.target || (patterns ? "all" : "senior"),
    selectedDomain: "Physical",
    ranking: "unique",
  });
  const [report, setReport] = useState<Report | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [measure, setMeasure] = useState<
      "programmes" | "sessions" | "unique" | "attendance"
    >("sessions"),
    [loading, setLoading] = useState(false),
    [print, setPrint] = useState<Report | null>(null),
    [detail, setDetail] = useState<{
      programme: Programme;
      data: Dashboard;
    } | null>(null);
  useEffect(() => {
    if (user.role === "viewer") return;
    const c = new AbortController();
    api<{
      programmeDomains?: Record<string, string>;
      eventTypes?: Record<string, string>;
    }>("/api/preferences", { signal: c.signal })
      .then((p) => {
        if (c.signal.aborted) return;
        if (p.programmeDomains)
          setQ((old) => ({
            ...old,
            ...Object.fromEntries(
              Object.entries(p.programmeDomains!).filter(([key]) =>
                [
                  "scope",
                  "target",
                  "selectedDomain",
                  "ranking",
                  "factor",
                  "group",
                  "distanceMetric",
                ].includes(key),
              ),
            ),
          }));
        else if (p.eventTypes)
          setMessage(
            "This view uses the five combined Programme Domains. Choose a domain and reporting period to continue.",
          );
      })
      .catch(() => {});
    return () => c.abort();
  }, [user.role]);
  const query = new URLSearchParams({
    ...q,
    ...initial,
    ...(patterns
      ? {
          scope: initial.scope || q.scope,
          from: initial.from || "",
          to: initial.to || "",
        }
      : {}),
  }).toString();
  useEffect(() => {
    if (user.role === "viewer") return;
    const c = new AbortController();
    setLoading(true);
    api<Report>("/api/programme-domains/report?" + query, {
      signal: c.signal,
      reuseForMs: 60000,
    })
      .then((r) => {
        setReport(r);
        setError("");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [query, revision, user.role]);
  const update = (key: string, value: string) =>
    setQ((old) => ({
      ...old,
      [key]: value,
      page: "0",
      ...(key === "factor"
        ? { group: "", ...(value === "distance" ? { scope: "clients" } : {}) }
        : {}),
    }));
  async function openProgramme(id: string) {
    if (onProgramme) {
      onProgramme(id);
      return;
    }
    try {
      const search = new URLSearchParams({
        programme: id,
        from: initial.from || q.from || "",
        to: initial.to || q.to || "",
        domain: q.selectedDomain,
      });
      const data = await api<Dashboard>("/api/dashboard?" + search);
      const programme = data.programmes.find((p) => p.id === id);
      if (programme) setDetail({ programme, data });
      else {
        const classified = report?.programmeClassifications.find(
          (p) => p.id === id,
        );
        if (classified && classified.sessions > 0)
          setError(
            "Delivered sessions exist for this programme but no attendance was recorded in this selection, so there is no attendance detail to show.",
          );
        else
          setError(
            "No programme detail is available in the current selection.",
          );
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save() {
    try {
      await api("/api/programme-domains/preferences", {
        method: "PUT",
        body: JSON.stringify({ ...initial, ...q }),
      });
      setMessage("Programme Domain view saved.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function present() {
    try {
      setPrint(await api<Report>("/api/programme-domains/export?" + query));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const allowChartDownload = !["factor","group","gender","race","cfs","ageBand","client","boundary"].some(key => initial[key] || q[key]) && !["male","minority"].includes(initial.target||q.target);
  const body = (r: Report, printing = false) => (
    <>
      <h2>What Types of Programmes Are We Offering?</h2>
      <p className="note">
        {currentCentre()?.name || "Current centre"} ·{" "}
        {r.period.from || "No recorded period"} –{" "}
        {r.period.to || "No recorded period"} ·{" "}
        {populations[r.scope as keyof typeof populations]?.label || r.scope} ·{" "}
        {r.target === "senior"
          ? "Seniors only (60+)"
          : r.target === "all"
            ? "All ages (no age filter)"
            : r.target}
        . {fmt(r.total.unique)} unique participants; {fmt(r.total.attendance)}{" "}
        attendance records.
      </p>
      <CanonicalTotalsStrip
        canonical={r.canonical}
        centreName={currentCentre()?.name}
      />
      <p className="note">
        Delivered sessions are not the same as sessions with attendance:{" "}
        {fmt(r.total.sessions)} sessions delivered in this selection,{" "}
        {fmt(r.total.sessionsAttended)} with attendance by the selected
        population
        {r.total.sessionsWithNoAttendance != null &&
          ` (${fmt(r.total.sessionsWithNoAttendance)} delivered sessions with no attendance by this population)`}
        . The canonical totals above show the same split for the whole
        period.
      </p>
      {!printing && (
        <label>
          Domain view{" "}
          <select
            value={domainView}
            onChange={(e) =>
              setDomainView(e.target.value as "assignments" | "primary")
            }
          >
            <option value="assignments">
              Overlapping assignments — rows do not add up
            </option>
            <option value="primary">
              Primary domain only — sessions and entries add up
            </option>
          </select>
        </label>
      )}
      <div className={currentCentre()?.id === "seen_nanyang" ? "seen-chart-grid" : undefined}>
        {(currentCentre()?.id === "seen_nanyang" ? domainMeasures : [measure]).map(metric => (
          <section className="domain-comparison-chart" key={metric}>
            <h3>{domainMeasureLabels[metric]}</h3>
            <HorizontalRankingChart label={domainMeasureLabels[metric]} allowDownload={allowChartDownload && !printing} chartId={"domain."+metric} context={(r.period.from||"Available history")+" to "+(r.period.to||"latest records")+" / "+(r.target==="senior"?"Seniors":"Selected participants")}
              denominator={r.total[metric]} hideOverride={printing}
              rows={(domainView === "primary" ? (r.primaryDomains || r.domains) : r.domains).map(d=>({label:d.label,value:d[metric],colour:colours[d.label]}))}/>
          </section>
        ))}
      </div>
      <p className="note">
        {domainView === "primary" ? PRIMARY_DOMAIN_NOTE : DOMAIN_NON_ADDITIVE_NOTE}
      </p>
      <h3>Which {r.selectedDomain} Programmes Attract the Most Seniors?</h3>
      <p className="note">
        Ranked by{" "}
        {r.rankingMetric === "repeat"
          ? "same-programme repeat participants"
          : r.rankingMetric === "attendance"
            ? "attendance records"
            : "unique participants"}
        . Only sessions classified as {r.selectedDomain} contribute to this
        ranking.
      </p>
      {!printing && <label>Ranking view <select value={rankingView} onChange={e=>setRankingView(e.target.value)}>
        <option value="table">Table</option><option value="chart">Chart</option>
      </select></label>}
      {rankingView === "chart" && !printing ? <HorizontalRankingChart
        label={r.selectedDomain + " programme rankings"}
        allowDownload={allowChartDownload} chartId={"programme-ranking."+r.rankingMetric} context={(r.period.from||"Available history")+" to "+(r.period.to||"latest records")}
        denominator={r.rankingMetric === "repeat" ? undefined : r.domains.find(d=>d.label===r.selectedDomain)?.[r.rankingMetric as "unique"|"attendance"] ?? null}
        rows={r.rankings.rows.map(p=>({label:p.label,value:p[r.rankingMetric as "unique"|"attendance"|"repeat"]}))}
        onSelect={label=>{const row=r.rankings.rows.find(p=>p.label===label);if(row)void openProgramme(row.id);}}
      /> : <div className="work-table domain-programme-ranking"><table>
        <thead><tr><th>Programme</th><th>Sessions</th><th>Unique participants</th><th>Attendance</th><th>Repeat</th></tr></thead>
        <tbody>{r.rankings.rows.map(p=><tr key={p.id}>
          <th>{printing ? p.label : <button className="text-button" onClick={()=>void openProgramme(p.id)}>{p.label}</button>}{p.sessions > 0 && p.attendance === 0 && p.unique === 0 ? " — Delivered, no recorded attendance" : ""}</th>
          <td>{fmt(p.sessions)}</td><td>{fmt(p.unique)}</td><td>{fmt(p.attendance)}</td><td>{fmt(p.repeat)}</td>
        </tr>)}</tbody>
      </table></div>}
      {!r.rankings.rows.length && (
        <p>No qualifying programmes in this selection.</p>
      )}
      <h3>Who Does Each Domain Reach?</h3>
      <p className="note">
        {domainView === "primary"
          ? "Primary domain: each session counted once, under its first named domain. Sessions and attendance entries add up to the totals; unique participants can still appear in more than one row."
          : "Overlapping assignments: a session, entry or person is counted in every domain it carries. Do not add these rows."}
      </p>
      <div className="work-table">
        <table>
          <thead>
            <tr>
              <th>Programme Domain</th>
              <th>Programmes</th>
              <th>Sessions</th>
              <th>Sessions with attendance</th>
              <th>Unique participants</th>
              <th>Attendance</th>
              <th>Repeat</th>
              <th>Repeat opportunity</th>
              <th>Male reach</th>
              <th>Minority reach</th>
            </tr>
          </thead>
          <tbody>
            {(domainView === "primary" ? (r.primaryDomains || r.domains) : r.domains).map((d) => (
              <tr key={d.label}>
                <td>{d.label}</td>
                <td>{fmt(d.programmes)}</td>
                <td>{fmt(d.sessions)}</td>
                <td>{fmt(d.sessionsAttended)}</td>
                <td>{fmt(d.unique)}</td>
                <td>{fmt(d.attendance)}</td>
                <td>{fmt(d.repeat)}</td>
                <td>{fmt(d.opportunity)}</td>
                <td>{fmt(d.male)}</td>
                <td>{fmt(d.minority)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Repeat means attendance at two or more distinct sessions of the same
        programme in this period and domain. Opportunity counts participants
        attending a programme with at least two qualifying delivered sessions.
        Missing or protected counts are unavailable, not zero.
      </p>
      <h3>How Broad Is Participation?</h3>
      <p>
        {r.domainBreadth.length
          ? r.domainBreadth
              .map(
                (d) =>
                  `${fmt(d.members)} participants attended ${d.domains} recognised domain${d.domains === 1 ? "" : "s"}`,
              )
              .join(" · ")
          : "Domain breadth is unavailable for this selection."}
      </p>
      <h3>Planning Insights</h3>
      {r.findings.length ? (
        r.findings.slice(0, 5).map((f, i) => (
          <article key={i}>
            <strong>{f.finding}</strong>
            <p>
              {f.evidence} {f.implication}
            </p>
            <p>
              {f.action} {f.investigate}
            </p>
          </article>
        ))
      ) : (
        <p>
          More recorded attendance is needed for an evidence-based planning
          insight.
        </p>
      )}
      <p className="note">
        {fmt(r.unclassified.sessions)} sessions have no recognised domain. They
        remain in overall totals
        {domainView === "primary"
          ? " and appear as the Unclassified row in the primary-domain view"
          : " and are excluded from the five-domain charts"}
        . Review original session labels in programme details or Data & settings.
      </p>
      {printing ? (
        <ProgrammeClassificationTable rows={r.programmeClassifications} print />
      ) : (
        <details>
          <summary>
            Programme domain details ({r.rankings.total} programmes in{" "}
            {r.selectedDomain})
          </summary>
          <ProgrammeClassificationTable
            rows={r.programmeClassifications}
            onProgramme={(id) => void openProgramme(id)}
            loading={loading}
          />
        </details>
      )}
    </>
  );
  if (user.role === "viewer")
    return (
      <section className="panel">
        <h2>Programme Domain Analysis</h2>
        <p>Detailed comparisons require authorised staff access.</p>
      </section>
    );
  return (
    <section className="panel programme-domain-analysis" aria-busy={loading}>
      <h2>Programme Domain Analysis</h2>
      <div className="patterns-filter-grid">
        <label>
          Population
          <select
            value={patterns ? initial.scope || q.scope : q.scope}
            disabled={patterns}
            onChange={(e) => update("scope", e.target.value)}
          >
            {Object.entries(populations).map(([value, p]) => (
              <option key={value} value={value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Age selection
          <select
            value={patterns ? initial.target || q.target : q.target}
            disabled={patterns}
            onChange={(e) => update("target", e.target.value)}
          >
            <option value="senior">Seniors only (60+)</option>
            <option value="all">All ages (no age filter)</option>
          </select>
        </label>
        <label>
          Domain mix measure
          <select
            value={measure}
            onChange={(e) => setMeasure(e.target.value as typeof measure)}
          >
            <option value="programmes">Programmes</option>
            <option value="sessions">Sessions</option>
            <option value="unique">Unique participants</option>
            <option value="attendance">Attendance</option>
          </select>
        </label>
        <label>
          Programme Domain
          <select
            value={q.selectedDomain}
            onChange={(e) => update("selectedDomain", e.target.value)}
          >
            {PROGRAMME_DOMAINS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          Programme ranking
          <select
            value={q.ranking}
            onChange={(e) => update("ranking", e.target.value)}
          >
            <option value="unique">Unique participants</option>
            <option value="attendance">Attendance</option>
            <option value="repeat">Repeat participants</option>
          </select>
        </label>
        <label>
          Compare participant group
          <select
            value={q.factor || ""}
            onChange={(e) => update("factor", e.target.value)}
          >
            <option value="">All selected participants</option>
            {Object.entries(factors).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {q.factor && (
          <label>
            Group
            <select
              value={q.group || ""}
              onChange={(e) => update("group", e.target.value)}
            >
              <option value="">All groups</option>
              {report?.options.groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <details><summary>Report options</summary><div className="work-actions">
        <button className="button" onClick={() => void save()}>
          Save domain view
        </button>
        <button
          className="button"
          onClick={() => void present()}
          disabled={!report || loading || !!error}
        >
          Present / export domain report
        </button>
      </div></details>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {loading && <p role="status">Updating domain analysis…</p>}
      {report && !loading && !error && body(report)}
      {print && (
        <Suspense fallback={null}>
          <PresentationFrame
            title="Programme Domain Analysis"
            close={() => setPrint(null)}
          >
            {body(print, true)}
          </PresentationFrame>
        </Suspense>
      )}
      {detail && (
        <Suspense fallback={null}>
          <ProgrammeDialog {...detail} onClose={() => setDetail(null)} />
        </Suspense>
      )}
    </section>
  );
}
