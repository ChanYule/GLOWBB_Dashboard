export type User = { username: string; role: "admin" | "planner" | "viewer" };
export type Settings = {
  outreachRules?: import("../shared/outreach-priority-rules.js").OutreachRules;
  seniorAge: number;
  minority: string[];
  ageBands: number[];
  minSessions: number;
  minParticipants: number;
  privacyMinimum: number;
  reliability?: { cautionMinimum: number; comparisonFloor: number };
  engagement?: { regularFrom: number };
  riskMappings?: Record<
    string,
    { label: string; meaning: string; categories: string[]; noRisk: boolean }
  >;
  multipleRiskFactors?: boolean;
  timeBands?: number[];
  sharedTemplates?: SavedView[];
};
export type Stats = {
  clientReach: number;
  nonClientReach: number;
  inBoundary: number;
  outBoundary: number;
  unique: number;
  male: number;
  minority: number;
  knownGender: number;
  knownRace: number;
  malePct: number | null;
  minorityPct: number | null;
  unknownGender: number;
  unknownRace: number;
  attendance: number;
  seniorAttendance: number;
  sessions: number;
  repeat: number;
  firstObserved: number;
  frequency: number;
  average: number;
  allAges: number;
  returning: number;
  repeatRate: number | null;
  multiProgramme: number;
  multiDomain: number;
  programmes: number;
  // Canonical totals: the one period anchor shared by every page
  // (shared/canonical-totals.js). Present on the current-period summary
  // only — never on a per-month / per-programme / per-domain group or on
  // the previous-period comparison.
  canonical?: import("../shared/canonical-totals.js").CanonicalTotals;
};
export type Trend = Stats & { label: string; partial?: boolean };
export type Programme = Stats & {
  diagnostics?: import('../shared/programme-diagnostics.js').ProgrammeDiagnostic;
  id: string;
  name: string;
  domain: string;
  eventTypes?:string[];
  combinedDomains?:string[];
  sourceDomain?:string;
  recurring: boolean;
  trend: Trend[];
  sessionList: {
    id: string;
    date: string;
    start: number;
    end: number;
    venue?: string;
    eventTypes?: string[];
    combinedDomains?:string[];
    sourceDomain?:string;
    sourceEventType?:string|null;
  }[];
  optional: Record<string, unknown>;
};
export type Recommendation = {
  id: string;
  programme: string;
  category: string;
  target: string;
  evidence: string;
  figures: string;
  reason: string;
  action: string;
  next: string;
  limitations: string;
};
export type Filters = {
  from: string;
  to: string;
  domain: string;
  programme: string;
  target: string;
  interval: string;
  gender: string;
  race: string;
  client: string;
  boundary: string;
  ageBand: string;
  cfs?: string;
  weekday?: string;
  timeSlot?: string;
  observed?: string;
};
export type Target = {
  id: number;
  metric: string;
  value: number;
  start: string;
  end: string;
  programme_id?: string;
  current: number;
  previousCurrent?: number | null;
  progress: number;
  gap: number;
  daysRemaining: number;
};
export type Decision = {
  id: string;
  status: string;
  assigned?: string;
  plannedAction?: string;
  targetDate?: string;
  outcome?: string;
  notes: string;
  updated: string;
};
export type Dashboard = {
  summary: Stats;
  previous: (Stats & { from: string; to: string }) | null;
  trends: Trend[];
  programmes: Programme[];
  domains: Trend[];
  gender: Count[];
  race: Count[];
  ages: Count[];
  clients: Count[];
  boundary: Count[];
  frequency: Count[];
  timing: Trend[];
  duration: Trend[];
  insights: Insight[];
  metadata?: { lastImportAt: string | null; lastUpdatedAt?: string | null; generatedAt: string;reporting?:{label:string;version:number} };
  recommendations: Recommendation[];
  period: { from: string; to: string; now: string };
  coverage: { from: string | null; to: string | null };
  quality: Record<string, number>;
  options: {
    domains: string[];
    programmes: { id: string; name: string }[];
    races: string[];
    cfs?: string[];
  };
  settings: Settings;
  targets: Target[];
  decisions: Decision[];
};
export type Count = { label: string; value: number };
export type Insight = {
  category: "positive" | "attention" | "opportunity" | "pattern" | "quality";
  title: string;
  statistic: string;
  explanation: string;
  action: string;
  programmeId?: string;
};
export type Preview = {
  storageEstimate?: { databaseBytes:number; growthBytes:number; projectedBytes:number; allowanceBytes:number; monitorBytes:number; reviewBytes:number; remainingBytes:number; temporaryBytes:number; newRows:number; existingRows:number; level:"normal"|"monitor"|"review"; blocked:boolean };
  centreCounts?: Record<string,number>;
  centreSummaries?:Record<string,{rawRows:number;ready:number;duplicates:number;skipped:number;invalid:number;profileUpdates:number;sessionUpdates:number;resultingAttendance?:number;resultingProfiles?:number}>;
  classificationRevision?:number;
  flaggedRows?:number;
  issueCount?:number;
  unclassified?: number;
  deniedCentres?: string[];
  classificationReview?: {row:number;activity:string;location:string;reason:string}[];
  updatedSessions?: number;
  sessionChanges?:{programme:string;date:string;before:string;after:string}[];
  id: string;
  mode?: string;
  updatedProfiles?: number;
  matched?: number;
  missing?: number;
  resultingAttendance?: number;
  resultingParticipants?: number;
  rawRows: number;
  ready: number;
  duplicates: number;
  invalid: number;
  skipped: number;
  conflicts?: number;
  exactDuplicates: number;
  issues: { row: number; message: string }[];
  variants: string[][];
  preview: {
    row: number;
    programme: string;
    domain: string;
    date: string;
    start: number;
    end: number;
    warnings: string[];
    eventType?:string;
    centreId?:string;
    location?:string;
    status?:string;
  }[];
  reference: Record<string, string | number | null>;
  expectedReference: Record<string, string | number>;
};

export type AnalysisChart = {
  id: string;
  metric: string;
  group: string;
  type: string;
  wide?: boolean;
};
export type SavedView = {
  id: string;
  name: string;
  kpis: string[];
  charts: AnalysisChart[];
  filters: Filters;
  period?: string;
  columns?: string[];
};
export type Preferences = {
  views: SavedView[];
  active: string;
  template: string;
  draft?: SavedView;
};
