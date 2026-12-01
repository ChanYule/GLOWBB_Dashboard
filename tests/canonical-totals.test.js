import test from "node:test";
import assert from "node:assert/strict";
import {
  CANONICAL_COUNTING_RULE,
  DOMAIN_NON_ADDITIVE_NOTE,
  PRIMARY_DOMAIN_NOTE,
  countCanonicalTotals,
  domainAssignmentTotals,
  explainChartVsTable,
  primaryDomainForSession,
  primaryDomainTotals,
  canonicalTotalsStripItems,
  registryVsProfiles,
  scopeKey,
  sessionDomainsShared,
} from "../shared/canonical-totals.js";
import {
  HEADERS,
  analytics,
  defaults,
  inspectImport,
  parseRows,
} from "../server/domain.js";
import { openDb, readData, saveImport } from "../server/db.js";
import { createApp } from "../server/app.js";
import { programmeDomainReport } from "../server/event-report.js";

// Synthetic fixture only — no real member names or IDs.
// Period 2026-04-01..2026-11-30, now 2026-12-01, senior age 60.
const NOW = "2026-12-01";
const SCOPE = { from: "2026-04-01", to: "2026-11-30", seniorAge: 60, now: NOW };

function fixtureData() {
  const participants = [
    { id: "p-senior-1", age: 70, gender: "MALE", race: "CHINESE", client: true, boundary: true },
    { id: "p-senior-2", age: 82, gender: "FEMALE", race: "MALAY", client: false, boundary: true },
    { id: "p-under-60", age: 45, gender: "FEMALE", race: "INDIAN", client: true, boundary: false },
    { id: "p-missing-age", age: null, gender: "FEMALE", race: "CHINESE", client: true, boundary: true },
  ];
  const programmes = [
    { id: "pg-phys", name: "Gym", domain: "Physical" },
    { id: "pg-mixed", name: "Mixed", domain: "Physical Social & Cognitive" },
    { id: "pg-unclass", name: "Unmapped", domain: "Unspecified" },
    { id: "pg-catalogue-only", name: "Catalogue Only", domain: "Learning" },
  ];
  const sessions = [
    { id: "s1", programmeId: "pg-phys", date: "2026-04-05", start: 540, end: 600, optional: { aapDomainRaw: "Physical", eventTypes: [] } },
    { id: "s2", programmeId: "pg-phys", date: "2026-04-12", start: 540, end: 600, optional: { aapDomainRaw: "Physical", eventTypes: [] } },
    { id: "s3", programmeId: "pg-mixed", date: "2026-04-06", start: 540, end: 600, optional: { aapDomainRaw: "Physical Social & Cognitive", eventTypes: ["Cognitive"] } },
    { id: "s4", programmeId: "pg-unclass", date: "2026-04-07", start: 540, end: 600, optional: { aapDomainRaw: "Unspecified", eventTypes: [] } },
    { id: "s5", programmeId: "pg-phys", date: "2026-12-15", start: 540, end: 600, optional: { aapDomainRaw: "Physical", eventTypes: [] } },
    { id: "s6", programmeId: "pg-phys", date: "2026-03-01", start: 540, end: 600, optional: { aapDomainRaw: "Physical", eventTypes: [] } },
  ];
  const attendance = [
    { participantId: "p-senior-1", sessionId: "s1" },
    { participantId: "p-senior-2", sessionId: "s1" },
    { participantId: "p-under-60", sessionId: "s1" },
    { participantId: "p-senior-1", sessionId: "s1" }, // duplicate row: one attendance, not two
    { participantId: "p-senior-1", sessionId: "s3" },
    { participantId: "p-missing-age", sessionId: "s3" },
    { participantId: "p-senior-2", sessionId: "s4" },
    { participantId: "p-senior-1", sessionId: "s5" }, // future: excluded
    { participantId: "p-senior-1", sessionId: "s6" }, // before the period: excluded
  ];
  return { participants, programmes, sessions, attendance };
}

test("canonical totals separate delivered from attended and seniors from all ages", () => {
  const totals = countCanonicalTotals(fixtureData(), SCOPE);
  assert.equal(totals.entries, 6);
  assert.equal(totals.seniorEntries, 4);
  assert.equal(totals.sessionsAttended, 3);
  assert.equal(totals.sessionsDelivered, 4);
  assert.equal(totals.sessionsWithNoAttendance, 1);
  assert.equal(totals.programmesAttended, 3);
  assert.equal(totals.programmesDelivered, 3);
  assert.equal(totals.programmesCatalogue, 4);
  assert.equal(totals.participantRecords, 4);
  assert.equal(totals.uniqueAllAges, 4);
  assert.equal(totals.uniqueSeniors, 2);
  assert.equal(totals.uniqueUnder60OrMissingAge, 2);
  assert.equal(totals.unclassifiedSessionsAttended, 1);
  assert.equal(totals.unclassifiedSessionsDelivered, 1);
  assert.deepEqual(totals.coverage, { from: "2026-04-05", to: "2026-04-07" });
  assert.equal(totals.countingRule, CANONICAL_COUNTING_RULE);
  assert.deepEqual(totals.scope, { from: "2026-04-01", to: "2026-11-30", seniorAge: 60 });
});

test("canonical totals are identical for the same scope, however they are reached", () => {
  const data = fixtureData();
  assert.deepEqual(
    countCanonicalTotals(data, SCOPE),
    countCanonicalTotals(structuredClone(data), {
      now: NOW,
      to: "2026-11-30",
      seniorAge: 60,
      from: "2026-04-01",
    }),
  );
  assert.equal(
    scopeKey(SCOPE),
    scopeKey({ now: NOW, to: "2026-11-30", seniorAge: 60, from: "2026-04-01" }),
  );
  assert.notEqual(scopeKey(SCOPE), scopeKey({ ...SCOPE, to: "2026-10-31" }));
});

test("primary domain is the first domain named, including messy source labels", () => {
  const pg = (domain) => ({ id: "pg", domain });
  assert.equal(
    primaryDomainForSession(
      { optional: { aapDomainRaw: "Physical Social & Cognitive", eventTypes: [] } },
      pg("Physical Social & Cognitive"),
    ),
    "Physical",
  );
  assert.equal(
    primaryDomainForSession(
      { optional: { aapDomainRaw: "Volunterism", eventTypes: [] } },
      pg("Volunterism"),
    ),
    "Volunteerism",
  );
  assert.equal(
    primaryDomainForSession(
      { optional: { aapDomainRaw: "Physical Physical", eventTypes: [] } },
      pg("Physical Physical"),
    ),
    "Physical",
  );
  assert.equal(
    primaryDomainForSession(
      { optional: { aapDomainRaw: "Others", eventTypes: ["Learning"] } },
      pg("Others"),
    ),
    "Learning",
  );
  assert.equal(
    primaryDomainForSession(
      { optional: { aapDomainRaw: "Unspecified", eventTypes: [] } },
      pg("Unspecified"),
    ),
    null,
  );
  assert.equal(
    primaryDomainForSession(
      { optional: { aapDomainRaw: "Cognitive stimulating activity", eventTypes: [] } },
      pg("Cognitive stimulating activity"),
      { domainGroups: { "Cognitive stimulating activity": "Cognitive" } },
    ),
    "Cognitive",
  );
  // The assignment view still only recognises the exact tokens: the
  // space-separated compound contributes Cognitive (from the Event Type),
  // not Physical. Primary and assignment can therefore differ for one
  // session, and both are reported honestly.
  assert.deepEqual(
    sessionDomainsShared(
      { optional: { aapDomainRaw: "Physical Social & Cognitive", eventTypes: ["Cognitive"] } },
      pg("Physical Social & Cognitive"),
    ),
    ["Cognitive"],
  );
});

test("domain-assignment rows are labelled non-additive and do not sum to the total", () => {
  const data = fixtureData();
  const canonical = countCanonicalTotals(data, SCOPE);
  const assigned = domainAssignmentTotals(data, SCOPE);
  assert.equal(assigned.note, DOMAIN_NON_ADDITIVE_NOTE);
  // s4 is unclassified, so assignment sessions (2) are below attended (3);
  // a multi-domain session would push them above it. Either way the rows
  // are not a partition of the total.
  assert.notEqual(assigned.sums.sessions, canonical.sessionsAttended);
  assert.equal(assigned.total.sessions, canonical.sessionsAttended);
  assert.equal(assigned.total.entries, canonical.entries);
  assert.equal(assigned.total.uniqueSeniors, canonical.uniqueSeniors);
  assert.equal(assigned.rows.find((r) => r.label === "Physical").sessions, 1);
  assert.equal(assigned.rows.find((r) => r.label === "Cognitive").sessions, 1);
  assert.equal(assigned.rows.find((r) => r.label === "Cognitive").entries, 2);
});

test("primary-domain rows sum exactly to the canonical total for sessions and entries", () => {
  const data = fixtureData();
  const canonical = countCanonicalTotals(data, SCOPE);
  const primary = primaryDomainTotals(data, SCOPE);
  assert.equal(primary.note, PRIMARY_DOMAIN_NOTE);
  assert.equal(primary.sums.sessionsAttended, canonical.sessionsAttended);
  assert.equal(primary.sums.sessionsDelivered, canonical.sessionsDelivered);
  assert.equal(primary.sums.entries, canonical.entries);
  assert.equal(primary.sums.seniorEntries, canonical.seniorEntries);
  assert.equal(primary.sums.programmes, canonical.programmesDelivered);
  assert.equal(primary.total.sessionsAttended, canonical.sessionsAttended);
  assert.equal(primary.total.sessionsDelivered, canonical.sessionsDelivered);
  const physical = primary.rows.find((r) => r.label === "Physical");
  assert.equal(physical.sessionsAttended, 2);
  assert.equal(physical.sessionsDelivered, 3);
  assert.equal(physical.entries, 5);
  assert.equal(physical.programmes, 2);
  const unclassified = primary.rows.find((r) => r.label === "Unclassified");
  assert.equal(unclassified.sessionsAttended, 1);
  assert.equal(unclassified.sessionsDelivered, 1);
  assert.equal(unclassified.entries, 1);
  assert.equal(unclassified.programmes, 1);
  // Unique seniors still overlap across primary-domain rows: one person
  // may attend programmes in different primary domains. The module must
  // not pretend otherwise.
  const uniqueSum = primary.rows.reduce((n, r) => n + r.uniqueSeniors, 0);
  assert.ok(uniqueSum > canonical.uniqueSeniors);
});

test("chart vs table gap is exactly the under-60s plus missing ages", () => {
  const explained = explainChartVsTable({
    chartUniqueSeniors: 1281,
    tableUniqueAllAges: 1343,
    uniqueUnder60OrMissingAge: 62,
  });
  assert.equal(explained.difference, 62);
  assert.equal(explained.matches, true);
  assert.match(explained.explanation, /under 60 or with no recorded age/);
  assert.equal(
    explainChartVsTable({
      chartUniqueSeniors: 1281,
      tableUniqueAllAges: 1343,
      uniqueUnder60OrMissingAge: 61,
    }).matches,
    false,
  );
});

test("registry clients and stored profiles are labelled as different universes", () => {
  const compared = registryVsProfiles({ registeredClients: 1370, storedProfiles: 1365 });
  assert.equal(compared.difference, 5);
  assert.match(compared.note, /different counts, not two views of one number/);
});

test("empty data gives a zero canonical total, never NaN", () => {
  const totals = countCanonicalTotals(
    { participants: [], programmes: [], sessions: [], attendance: [] },
    SCOPE,
  );
  assert.equal(totals.entries, 0);
  assert.equal(totals.uniqueAllAges, 0);
  assert.equal(totals.uniqueSeniors, 0);
  assert.deepEqual(totals.coverage, { from: null, to: null });
  assert.deepEqual(primaryDomainTotals(
    { participants: [], programmes: [], sessions: [], attendance: [] },
    SCOPE,
  ).sums, {
    sessionsAttended: 0,
    sessionsDelivered: 0,
    programmes: 0,
    entries: 0,
    seniorEntries: 0,
  });
});

// Cross-page identity: the Overview engine and the Programme Analysis
// engine must produce the same canonical object for the same period.
const row = (id, date, primary, event, programme, age = "70") => [
  id,
  "MALE",
  age,
  "MALAY",
  "4",
  "YES",
  "YES",
  programme,
  primary,
  `${date}, 09:00 AM - 10:00 AM`,
  event,
];

test("Overview and Programme Analysis agree on canonical totals for the same period", () => {
  const db = openDb(":memory:");
  const app = createApp(db);
  const actor = db
    .prepare("SELECT id FROM users WHERE username='__local_workspace__'")
    .get().id;
  try {
    const parsed = parseRows([
      [...HEADERS, "Activity Name/Event Type"],
      row("a", "2026-04-05", "Physical", "Cognitive", "Gym", "70"),
      row("b", "2026-04-05", "Physical", "Cognitive", "Gym", "45"),
      row("a", "2026-04-06", "Physical Social & Cognitive", "", "Mixed", "70"),
      row("c", "2026-04-07", "Unspecified", "", "Unmapped", "82"),
    ]);
    const review = inspectImport(parsed, readData(db));
    saveImport(db, parsed, review, actor);
    const data = readData(db);
    const settings = { ...defaults, staffAnalysisFull: true };
    const overview = analytics(
      data,
      settings,
      { from: "2026-04-01", to: "2026-11-30" },
      "2026-12-01",
      "overview",
    );
    const analysis = programmeDomainReport(
      { data, settings, registry: [], profiles: [], feedback: [] },
      { from: "2026-04-01", to: "2026-11-30", target: "all" },
      "2026-12-01",
    );
    assert.deepEqual(analysis.canonical, overview.summary.canonical);
    assert.equal(overview.summary.canonical.sessionsAttended, overview.summary.sessions);
    assert.equal(overview.summary.canonical.programmesAttended, overview.summary.programmes);
    assert.equal(overview.summary.canonical.uniqueAllAges, overview.summary.allAges);
    assert.equal(overview.summary.canonical.uniqueSeniors, overview.summary.unique);
    // Delivered sessions are the Programme Analysis total; attended
    // sessions are the Overview total. Both are now visible on both pages.
    assert.equal(analysis.total.sessions, overview.summary.canonical.sessionsDelivered);
    assert.equal(analysis.canonical.sessionsWithNoAttendance, 0);
    assert.equal(overview.summary.canonical.unclassifiedSessionsAttended, 1);
    assert.equal(overview.summary.canonical.unclassifiedSessionsDelivered, 1);
    assert.equal(analysis.primaryDomains.length, 6);
    const primary = analysis.primaryDomains.find((r) => r.label === "Physical");
    assert.equal(primary.sessionsAttended, 2);
    assert.equal(primary.sessions, 2);
    const unclassified = analysis.primaryDomains.find((r) => r.label === "Unclassified");
    assert.equal(unclassified.sessionsAttended, 1);
    void app;
  } finally {
    db.close();
  }
});

test("canonical strip flags unclassified sessions instead of hiding them", () => {
  const totals = countCanonicalTotals(fixtureData(), SCOPE);
  const items = canonicalTotalsStripItems(totals);
  const unclassified = items.find((i) => i.label === "Unclassified sessions");
  assert.ok(unclassified, "strip must show unclassified sessions");
  assert.equal(unclassified.value, totals.unclassifiedSessionsDelivered);
  assert.match(unclassified.note, /remain in overall totals/);
  assert.equal(items.length, 6);
});
