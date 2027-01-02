// [Claude] 2 Jan 2027: picture checks shared by the send form (src/event-submit.mjs) and the sender's private link
// (src/event-manage.mjs): the file really is the picture type it says, and a request body is read with a hard size cap.
export const MAX_PICTURE = 4 * 1024 * 1024;
export const PICTURE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
/** The file really is the picture type it says it is. Returns the file ending, or null. */
export function posterType(bytes, type) {
  if (!PICTURE_TYPES[type] || !bytes.length || bytes.length > MAX_PICTURE) return null;
  const ascii = (a, b) => String.fromCharCode(...bytes.slice(a, b));
  const ok = type === "image/jpeg" ? bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : type === "image/png" ? bytes.length > 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)
    : bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return ok ? PICTURE_TYPES[type] : null;
}
/** The whole body, or null when it is bigger than max (stops reading as soon as it is). */
export async function readLimited(request, max) {
  if (!request.body || Number(request.headers.get("content-length")) > max) return null;
  const reader = request.body.getReader(), chunks = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); return null; } chunks.push(value); }
  const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}
/** Pictures from a multipart form: { field: { b, ext, type } }, or { error: label } for a file that is not a real picture. */
export async function readPictures(form, fields) {
  const pics = {};
  for (const [field, label] of fields) {
    const file = form.get(field);
    if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) continue;
    const b = new Uint8Array(await file.arrayBuffer()), ext = posterType(b, file.type);
    if (!ext) return { error: label };
    pics[field] = { b, ext, type: file.type };
  }
  return { pics };
}
