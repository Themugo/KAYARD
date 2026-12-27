import crypto from "node:crypto";
import { getSupabase } from "../utils/supabase.js";
import { fileMatchesDeclaredType } from "../middleware/upload.js";

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
export const MAX_PARTNER_LOGO_BYTES = 1024 * 1024;
export const LOGO_PATH = /^\/api\/public-content\/partners\/logo\/([a-f0-9]{64}\.(?:png|jpg|webp))$/;
const error = (status, code, message) => Object.assign(new Error(message), {status, code});
export async function storePartnerLogo(file) {
  if (!Buffer.isBuffer(file?.buffer) || !file.buffer.length || !EXT[file.mimetype] || !fileMatchesDeclaredType(file))
    throw error(400, "PARTNER_LOGO_INVALID", "Choose a valid PNG, JPEG or WebP image.");
  if (file.buffer.length > MAX_PARTNER_LOGO_BYTES) throw error(413, "PARTNER_LOGO_TOO_LARGE", "Logo must be 1 MB or smaller.");
  const name = crypto.createHash("sha256").update(file.buffer).digest("hex") + "." + EXT[file.mimetype];
  const { error: e } = await getSupabase().from("public_partner_logo_assets").upsert({file:name,mime:file.mimetype,b64:file.buffer.toString("base64")}, {onConflict:"file",ignoreDuplicates:true});
  if (e) throw error(503, "PARTNER_LOGO_STORE_UNAVAILABLE", "Could not save the logo.");
  return {url: "/api/public-content/partners/logo/" + name};
}
export async function readPartnerLogo(file) {
  const m = /^([a-f0-9]{64})\.(png|jpg|webp)$/.exec(file || "");
  if (!m) return null;
  const {data,error:e} = await getSupabase().from("public_partner_logo_assets").select("mime,b64").eq("file",file).maybeSingle();
  if (e) throw error(503,"PARTNER_LOGO_STORE_UNAVAILABLE","Could not retrieve the logo.");
  if (!data || MIME[m[2]] !== data.mime) return null;
  return {mime:data.mime,buffer:Buffer.from(data.b64,"base64")};
}
export async function validatePartnerLogos(content) {
  const files = [...new Set(content.partners.map(p=>p.logoUrl).filter(Boolean).map(u=>LOGO_PATH.exec(u)?.[1]))];
  if (files.some(f=>!f)) throw error(422,"PARTNER_LOGO_INVALID","Upload each logo through the partner editor.");
  if (!files.length) return;
  const {data,error:e}=await getSupabase().from("public_partner_logo_assets").select("file").in("file",files);
  if (e) throw error(503,"PARTNER_LOGO_STORE_UNAVAILABLE","Could not verify the uploaded logos.");
  if (data?.length !== files.length) throw error(422,"PARTNER_LOGO_MISSING","One or more uploaded logos are unavailable. Upload again.");
}
