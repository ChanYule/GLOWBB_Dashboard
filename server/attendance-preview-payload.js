import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";

const prefix = "attendance-gzip:";
const compress = promisify(gzip);
const decompress = promisify(gunzip);

export async function encodeAttendancePreview(value) {
  const json = JSON.stringify(value);
  if (json.length < 256 * 1024) return json;
  const encoded = prefix + (await compress(json, { level: 1 })).toString("base64");
  return encoded.length < json.length ? encoded : json;
}

export async function decodeAttendancePreview(payload) {
  if (!payload.startsWith(prefix)) return JSON.parse(payload);
  const compressed = Buffer.from(payload.slice(prefix.length), "base64");
  return JSON.parse((await decompress(compressed, { maxOutputLength: 384 * 1024 ** 2 })).toString("utf8"));
}
