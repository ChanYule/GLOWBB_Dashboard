// Canonical totals — the single definition of "how many" for this dashboard.
//
// Root causes this module exists to fix (SEEN Bukit Batok walkthrough,
// 2026-12-01; every discrepancy below was traced to code, not guessed):
//  1. Sessions: Overview counted sessions with >= 1 attendance row
//     (server/domain.js stats(), server/sql-dashboard.js `selected` CTE),
//     while Programme Analysis counted delivered sessions whether or not
//     anyone attended (server/event-report.js allSessions). Live gap: +44.
//  2. Programmes / participants: the same attended-only vs catalogue /
//     stored-rows split. Overview programmes = distinct programmes with
//     attendance in the period (237); Data & settings programmes = every
//     catalogue row (239). Overview unique participants = distinct people
//     with attendance in the period (2,634); Data & settings participant
//     records = every stored participant row (2,728).
//  3. Domains double-count by design: one session / attendance row /
//     person is added to every domain it carries, while the total counts
//     each once (server/event-report.js addSession/attach,
//     server/domain.js domains, server/sql-dashboard.js `domain` UNION).
//     Domain rows therefore must never be presented as if they add up.
//  4. Chart vs table: the Overview chart shows unique *seniors*
//     (age >= seniorAge, age known) per month; the monthly table shows
//     unique participants of *all ages*. April differed by 62 — the
//     under-60s plus people with no recorded age.
//  5. Registry vs stored profiles: registered clients come from the
//     current registry snapshot (member_registry, client=true, not
//     archived); stored profiles are every `participants` row ever stored.
//     They are different universes and cannot be reconciled by counting
//     harder; they must be labelled as such.
//
// Rules of this module:
//  - Canonical totals are for ONE scope: a centre (the caller already
//    selects the centre workspace) + a date period + official reporting
//    exclusions already applied to the data handed in. Audience filters
//    (gender, race, age band, client, boundary) and domain/programme
//    filters do NOT change canonical totals; they narrow the page's own
//    filtered numbers, which must be labelled as a subset. That is why
//    the same canonical object is valid on every page for the same period.
//  - "Delivered" = a session exists in the period (programme known,
//    date <= now). "Attended" = that session has >= 1 attendance row.
//    Both are reported; their difference is sessions with no attendance,
//    not a rounding error.
//  - "Unique participants (all ages)" counts every distinct person with
//    attendance, including under-60s and missing ages. "Unique seniors"
//    counts distinct people aged >= seniorAge with a known age. Their
//    difference is reported as one combined figure,
//    uniqueUnder60OrMissingAge, because that is exactly the chart/table
//    gap and neither source splits it further in the SQL fast path.
//  - Source fields are never rewritten. A primary domain is a *derived*
//    reporting label only (see primaryDomainForSession).
//  - No real member data lives here. Tests use synthetic fixtures only.
import {
  activityDomains,
  DOMAIN_ALIASES,
  PROGRAMME_DOMAINS,
} from "./activity-domains.js";

export const SENIOR_AGE_DEFAULT = 60;

export const UNCLASSIFIED_LABEL = "Unclassified";

export const DOMAIN_NON_ADDITIVE_NOTE =
  "Rows do not add to the total — a session, programme or person can carry more than one domain, so the same session, attendance entry or person is counted in every domain it carries. The total counts each session, entry and person once.";

export const PRIMARY_DOMAIN_NOTE =
  "Primary-domain rows add up for sessions and attendance entries: each session is counted under exactly one primary domain. Unique people can still appear in more than one primary-domain row, because one person may attend programmes in different domains — do not add the unique-people column.";

export const CANONICAL_COUNTING_RULE =
  "Canonical totals for this centre and period, official reporting. " +
  "They are the same on every page for the same period: audience filters (gender, race, age band, client, boundary) and domain or programme filters narrow a page's own numbers, they do not change these totals. " +
  "Sessions delivered counts every scheduled session in the period, whether or not anyone attended. " +
  "Sessions with attendance counts only sessions with at least one recorded attendance entry. " +
  "Unique participants (all ages) counts every distinct person with attendance in the period, including people under the senior age and people with no recorded age. " +
  "Unique seniors counts distinct people aged 60+ with a known age. " +
  "Attendance entries counts recorded attendance rows. " +
  "Programmes with attendance counts distinct programmes with attendance in the period; the programme catalogue counts every programme record in the official reporting layer, including programmes with no sessions or no attendance in this period. " +
  "Programmes excluded by an approved reporting rule are not in the reporting-layer catalogue; they remain in saved records (Data & settings).";

export const REGISTRY_VS_PROFILES_NOTE =
  "Registered clients and stored participant profiles are different counts, not two views of one number. " +
  "Registered clients come from the current client-registry snapshot (client = yes, not archived). " +
  "Stored participant profiles count every participant row ever stored in this centre, including people who only ever attended and people who are only in the registry. " +
  "A difference between them is expected; a same-day live check is needed before treating a small gap as an error.";

const keyOf = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-SG");

const canonicalName = (word) => {
  const found = PROGRAMME_DOMAINS.find((name) => keyOf(name) === keyOf(word));
  return found || DOMAIN_ALIASES[keyOf(word)] || null;
};

// The first recognised domain word in a raw label, scanning left to right.
// This is the primary-domain policy: when a source label names several
// domains ("Physical Social & Cognitive") the first one named is primary.
// Exact-phrase admin mappings (domainGroups / eventTypeMappings) win over
// word scanning, and only their first listed domain is taken.
function firstRecognisedDomain(value, settings = {}) {
  if (value === null || value === undefined) return null;
  const raw = String(value);
  if (!raw.trim()) return null;
  const mapped =
    settings.domainGroups?.[raw] ?? settings.eventTypeMappings?.[raw]?.label;
  if (mapped) {
    for (const part of String(mapped).split(/[&,]/)) {
      const hit = firstRecognisedDomain(part, {});
      if (hit) return hit;
    }
    return null;
  }
  for (const word of raw.split(/[&,;\s]+/)) {
    const hit = canonicalName(word);
    if (hit) return hit;
  }
  return null;
}

// Same derivation as server/programme-domains.js sessionDomains(), kept in
// the shared module so the canonical totals and the server agree on what
// "has a domain" means. Primary = the session's AAP Domain when the key
// exists, else the programme's domain; secondary = Event Types.
export function sessionDomainsShared(session, programme, settings = {}) {
  const raw = session?.optional || {};
  const primary = Object.hasOwn(raw, "aapDomainRaw")
    ? raw.aapDomainRaw
    : programme?.domain;
  const secondary =
    raw.eventTypes ?? String(raw.eventTypeRaw ?? "").split(",");
  return activityDomains(primary, secondary, settings);
}

// Primary domain for one session: the first recognised domain named by the
// session's AAP Domain (falling back to the programme's domain), then the
// first recognised domain named by its Event Types, in order. Returns null
// when nothing recognised is named — the caller reports that session as
// Unclassified and keeps it in the totals.
export function primaryDomainForSession(session, programme, settings = {}) {
  const raw = session?.optional || {};
  const primarySource = Object.hasOwn(raw, "aapDomainRaw")
    ? raw.aapDomainRaw
    : programme?.domain;
  const fromPrimary = firstRecognisedDomain(primarySource, settings);
  if (fromPrimary) return fromPrimary;
  const eventTypes =
    raw.eventTypes ?? String(raw.eventTypeRaw ?? "").split(",");
  for (const eventType of Array.isArray(eventTypes) ? eventTypes : [eventTypes]) {
    const hit = firstRecognisedDomain(eventType, settings);
    if (hit) return hit;
  }
  return null;
}

export function canonicalScope(scope = {}) {
  return {
    from: scope.from || null,
    to: scope.to || null,
    seniorAge:
      Number.isFinite(Number(scope.seniorAge)) && Number(scope.seniorAge) > 0
        ? Number(scope.seniorAge)
        : SENIOR_AGE_DEFAULT,
    now: scope.now || null,
  };
}

// Stable cache/scope key: the same scope always produces the same key,
// regardless of the order the fields were supplied in.
export function scopeKey(scope = {}) {
  const { from, to, seniorAge, now } = canonicalScope(scope);
  return JSON.stringify({ from, to, seniorAge, now });
}

const inPeriod = (date, from, to) =>
  (!from || date >= from) && (!to || date <= to);

export function countCanonicalTotals(data = {}, scope = {}, settings = {}) {
  const { from, to, seniorAge, now } = canonicalScope(scope);
  const participants = data.participants || [];
  const programmes = data.programmes || [];
  const sessions = data.sessions || [];
  const attendance = data.attendance || [];
  const pmap = new Map(participants.map((p) => [p.id, p]));
  const pgmap = new Map(programmes.map((p) => [p.id, p]));
  const smap = new Map(sessions.map((s) => [s.id, s]));
  const isSenior = (p) => p?.age !== null && p?.age !== undefined && p.age >= seniorAge;

  const deliveredSessions = sessions.filter(
    (s) =>
      pgmap.has(s.programmeId) &&
      (!now || s.date <= now) &&
      inPeriod(s.date, from, to),
  );
  const deliveredSessionIds = new Set(deliveredSessions.map((s) => s.id));

  // One row per person x session: the attendance primary key in the
  // database is exactly this pair, so a duplicate row here is a data
  // error, not a second attendance.
  const seenAttendance = new Set();
  const attendedRows = [];
  for (const a of attendance) {
    const key = `${a.participantId}:${a.sessionId}`;
    if (seenAttendance.has(key)) continue;
    seenAttendance.add(key);
    const p = pmap.get(a.participantId);
    const s = smap.get(a.sessionId);
    if (!p || !s) continue;
    const pg = pgmap.get(s.programmeId);
    if (!pg) continue;
    if (now && s.date > now) continue;
    if (!inPeriod(s.date, from, to)) continue;
    attendedRows.push({ ...a, p, s, pg });
  }

  const attendedSessionIds = new Set(attendedRows.map((a) => a.s.id));
  const attendedProgrammeIds = new Set(attendedRows.map((a) => a.pg.id));
  const deliveredProgrammeIds = new Set(
    deliveredSessions.map((s) => s.programmeId),
  );
  const allAgesPeople = new Map(attendedRows.map((a) => [a.p.id, a.p]));
  const seniorPeople = new Map(
    attendedRows.filter((a) => isSenior(a.p)).map((a) => [a.p.id, a.p]),
  );
  const dates = attendedRows.map((a) => a.s.date).sort();
  const unclassifiedDelivered = deliveredSessions.filter(
    (s) => sessionDomainsShared(s, pgmap.get(s.programmeId), settings).length === 0,
  ).length;
  const unclassifiedAttended = [...attendedSessionIds].filter((id) => {
    const s = smap.get(id);
    return sessionDomainsShared(s, pgmap.get(s.programmeId), settings).length === 0;
  }).length;

  return {
    scope: { from, to, seniorAge },
    coverage: { from: dates[0] || null, to: dates.at(-1) || null },
    entries: attendedRows.length,
    seniorEntries: attendedRows.filter((a) => isSenior(a.p)).length,
    sessionsAttended: attendedSessionIds.size,
    sessionsDelivered: deliveredSessionIds.size,
    sessionsWithNoAttendance:
      deliveredSessionIds.size - attendedSessionIds.size,
    programmesAttended: attendedProgrammeIds.size,
    programmesDelivered: deliveredProgrammeIds.size,
    // Programmes in the data handed in — the official reporting layer.
    // Programmes excluded by an approved reporting rule never reach
    // this function (server/reporting-policy.js project()), so this is
    // the reporting-layer catalogue, not the raw saved-records count.
    programmesCatalogue: programmes.length,
    participantRecords: participants.length,
    uniqueAllAges: allAgesPeople.size,
    uniqueSeniors: seniorPeople.size,
    // Combined on purpose: this is exactly the chart (seniors) vs monthly
    // table (all ages) gap, and the SQL fast path cannot split it further.
    uniqueUnder60OrMissingAge: allAgesPeople.size - seniorPeople.size,
    unclassifiedSessionsAttended: unclassifiedAttended,
    unclassifiedSessionsDelivered: unclassifiedDelivered,
    countingRule: CANONICAL_COUNTING_RULE,
  };
}

// Domain-assignment totals: the overlapping view. Each attended session,
// entry and senior is counted in EVERY domain it carries. The returned
// sums deliberately exceed the canonical total — that is the point, and
// the note says so. Use primaryDomainTotals() when rows must add up.
export function domainAssignmentTotals(data = {}, scope = {}, settings = {}) {
  const canonical = countCanonicalTotals(data, scope, settings);
  const { from, to, seniorAge } = canonical.scope;
  const now = canonicalScope(scope).now;
  const pmap = new Map((data.participants || []).map((p) => [p.id, p]));
  const pgmap = new Map((data.programmes || []).map((p) => [p.id, p]));
  const smap = new Map((data.sessions || []).map((s) => [s.id, s]));
  const isSenior = (p) => p?.age !== null && p?.age !== undefined && p.age >= seniorAge;
  const seen = new Set();
  const rowsByDomain = new Map(
    PROGRAMME_DOMAINS.map((label) => [
      label,
      {
        label,
        sessions: new Set(),
        programmes: new Set(),
        seniorPeople: new Set(),
        entries: 0,
        seniorEntries: 0,
      },
    ]),
  );
  for (const a of data.attendance || []) {
    const key = `${a.participantId}:${a.sessionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const p = pmap.get(a.participantId);
    const s = smap.get(a.sessionId);
    if (!p || !s) continue;
    const pg = pgmap.get(s.programmeId);
    if (!pg) continue;
    if (now && s.date > now) continue;
    if (!inPeriod(s.date, from, to)) continue;
    for (const label of sessionDomainsShared(s, pg, settings)) {
      const row = rowsByDomain.get(label);
      row.sessions.add(s.id);
      row.programmes.add(pg.id);
      row.entries += 1;
      if (isSenior(p)) {
        row.seniorPeople.add(p.id);
        row.seniorEntries += 1;
      }
    }
  }
  const rows = PROGRAMME_DOMAINS.map((label) => {
    const row = rowsByDomain.get(label);
    return {
      label,
      sessions: row.sessions.size,
      programmes: row.programmes.size,
      uniqueSeniors: row.seniorPeople.size,
      entries: row.entries,
      seniorEntries: row.seniorEntries,
    };
  });
  const sums = rows.reduce(
    (total, row) => ({
      sessions: total.sessions + row.sessions,
      programmes: total.programmes + row.programmes,
      uniqueSeniors: total.uniqueSeniors + row.uniqueSeniors,
      entries: total.entries + row.entries,
      seniorEntries: total.seniorEntries + row.seniorEntries,
    }),
    { sessions: 0, programmes: 0, uniqueSeniors: 0, entries: 0, seniorEntries: 0 },
  );
  return {
    rows,
    sums,
    total: {
      sessions: canonical.sessionsAttended,
      programmes: canonical.programmesAttended,
      uniqueSeniors: canonical.uniqueSeniors,
      entries: canonical.entries,
      seniorEntries: canonical.seniorEntries,
    },
    note: DOMAIN_NON_ADDITIVE_NOTE,
  };
}

// Primary-domain totals: the view that adds up. Each session is counted
// under exactly one primary domain (or Unclassified), so sessions and
// entries sum exactly to the canonical total. Programmes are assigned one
// primary domain each — the most frequent primary among their delivered
// sessions in the period, ties broken in canonical domain order — so the
// programme column also sums. Unique seniors still overlap across rows
// (one person may attend programmes in different primary domains) and
// must not be added; the note says so.
export function primaryDomainTotals(data = {}, scope = {}, settings = {}) {
  const canonical = countCanonicalTotals(data, scope, settings);
  const { from, to, seniorAge } = canonical.scope;
  const now = canonicalScope(scope).now;
  const pmap = new Map((data.participants || []).map((p) => [p.id, p]));
  const pgmap = new Map((data.programmes || []).map((p) => [p.id, p]));
  const smap = new Map((data.sessions || []).map((s) => [s.id, s]));
  const isSenior = (p) => p?.age !== null && p?.age !== undefined && p.age >= seniorAge;
  const labels = [...PROGRAMME_DOMAINS, UNCLASSIFIED_LABEL];
  const primaryOfSession = new Map();
  for (const s of data.sessions || []) {
    if (!pgmap.has(s.programmeId)) continue;
    if (now && s.date > now) continue;
    if (!inPeriod(s.date, from, to)) continue;
    primaryOfSession.set(
      s.id,
      primaryDomainForSession(s, pgmap.get(s.programmeId), settings) ||
        UNCLASSIFIED_LABEL,
    );
  }
  // One primary domain per programme: most frequent among its delivered
  // sessions in the period; ties break in canonical domain order, with
  // Unclassified last.
  const programmePrimary = new Map();
  const countsByProgramme = new Map();
  for (const [sessionId, label] of primaryOfSession) {
    const programmeId = smap.get(sessionId)?.programmeId;
    if (!programmeId) continue;
    if (!countsByProgramme.has(programmeId))
      countsByProgramme.set(programmeId, new Map());
    const counts = countsByProgramme.get(programmeId);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  for (const [programmeId, counts] of countsByProgramme) {
    let best = null;
    for (const label of labels) {
      const count = counts.get(label) || 0;
      if (!best || count > best.count) best = { label, count };
    }
    if (best) programmePrimary.set(programmeId, best.label);
  }
  const rowsByLabel = new Map(
    labels.map((label) => [
      label,
      {
        label,
        sessionsAttended: new Set(),
        sessionsDelivered: new Set(),
        programmes: new Set(),
        seniorPeople: new Set(),
        entries: 0,
        seniorEntries: 0,
      },
    ]),
  );
  for (const [sessionId, label] of primaryOfSession) {
    const row = rowsByLabel.get(label);
    row.sessionsDelivered.add(sessionId);
    const programmeId = smap.get(sessionId)?.programmeId;
    if (programmeId && programmePrimary.get(programmeId) === label)
      row.programmes.add(programmeId);
  }
  const seen = new Set();
  for (const a of data.attendance || []) {
    const key = `${a.participantId}:${a.sessionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const p = pmap.get(a.participantId);
    const s = smap.get(a.sessionId);
    if (!p || !s) continue;
    const pg = pgmap.get(s.programmeId);
    if (!pg) continue;
    if (now && s.date > now) continue;
    if (!inPeriod(s.date, from, to)) continue;
    const label = primaryOfSession.get(s.id) || UNCLASSIFIED_LABEL;
    const row = rowsByLabel.get(label);
    row.sessionsAttended.add(s.id);
    row.entries += 1;
    if (isSenior(p)) {
      row.seniorPeople.add(p.id);
      row.seniorEntries += 1;
    }
  }
  const rows = labels.map((label) => {
    const row = rowsByLabel.get(label);
    return {
      label,
      sessionsAttended: row.sessionsAttended.size,
      sessionsDelivered: row.sessionsDelivered.size,
      programmes: row.programmes.size,
      uniqueSeniors: row.seniorPeople.size,
      entries: row.entries,
      seniorEntries: row.seniorEntries,
    };
  });
  const sums = rows.reduce(
    (total, row) => ({
      sessionsAttended: total.sessionsAttended + row.sessionsAttended,
      sessionsDelivered: total.sessionsDelivered + row.sessionsDelivered,
      programmes: total.programmes + row.programmes,
      entries: total.entries + row.entries,
      seniorEntries: total.seniorEntries + row.seniorEntries,
    }),
    {
      sessionsAttended: 0,
      sessionsDelivered: 0,
      programmes: 0,
      entries: 0,
      seniorEntries: 0,
    },
  );
  return {
    rows,
    sums,
    total: {
      sessionsAttended: canonical.sessionsAttended,
      sessionsDelivered: canonical.sessionsDelivered,
      // Programmes in a primary-domain row are programmes *delivered*
      // under that primary domain, so this column sums to programmes
      // delivered, not programmes with attendance.
      programmes: canonical.programmesDelivered,
      entries: canonical.entries,
      seniorEntries: canonical.seniorEntries,
    },
    note: PRIMARY_DOMAIN_NOTE,
  };
}

// Chart (unique seniors) vs monthly table (unique all ages): the gap is
// exactly the people the chart excludes — under-60s plus missing ages.
export function explainChartVsTable({
  chartUniqueSeniors,
  tableUniqueAllAges,
  uniqueUnder60OrMissingAge,
}) {
  const difference = tableUniqueAllAges - chartUniqueSeniors;
  return {
    difference,
    matches:
      uniqueUnder60OrMissingAge !== undefined &&
      difference === uniqueUnder60OrMissingAge,
    explanation:
      "The chart shows unique seniors (age 60+, age known); the monthly table shows unique participants of all ages. " +
      `The gap of ${difference} is the people under 60 or with no recorded age in that month.`,
  };
}

export function registryVsProfiles({ registeredClients, storedProfiles }) {
  return {
    registeredClients,
    storedProfiles,
    difference: registeredClients - storedProfiles,
    note: REGISTRY_VS_PROFILES_NOTE,
  };
}

// Items for the canonical totals strip shown on every page, in plain words.
export function canonicalTotalsStripItems(canonical) {
  if (!canonical) return [];
  return [
    {
      label: "Sessions delivered",
      value: canonical.sessionsDelivered,
      note: `${canonical.sessionsWithNoAttendance} with no recorded attendance`,
    },
    {
      label: "Sessions with attendance",
      value: canonical.sessionsAttended,
      note: "Sessions with at least one attendance entry",
    },
    {
      label: "Programmes with attendance",
      value: canonical.programmesAttended,
      note: `${canonical.programmesCatalogue} in the programme catalogue`,
    },
    {
      label: "Unique participants (all ages)",
      value: canonical.uniqueAllAges,
      note: `${canonical.uniqueSeniors} aged 60+; ${canonical.uniqueUnder60OrMissingAge} under 60 or age not recorded`,
    },
    {
      label: "Attendance entries",
      value: canonical.entries,
      note: `${canonical.seniorEntries} by seniors aged 60+`,
    },
    {
      label: "Unclassified sessions",
      value: canonical.unclassifiedSessionsDelivered,
      note: `${canonical.unclassifiedSessionsAttended} with attendance · remain in overall totals, excluded from the five-domain charts`,
    },
  ];
}
