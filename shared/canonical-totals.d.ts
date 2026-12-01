export const SENIOR_AGE_DEFAULT: number;
export const UNCLASSIFIED_LABEL: string;
export const DOMAIN_NON_ADDITIVE_NOTE: string;
export const PRIMARY_DOMAIN_NOTE: string;
export const CANONICAL_COUNTING_RULE: string;
export const REGISTRY_VS_PROFILES_NOTE: string;

export type CanonicalScope = {
  from?: string | null;
  to?: string | null;
  seniorAge?: number;
  now?: string | null;
};

export type CanonicalTotals = {
  scope: { from: string | null; to: string | null; seniorAge: number };
  coverage: { from: string | null; to: string | null };
  entries: number;
  seniorEntries: number;
  sessionsAttended: number;
  sessionsDelivered: number;
  sessionsWithNoAttendance: number;
  programmesAttended: number;
  programmesDelivered: number;
  programmesCatalogue: number;
  participantRecords: number;
  uniqueAllAges: number;
  uniqueSeniors: number;
  uniqueUnder60OrMissingAge: number;
  unclassifiedSessionsAttended: number;
  unclassifiedSessionsDelivered: number;
  countingRule: string;
};

export type CanonicalData = {
  participants?: {
    id: string;
    age?: number | null;
    gender?: string;
    race?: string;
    client?: boolean;
    boundary?: boolean;
  }[];
  programmes?: { id: string; domain?: string }[];
  sessions?: {
    id: string;
    programmeId: string;
    date: string;
    optional?: {
      aapDomainRaw?: string;
      eventTypeRaw?: string;
      eventTypes?: string[];
    };
  }[];
  attendance?: { participantId: string; sessionId: string }[];
};

export type DomainSettings = {
  domainGroups?: Record<string, string>;
  eventTypeMappings?: Record<string, { label?: string }>;
};

export function sessionDomainsShared(
  session: CanonicalData["sessions"] extends (infer T)[] | undefined ? T : never,
  programme: { domain?: string } | undefined,
  settings?: DomainSettings,
): string[];
export function primaryDomainForSession(
  session: CanonicalData["sessions"] extends (infer T)[] | undefined ? T : never,
  programme: { domain?: string } | undefined,
  settings?: DomainSettings,
): string | null;
export function canonicalScope(scope?: CanonicalScope): {
  from: string | null;
  to: string | null;
  seniorAge: number;
  now: string | null;
};
export function scopeKey(scope?: CanonicalScope): string;
export function countCanonicalTotals(
  data?: CanonicalData,
  scope?: CanonicalScope,
  settings?: DomainSettings,
): CanonicalTotals;

export type DomainAssignmentRow = {
  label: string;
  sessions: number;
  programmes: number;
  uniqueSeniors: number;
  entries: number;
  seniorEntries: number;
};
export function domainAssignmentTotals(
  data?: CanonicalData,
  scope?: CanonicalScope,
  settings?: DomainSettings,
): {
  rows: DomainAssignmentRow[];
  sums: {
    sessions: number;
    programmes: number;
    uniqueSeniors: number;
    entries: number;
    seniorEntries: number;
  };
  total: {
    sessions: number;
    programmes: number;
    uniqueSeniors: number;
    entries: number;
    seniorEntries: number;
  };
  note: string;
};

export type PrimaryDomainRow = {
  label: string;
  sessionsAttended: number;
  sessionsDelivered: number;
  programmes: number;
  uniqueSeniors: number;
  entries: number;
  seniorEntries: number;
};
export function primaryDomainTotals(
  data?: CanonicalData,
  scope?: CanonicalScope,
  settings?: DomainSettings,
): {
  rows: PrimaryDomainRow[];
  sums: {
    sessionsAttended: number;
    sessionsDelivered: number;
    programmes: number;
    entries: number;
    seniorEntries: number;
  };
  total: {
    sessionsAttended: number;
    sessionsDelivered: number;
    programmes: number;
    entries: number;
    seniorEntries: number;
  };
  note: string;
};

export function explainChartVsTable(args: {
  chartUniqueSeniors: number;
  tableUniqueAllAges: number;
  uniqueUnder60OrMissingAge?: number;
}): { difference: number; matches: boolean; explanation: string };

export function registryVsProfiles(args: {
  registeredClients: number;
  storedProfiles: number;
}): {
  registeredClients: number;
  storedProfiles: number;
  difference: number;
  note: string;
};

export function canonicalTotalsStripItems(canonical: CanonicalTotals | null | undefined): {
  label: string;
  value: number;
  note: string;
}[];
