import { mkdir, mkdtemp, readFile, writeFile, rename, rm, readdir, rmdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const PREVIEW_LIFETIME_MS = 20 * 60 * 1000;

// The upload and review requests must reach the same persistent backend.
export function attendanceDrafts() {
  const base = join(tmpdir(), "glowbb-attendance-drafts");
  const activeUploads = new Map();
  let directory;
  const root = () => directory ??= mkdir(base, { recursive: true, mode: 0o700 })
    .then(() => mkdtemp(join(base, "worker-")));
  const expired = (stamp) => Date.now() - stamp > PREVIEW_LIFETIME_MS;
  const storedFile = /^\d+-(?:[a-f0-9]{48}|upload-[a-f0-9]{48}(?:-chunk-\d+)?)(?:\.[a-f0-9-]{36})?$/;
  async function path(id, user) {
    if (!/^(?:[a-f0-9]{48}|upload-[a-f0-9]{48}(?:-chunk-\d+)?)$/.test(id) ||
        !/^\d+$/.test(String(user))) throw Object.assign(Error("Invalid attendance draft."), { status: 400 });
    return join(await root(), user + "-" + id);
  }
  const store = {
    async putUpload(id, user, data) {
      for (const [key, upload] of activeUploads) if (expired(upload.stamp)) activeUploads.delete(key);
      if (activeUploads.size >= 6 || [...activeUploads.values()].filter(upload => upload.user === user).length >= 2)
        throw Object.assign(Error("Several attendance uploads are open. Finish or discard one before starting another."), { status: 429 });
      activeUploads.set(id, { user, stamp: Date.now() });
      try {
        await store.put(id, user, data);
      } catch (error) {
        activeUploads.delete(id);
        throw error;
      }
    },
    async put(id, user, data) {
      const target = await path(id, user);
      const temporary = target + "." + randomUUID();
      try {
        await writeFile(temporary, data, { mode: 0o600, flag: "wx" });
        await rename(temporary, target);
      } finally {
        await rm(temporary, { force: true });
      }
    },
    async get(id, user) {
      const target = await path(id, user);
      try {
        if (expired((await stat(target)).mtimeMs)) return null;
        return await readFile(target);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        return null;
      }
    },
    async remove(id, user) {
      await rm(await path(id, user), { force: true });
      activeUploads.delete(id);
    },
    async sweep() {
      const current = await root();
      for (const worker of await readdir(base, { withFileTypes: true })) {
        if (!worker.isDirectory() || !/^worker-[a-zA-Z0-9]{6}$/.test(worker.name)) continue;
        const folder = join(base, worker.name);
        try {
          for (const file of await readdir(folder, { withFileTypes: true })) {
            if (!file.isFile() || !storedFile.test(file.name)) continue;
            const target = join(folder, file.name);
            try {
              if (expired((await stat(target)).mtimeMs)) await rm(target, { force: true });
            } catch (error) {
              if (error.code !== "ENOENT") throw error;
            }
          }
          if (folder !== current && Date.now() - (await stat(folder)).mtimeMs > 24 * 60 * 60 * 1000)
            await rmdir(folder).catch(error => {
              if (!["ENOTEMPTY", "ENOENT"].includes(error.code)) throw error;
            });
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
    },
  };
  const timer = setInterval(() => {
    if (directory) void store.sweep().catch(() => console.error("Attendance draft cleanup failed."));
  }, PREVIEW_LIFETIME_MS / 4);
  timer.unref();
  return store;
}
