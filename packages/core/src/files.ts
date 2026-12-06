import { LIMITS } from "@reellm/config/limits";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** True if the bytes start with the PDF magic number (SECURITY §7.1). Extension and MIME are ignored. */
export function isPdfBytes(bytes: Uint8Array): boolean {
  // The PDF spec allows the header within the first 1024 bytes; real files put it at 0.
  const limit = Math.min(bytes.length - PDF_MAGIC.length, 1024);
  for (let start = 0; start <= limit; start++) {
    let match = true;
    for (let i = 0; i < PDF_MAGIC.length; i++) {
      if (bytes[start + i] !== PDF_MAGIC[i]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

/** True if bytes look like UTF-8 text: decodes strictly and has no NUL bytes. */
export function isPlainTextBytes(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * Make a user-supplied file name safe to display. Strips directories, control
 * characters and bidi overrides; caps length. Never used as a storage path.
 */
export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim();
  const name = cleaned.length > 0 ? cleaned : "Untitled";
  if (name.length <= LIMITS.maxSourceName) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && name.length - dot <= 8 ? name.slice(dot) : "";
  return name.slice(0, LIMITS.maxSourceName - ext.length - 1).trimEnd() + "…" + ext;
}

/** Notebook title suggestion from a file name ("qm_notes-ch2.pdf" → "qm notes ch2"). */
export function titleFromFileName(fileName: string): string {
  const base = sanitizeFileName(fileName).replace(/\.[a-z0-9]{1,5}$/i, "");
  const title = base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return (title || "My notebook").slice(0, LIMITS.maxNotebookTitle);
}
