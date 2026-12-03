import { supabase } from "./supabase";

// Decode a base64 string to raw bytes. React Native's Blob/File upload path is
// unreliable with supabase-js, so we upload a Uint8Array instead.
function base64ToBytes(base64: string): Uint8Array {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;

  const clean = base64.replace(/[^A-Za-z0-9+/]/g, "");
  const len = clean.length;
  const bytesLen = Math.floor((len * 3) / 4);
  const bytes = new Uint8Array(bytesLen);

  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const e1 = lookup[clean.charCodeAt(i)];
    const e2 = lookup[clean.charCodeAt(i + 1)];
    const e3 = lookup[clean.charCodeAt(i + 2)];
    const e4 = lookup[clean.charCodeAt(i + 3)];
    if (p < bytesLen) bytes[p++] = (e1 << 2) | (e2 >> 4);
    if (p < bytesLen) bytes[p++] = ((e2 & 15) << 4) | (e3 >> 2);
    if (p < bytesLen) bytes[p++] = ((e3 & 3) << 6) | e4;
  }
  return bytes;
}

// Upload a picked image (base64) to a public Supabase Storage bucket.
// Returns the storage path; call getPublicUrl(path) for the URL.
export async function uploadBase64Image(
  bucket: string,
  folder: string,
  base64: string,
  uri: string,
): Promise<string> {
  const rawExt = (uri.split("?")[0].split(".").pop() || "jpg").toLowerCase();
  const isPng = rawExt === "png";
  const path = `${folder}/${Date.now()}.${isPng ? "png" : "jpg"}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, base64ToBytes(base64), { contentType: isPng ? "image/png" : "image/jpeg" });
  if (error) throw error;
  return path;
}
