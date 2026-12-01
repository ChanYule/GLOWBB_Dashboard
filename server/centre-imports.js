import { encodeAttendancePreview, decodeAttendancePreview } from "./attendance-preview-payload.js";
import { projectAttendanceStorage } from "./postgres.js";
import { setImmediate as yieldToRequests } from "node:timers/promises";
import {sourceClassification} from './programme-domains.js';
import {activityDomains} from '../shared/activity-domains.js';
import {IMPORT_BATCH_ROWS} from "./import-batches.js";
import {MAX_IMPORT_ROWS,MAX_IMPORT_MB,POSTGRES_ATTENDANCE_ROWS,POSTGRES_ATTENDANCE_MB} from "../shared/upload-limits.js";
import {reportingConfiguration} from './reporting-policy.js';
import { randomBytes } from "node:crypto";
import {importFileUpload} from "./large-uploads.js";
import { readMatrix, parseRows, inspectImport } from "./domain.js";
import { readData, getSettings } from "./db.js";
import { sqlitePreviews } from "./previews.js";
import {
  CENTRES,
  classifyCentre,
  normalizeCentreLocation,
} from "../shared/centres.js";
const fail = (status, message) => Object.assign(Error(message), { status });
export function classifyMatrix(matrix, overrides = {}) {
  if (!matrix.length) throw fail(400, "The file is empty.");
  const headers = matrix[0].map((v) => String(v ?? "").trim()),
    indices = headers
      .map((h, i) => (/^(centre|centres)$/i.test(h) ? i : -1))
      .filter((i) => i >= 0),
    activity = headers.indexOf("Activity Name");
  const classifications = new Map();
  for (let i = 1; i < matrix.length; i++) {
    if (matrix[i].every((v) => String(v ?? "").trim() === "")) continue;
    const values = indices.map((j) => String(matrix[i][j] ?? ""));
    const canonical = values.map(normalizeCentreLocation);
    const location =
      values.length > 1 &&
      (canonical.some((v) => !v) || new Set(canonical).size > 1)
        ? "Ambiguous Centre/Centres columns"
        : values[0];
    classifications.set(i + 1, {
      ...classifyCentre(
        location,
        matrix[i][activity],
        overrides[String(i + 1)],
      ),
      sourceLocations: indices.map((j) => ({
        header: headers[j],
        value: matrix[i][j] ?? "",
      })),
    });
  }
  let parsed;
  try {
    parsed = parseRows(matrix);
  } catch (error) {
    throw fail(400, error.message);
  }
  const counts = Object.fromEntries(CENTRES.map((c) => [c.id, 0]));
  let unclassified = 0;
  for (const [row, c] of classifications) {
    if (c.centreId) counts[c.centreId]++;
    else {
      unclassified++;
      if (
        !parsed.issues.some(
          (i) => i.row === row && i.message.includes("Activity Name"),
        )
      )
        parsed.issues.push({ row, message: c.reason, code: "centre" });
    }
  }
  parsed.rows = parsed.rows
    .filter((r) => classifications.get(r.row)?.centreId)
    .map((r) => {
      const c = classifications.get(r.row);
      return {
        ...r,
        centreId: c.centreId,
        participant: {
          ...r.participant,
          sourceClientStatus: r.participant.client,
          client: null,
        },
        session: {
          ...r.session,
          optional: { ...r.session.optional, centreClassification: c },
        },
      };
    });
  return {
    parsed,
    classifications,
    counts,
    unclassified,
    review: [...classifications]
      .filter(([, c]) => !c.centreId)
      .slice(0, 100)
      .map(([row, c]) => ({
        row,
        activity: String(c.activityRaw ?? ""),
        location: c.sourceLocations.length>1?c.sourceLocations.map(s=>s.header+': '+String(s.value)).join(' / '):String(c.locationRaw ?? ""),
        reason: c.reason,
      })),
  };
}
export function mountCentreImports(
  app,
  { control, workspaces, access, audit, mirror, drafts },
) {
  const upload = importFileUpload(drafts ? POSTGRES_ATTENDANCE_MB : MAX_IMPORT_MB);
  const rowLimit = drafts ? POSTGRES_ATTENDANCE_ROWS : MAX_IMPORT_ROWS;
  const confirmations = new Map(), previewsInProgress = new Map();
  let busy = false;
  async function largeWork(work) {
    if (busy) throw fail(429, "Another attendance import is being processed. Try again shortly.");
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  }
  const admin = (req) => {
    if (req.user.role !== "admin")
      throw fail(403, "Administrator access is required.");
  };
  async function load(req, id) {
    if (drafts) {
      const data = await drafts.get(id, req.user.id);
      if (!data) throw fail(409, "Preview expired; upload the file again.");
      return JSON.parse(data);
    }
    const row = await control
      .prepare("SELECT * FROM import_previews WHERE id=? AND user_id=?")
      .get(id, req.user.id);
    if (!row || row.expires < Date.now())
      throw fail(409, "Preview expired; upload the file again.");
    const p = await decodeAttendancePreview(row.payload);
    if (p.kind !== "centre-import") throw fail(400, "Wrong preview type.");
    return p;
  }
  async function preview(req, p, id, classified) {
    const result = classified || classifyMatrix(p.matrix, p.overrides),
      allowed = await access(req.user),
      children = {};
    let capacity;
    const denied = Object.keys(result.counts).filter(
      (id) => result.counts[id] && !allowed.ids.includes(id),
    );
    let ready = 0,
      duplicates = 0,
      updatedProfiles = 0,
      updatedSessions = 0,
      conflicts = 0,
      skipped = 0,
      matched = 0,
      missing = 0;
    const centreSummaries = Object.fromEntries(
      CENTRES.map((c) => [
        c.id,
        {
          rawRows: result.counts[c.id],
          ready: 0,
          duplicates: 0,
          skipped: 0,
          invalid: 0,
          profileUpdates: 0,
          sessionUpdates: 0,
        },
      ]),
    );
    const invalidRows = new Set(
      result.parsed.issues.filter((i) => i.code !== "centre").map((i) => i.row),
    );
    const rowOutcomes = Object.fromEntries(
      [...result.classifications].map(([row, c]) => [
        row,
        {
          centreId: c.centreId,
          status: invalidRows.has(row)
            ? "invalid"
            : !c.centreId
              ? "unclassified"
              : !allowed.ids.includes(c.centreId)
                ? "restricted"
                : "pending",
        },
      ]),
    );
    for (const outcome of Object.values(rowOutcomes))
      if (outcome.status === "invalid" && outcome.centreId)
        centreSummaries[outcome.centreId].invalid++;
    const issues = [...result.parsed.issues],
      sessionChanges = [];
    for (const centre of CENTRES) {
      const rows = result.parsed.rows.filter((r) => r.centreId === centre.id);
      if (!rows.length || !allowed.ids.includes(centre.id)) continue;
      const db = await workspaces.get(centre.id);
      await mirror(db, req.user);
      const storage = db.storage || { readData, getSettings };
      let current = drafts ? null : await storage.readData(db);
      const domainSettings=await storage.getSettings(db);
      const config=reportingConfiguration(domainSettings);
      for(const row of rows){for(const [key,missing,label]of [['cfs',!row.participant.cfs,'CFS'],['srf',!row.participant.riskRaw,'SRF'],['living',!row.participant.livingRaw,'living arrangement'],['domain',!activityDomains(row.programme.domain,row.session.optional?.eventTypes,domainSettings).length,'recognised Programme Domain'],['eventType',!row.session.optional?.eventTypes?.length,'Event Type']])if(config.qualityWarnings[key]&&missing)issues.push({row:row.row,message:'Missing '+label+'; valid attendance remains eligible unless an approved reporting rule applies.'});}

      const existing = new Map((current?.participants || []).map((p) => [p.id, p]));
      for (const r of rows)
        r.participant.client = existing.get(r.participant.id)?.client ?? null;
      const sourceRows = new Set(rows.map((r) => r.row));
      const sourceSessions = new Map();
      for (const row of rows)
        if (!sourceSessions.has(row.session.id))
          sourceSessions.set(row.session.id, row);
      const parsed = {
        ...result.parsed,
        rows,
        mode: p.mode,
        platformImportId: id,
        issues: result.parsed.issues.filter((i) => sourceRows.has(i.row)),
      };
      let inspection;
      if (drafts) {
        const checked = await db.attendanceImport.inspect(parsed);
        ({ current, inspection } = checked);
        if (!capacity) capacity = { ...checked.capacity, growthBytes: 0 };
        capacity.databaseBytes = Math.max(capacity.databaseBytes, checked.capacity.databaseBytes);
        capacity.growthBytes += checked.capacity.growthBytes;
      } else inspection = inspectImport(parsed, current);
      const summary = centreSummaries[centre.id];
      Object.assign(summary, {
        ready: inspection.fresh.length,
        duplicates: inspection.duplicates.length,
        skipped: inspection.conflicts.filter((c) => c.action !== "update")
          .length,
        profileUpdates: inspection.updates.length,
        sessionUpdates: inspection.sessionUpdates.length,
        resultingAttendance: inspection.resultingAttendance,
        resultingProfiles: inspection.resultingParticipants,
      });
      for (const row of inspection.fresh)
        rowOutcomes[row.row].status = "insert";
      for (const row of inspection.duplicates)
        rowOutcomes[row].status = "duplicate";
      for (const conflict of inspection.conflicts)
        if (conflict.action !== "update")
          rowOutcomes[conflict.row].status = "skipped";
      parsed.fingerprint = inspection.fingerprint;
      const childId = id + "-" + centre.id;
      const previews = db.previews || sqlitePreviews(db);
      if (!drafts) {
        await previews.remove(childId, req.user.id);
        await previews.put(childId, parsed, req.user.id);
      }
      children[centre.id] = {
        previewId: childId,
        fingerprint: parsed.fingerprint,
        ready: inspection.fresh.length,
        duplicates: inspection.duplicates.length,
      };
      ready += inspection.fresh.length;
      duplicates += inspection.duplicates.length;
      updatedProfiles += inspection.updates.length;
      updatedSessions += inspection.sessionUpdates.length;
      conflicts += inspection.conflicts.length;
      skipped += inspection.conflicts.filter(
        (c) => c.action !== "update",
      ).length;
      matched += inspection.matched;
      missing += inspection.missingCount;
      for (const issue of inspection.conflicts) issues.push(issue);
      for (const issue of inspection.warnings) issues.push(issue);
      for (const row of inspection.duplicates) issues.push({
        row,
        message: "Duplicate attendance: already saved or repeated in this file. No new attendance entry will be inserted.",
      });
      const sessions = new Map(current.sessions.map(s => [s.id,s]));
      const programmes = new Map(current.programmes.map(p => [p.id,p]));
      for (const update of inspection.sessionUpdates.slice(0, 100 - sessionChanges.length)) {
        const source = sourceSessions.get(update.id);
        sessionChanges.push({
          programme:
            centre.name +
            " / " +
            (source?.programme.name || "Recorded programme"),
          date: source?.session.date || "",
          before:sourceClassification(sessions.get(update.id),programmes.get(source?.programme.id)),
          after:sourceClassification(update,source?.programme),
        });
      }
    }
    p.issues = issues;
    p.children = children;
    p.denied = denied;
    p.counts = result.counts;
    p.unclassified = result.unclassified;
    p.rowOutcomes = rowOutcomes;
    p.classificationRevision = (p.classificationRevision || 0) + 1;
    if (capacity) {
      capacity = projectAttendanceStorage(capacity.databaseBytes, capacity.growthBytes);
      capacity.newRows = ready;
      capacity.existingRows = matched;
    }
    p.storageEstimate = capacity;
    if (drafts) {
      const payload = JSON.stringify(p);
      if (capacity) {
        // Include the source, expanded workbook and a second draft during atomic updates.
        const draftBytes = Buffer.byteLength(payload);
        capacity.temporaryBytes = Math.max((p.sourceBytes || 0) + draftBytes, p.expandedWorkbookBytes || 0, 2 * draftBytes);
      }
      await drafts.put(id, req.user.id, payload);
    } else await control
      .prepare("UPDATE import_previews SET payload=? WHERE id=? AND user_id=?")
      .run(control.dialect === "postgres" ? await encodeAttendancePreview(p) : JSON.stringify(p), id, req.user.id);
    return {
      id,
      storageEstimate: capacity,
      mode: p.mode,
      rawRows: result.parsed.rawRows,
      ready,
      duplicates,
      invalid: invalidRows.size,
      unclassified: result.unclassified,
      centreCounts: result.counts,
      centreSummaries,
      classificationRevision: p.classificationRevision,
      flaggedRows: new Set(issues.map((i) => i.row)).size,
      classificationReview: result.review,
      deniedCentres: denied,
      issueCount: issues.length,
      issues: issues.slice(0,100),
      preview: result.parsed.rows.slice(0, 30).map((r) => ({
        row: r.row,
        programme: r.programme.name,
        domain: r.programme.domain,
        centreId: r.centreId,
        date: r.session.date,
        start: r.session.start,
        end: r.session.end,
        warnings: r.warnings,
        location: String(
          r.session.optional?.centreClassification.locationRaw ?? "",
        ),
        eventType: r.session.optional?.eventTypeRaw || "",
        status: rowOutcomes[r.row]?.status,
      })),
      updatedProfiles,
      updatedSessions,
      sessionChanges: sessionChanges.slice(0, 100),
      skipped,
      conflicts,
      matched,
      missing,
      exactDuplicates: result.parsed.exactDuplicates,
      variants: [],
      reference: {},
      expectedReference: {},
    };
  }
  app.post("/api/import/preview", upload, async (req, res) => {
    admin(req);
    if (!req.file) throw fail(400, "Select an attendance file.");
    const mode = req.query.mode || "merge";
    if (!["add", "merge"].includes(mode))
      throw fail(
        400,
        "Multi-centre imports support Add or Merge only. Reviewed deletion/restore remains centre-specific.",
      );
    const id = randomBytes(24).toString("hex");
    if (!drafts) return res.json(await buildPreview(req, mode, id));
    if (req.query.async !== "1")
      return res.json(await largeWork(() => buildPreview(req, mode, id)));
    if (busy) throw fail(429, "Another attendance import is being processed. Try again shortly.");
    const job = {};
    const key = req.user.id + ":" + id;
    previewsInProgress.set(key, job);
    void largeWork(async () => {
      await yieldToRequests();
      return buildPreview(req, mode, id);
    }).then(
      value => { job.value = value; },
      error => { job.error = error; },
    ).finally(() => {
      setTimeout(() => previewsInProgress.delete(key), 20 * 60 * 1000).unref();
    });
    return res.json({ pending: true, id });
  });
  app.get("/api/centres/import/preview-status/:id", (req,res) => {
    admin(req);
    const job = previewsInProgress.get(req.user.id + ":" + req.params.id);
    if (!job) throw fail(409, "Preview expired; upload the file again.");
    if (job.error) throw job.error;
    return res.json(job.value || { pending: true, id: req.params.id });
  });
  async function buildPreview(req, mode, id) {
    const memoryLimit = drafts && process.constrainedMemory();
    if (memoryLimit && /\.csv$/i.test(req.file.originalname)) {
      const data = req.file.buffer;
      let lines = 0;
      for (let i = 0; i < data.length; i++)
        if (data[i] === 10 || (data[i] === 13 && data[i + 1] !== 10)) lines++;
      const estimate = 200 * 1024 ** 2 + lines * 2600 + data.length * 5;
      if (lines > MAX_IMPORT_ROWS && estimate > memoryLimit) throw fail(422,
        "This server has too little memory for the estimated import size. Use a smaller CSV or run the import from a persistent backend with more available memory.");
    }
    let matrix, expandedWorkbookBytes;
    try {
      matrix = await readMatrix(req.file.buffer, req.file.originalname, undefined, rowLimit,
        bytes => { expandedWorkbookBytes = bytes; });
    } catch (e) {
      const safe = /^(The file is empty|Missing required headers:|Duplicate column|Upload an |This is not a valid|Exactly one worksheet|Maximum |Formula cells|Workbook expands|CSV could not)/.test(e.message);
      throw fail(400, safe ? e.message : "Attendance file could not be read. Use one values-only worksheet with the required attendance headers, or a valid UTF-8 CSV.");
    }
    if (matrix.length > rowLimit + 1) throw fail(400, `Maximum ${rowLimit.toLocaleString("en-SG")} attendance rows per upload.`);
    const classified = classifyMatrix(matrix);
    const p = { kind: "centre-import", matrix, mode, overrides: {}, sourceBytes: req.file.size, expandedWorkbookBytes };
    if (drafts) {
      await drafts.sweep();
      return preview(req, p, id, classified);
    }
    await control
      .prepare("DELETE FROM import_previews WHERE expires<?")
      .run(Date.now());
    if (
      (await control.prepare("SELECT count(*) AS n FROM import_previews WHERE id NOT LIKE 'upload-%'").get())
        .n >= 10
    )
      throw fail(
        429,
        "Several previews are open; discard one or wait for expiry.",
      );
    await control
      .prepare("INSERT INTO import_previews VALUES(?,?,?,?)")
      .run(id, req.user.id, Date.now() + 1200000, JSON.stringify({ kind: "building-centre-import" }));
    return preview(req, p, id, classified);
  }
  app.post("/api/centres/import/review", async (req, res) => {
    admin(req);
    if (confirmations.has(req.user.id + ":" + req.body.id))
      throw fail(409, "This preview has already been submitted for confirmation.");
    const p = await load(req, req.body.id),
      allowed = await access(req.user);
    if (!Array.isArray(req.body.overrides) || req.body.overrides.length > rowLimit)
      throw fail(400, "Choose row classifications.");
    if (req.body.unclassifiedCentre) {
      if (!allowed.ids.includes(req.body.unclassifiedCentre))
        throw fail(403, "Centre access is required.");
      classifyCentre("review", "Reviewed activity", {
        centreId: req.body.unclassifiedCentre,
        reason: req.body.reason,
      });
      const unresolved = classifyMatrix(p.matrix, p.overrides);
      for (const issue of unresolved.parsed.issues.filter(
        (i) => i.code === "centre",
      ))
        p.overrides[String(issue.row)] = {
          centreId: req.body.unclassifiedCentre,
          reason: req.body.reason,
        };
    }
    for (const o of req.body.overrides) {
      if (
        !Number.isInteger(o.row) ||
        o.row < 2 ||
        o.row > p.matrix.length ||
        !allowed.ids.includes(o.centreId)
      )
        throw fail(400, "Choose an authorised centre and valid source row.");
      classifyCentre("review", "Reviewed activity", o);
      p.overrides[String(o.row)] = { centreId: o.centreId, reason: o.reason };
    }
    const review = () => preview(req, p, req.body.id);
    res.json(await (drafts ? largeWork(review) : review()));
  });
  app.get("/api/centres/import/issues", async (req,res) => {
    admin(req);
    const {id,page="1",revision}=req.query;
    if(typeof id!=="string" || !/^[1-9]\d*$/.test(String(page)) || Object.keys(req.query).some(k=>!["id","page","revision"].includes(k))) throw fail(400,"Choose a valid preview and issue page.");
    const p=await load(req,id), allowed=await access(req.user);
    if(Object.keys(p.children||{}).some(c=>!allowed.ids.includes(c))) throw fail(403,"Centre access changed. Upload a fresh preview.");
    if(revision!==undefined && String(p.classificationRevision)!==String(revision)) throw fail(409,"The preview changed. Download the latest validation report.");
    if(!Array.isArray(p.issues)) throw fail(409,"Upload a fresh preview to download all row issues.");
    const pages=Math.max(1,Math.ceil(p.issues.length/1000)),number=Number(page);
    if(number>pages)throw fail(400,"Choose an available issue page.");
    res.json({issues:p.issues.slice((number-1)*1000,number*1000),total:p.issues.length,page:number,pages,revision:p.classificationRevision});
  });
  app.get("/api/centres/import/rows", async (req, res) => {
    admin(req);
    const { id, centreId, page = "1" } = req.query,
      allowed = await access(req.user);
    if (
      typeof id !== "string" ||
      typeof centreId !== "string" ||
      !CENTRES.some((c) => c.id === centreId) ||
      !/^[1-9]\d*$/.test(String(page)) ||
      Object.keys(req.query).some(
        (k) => !["id", "centreId", "page"].includes(k),
      )
    )
      throw fail(400, "Choose a valid preview, centre and page.");
    if (!allowed.ids.includes(centreId))
      throw fail(
        403,
        "Centre access is required to inspect these source rows.",
      );
    const p = await load(req, id);
    if (!p.rowOutcomes)
      throw fail(409, "Upload a fresh preview to inspect source rows.");
    const selected = Object.entries(p.rowOutcomes).filter(
        ([, o]) => o.centreId === centreId,
      ),
      pages = Math.max(1, Math.ceil(selected.length / 25)),
      number = Number(page);
    if (number > pages)
      throw fail(400, "Choose a page within this centre preview.");
    const headers = p.matrix[0].map((h) => String(h ?? "").trim()),
      cell = (source, header) => String(source[headers.indexOf(header)] ?? "");
    res.json({
      centreId,
      page: number,
      pages,
      total: selected.length,
      rows: selected
        .slice((number - 1) * 25, number * 25)
        .map(([row, outcome]) => {
          const source = p.matrix[Number(row) - 1];
          return {
            row: Number(row),
            centreId,
            status: outcome.status,
            activity: cell(source, "Activity Name"),
            location: headers
              .map((h, i) =>
                /^(centre|centres)$/i.test(h) ? String(source[i] ?? "") : null,
              )
              .filter((v) => v !== null)
              .join(" / "),
            domain: cell(source, "AAP Domain"),
            eventType: cell(source, "Activity Name/Event Type"),
            session: cell(source, "Session Detail"),
          };
        }),
    });
  });
  app.delete("/api/import/preview/:id", async (req, res) => {
    admin(req);
    const p = await load(req, req.params.id);
    if (drafts) {
      if (confirmations.get(req.user.id + ":" + req.params.id)?.running)
        throw fail(409, "This attendance import is still running.");
      await drafts.remove(req.params.id, req.user.id);
      return res.json({ ok: true });
    }
    for (const [centreId, child] of Object.entries(p.children || {})) {
      const a = await access(req.user);
      if (a.ids.includes(centreId)) {
        const db = await workspaces.get(centreId);
        await (db.previews || sqlitePreviews(db)).remove(
          child.previewId,
          req.user.id,
        );
      }
    }
    await control
      .prepare("DELETE FROM import_previews WHERE id=? AND user_id=?")
      .run(req.params.id, req.user.id);
    res.json({ ok: true });
  });
  app.post("/api/import/confirm", async (req, res) => {
    admin(req);
    const key = req.user.id + ":" + req.body.id;
    const job = confirmations.get(key);
    if (job) {
      if (job.error) throw job.error;
      return res.json(job.response);
    }
    const p = await load(req, req.body.id),
      a = await access(req.user);
    if (req.body.confirmed !== true)
      throw fail(400, "Review centre allocations and confirm the import.");
    if (p.unclassified || p.denied?.length)
      throw fail(
        400,
        "Resolve all unclassified and unauthorised centre rows before importing.",
      );
    if (drafts) {
      if (p.storageEstimate?.blocked)
        throw fail(409, "The import is estimated to exceed the 500 MB database allowance.");
      const existing = confirmations.get(key);
      if (existing) {
        if (existing.error) throw existing.error;
        return res.json(existing.response);
      }
      if (busy) throw fail(429, "Another attendance import is being processed. Try again shortly.");
      const state = { running: true, response: { pending: true, processedRows: 0,
        totalRows: Object.values(p.counts).reduce((n,count) => n + count, 0) } };
      confirmations.set(key, state);
      void largeWork(async () => {
        await yieldToRequests();
        const { parsed } = classifyMatrix(p.matrix, p.overrides);
        const results = {};
        for (const [centreId, child] of Object.entries(p.children)) {
          if (!(await access(req.user)).ids.includes(centreId))
            throw fail(403, "Centre access changed; review a fresh import.");
          const db = await workspaces.get(centreId);
          const rows = parsed.rows.filter(row => row.centreId === centreId);
          const rowIds = new Set(rows.map(row => row.row));
          state.response.centreId = centreId;
          results[centreId] = await db.attendanceImport.confirm({
            ...parsed, rows, issues: parsed.issues.filter(issue => rowIds.has(issue.row)),
            mode: p.mode, fingerprint: child.fingerprint, platformImportId: req.body.id,
          }, req.user.id);
          state.response.processedRows += p.counts[centreId];
        }
        const counts = Object.fromEntries(Object.entries(results).map(([id, result]) => [id,result.imported]));
        await audit(req.user, "centres.attendance.imported", { centres: Object.keys(results), counts });
        state.response = { centres: results, imported: Object.values(counts).reduce((n,count) => n + count, 0) };
        await drafts.remove(req.body.id, req.user.id);
      }).catch(error => { state.error = error; }).finally(() => {
        state.running = false;
        setTimeout(() => confirmations.delete(key), 20 * 60 * 1000).unref();
      });
      return res.json(state.response);
    }
    const results = {};
    let stepped=false;
    for (const [id, child] of Object.entries(p.children || {})) {
      if (!a.ids.includes(id))
        throw fail(403, "Centre access changed; review a fresh import.");
      const db = await workspaces.get(id);
      await mirror(db, req.user);
      const prior = (await db.prepare("SELECT summary FROM imports WHERE summary LIKE ?").all("%"+req.body.id+"%"))
        .map((r) => JSON.parse(r.summary))
        .find((s) => s.platformImportId === req.body.id && s.platformImportComplete !== false);
      if(!prior && req.body.step===true && stepped)return res.json({pending:true,centres:results,centreId:id,processedRows:0,totalRows:p.counts?.[id]||child.ready});
      let result=prior ? (prior.platformTotals||prior) : null;
      if(!prior){
        try {result=await (db.previews||sqlitePreviews(db)).confirm(child.previewId,req.user.id,req.body.step===true?{batchSize:IMPORT_BATCH_ROWS}:{});}
        catch(error){
          // Another retry may have completed the final transaction while this request waited for its lock.
          const receipt=(await db.prepare('SELECT summary FROM imports WHERE summary LIKE ?').all('%'+req.body.id+'%')).map(r=>JSON.parse(r.summary)).find(s=>s.platformImportId===req.body.id && s.platformImportComplete!==false);
          if(!receipt)throw error;
          result=receipt.platformTotals||receipt;
        }
        stepped=true;
      }
      if(result.pending){
        await control.prepare('UPDATE import_previews SET expires=? WHERE id=? AND user_id=?').run(Date.now()+1200000,req.body.id,req.user.id);
        return res.json({...result,centreId:id,centres:results});
      }
      results[id]=result;
    }
    await audit(req.user, "centres.attendance.imported", {
      centres: Object.keys(results),
      counts: Object.fromEntries(
        Object.entries(results).map(([id, r]) => [id, r.imported]),
      ),
    });
    // Retain the preview until expiry: retrying after a lost response returns the same committed receipt.
    res.json({
      imported: Object.values(results).reduce((n, r) => n + r.imported, 0),
      centres: results,
    });
  });
}
