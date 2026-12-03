if (typeof window !== "undefined") {
  throw new Error("Cloudinary server utility cannot be executed in the client runtime.");
}
import { v2 as cloudinary, UploadApiResponse } from "cloudinary";
import crypto from "crypto";
import path from "path";
import { isPlaceholderSecret, isTemplatePlaceholderValue } from "@/lib/config/env";
import { isRehearsalEnvironment } from "@/lib/seo/siteUrl";

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  format: string;
  bytes: number;
  width?: number;
  height?: number;
  pages?: number;
  resourceType: string;
}

export type BaseUploadFolder =
  | "aipp/publications/covers"
  | "aipp/publications/documents"
  | "aipp/journals/covers"
  | "aipp/journals/documents"
  | "aipp/authors/avatars"
  | "aipp/test/phase7-1"
  | "aipp/test/phase7-2";

export type AllowedUploadFolder = BaseUploadFolder | string;

export const ALLOWED_FOLDERS: readonly BaseUploadFolder[] = [
  "aipp/publications/covers",
  "aipp/publications/documents",
  "aipp/journals/covers",
  "aipp/journals/documents",
  "aipp/authors/avatars",
  "aipp/test/phase7-1",
  "aipp/test/phase7-2",
];

const PRODUCTION_ROOT_PREFIXES = [
  "aipp/publications",
  "aipp/journals",
  "aipp/authors",
];

export function getConfiguredRehearsalCloudinaryFolder(
  customEnv: Record<string, string | undefined> = process.env
): string | null {
  const raw = (customEnv.CLOUDINARY_REHEARSAL_FOLDER || customEnv.CLOUDINARY_UPLOAD_FOLDER || "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (
    lower === "aipp" ||
    PRODUCTION_ROOT_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}/`))
  ) {
    return null;
  }
  return raw;
}

export function isAllowedFolder(folder: string): folder is AllowedUploadFolder {
  if ((ALLOWED_FOLDERS as readonly string[]).includes(folder)) {
    return true;
  }
  if (isRehearsalEnvironment(process.env)) {
    const prefix = getConfiguredRehearsalCloudinaryFolder(process.env);
    if (prefix) {
      return ALLOWED_FOLDERS.some((base) => folder === `${prefix}/${base.replace(/^aipp\//, "")}`) || folder === prefix;
    }
  }
  return false;
}

/**
 * Resolves the target Cloudinary folder cleanly, forcing all uploads under the
 * configured rehearsal folder prefix whenever running in rehearsal mode.
 */
export function resolveCloudinaryUploadFolder(
  requestedFolder: string | null | undefined,
  detectedType: "image" | "pdf"
): AllowedUploadFolder {
  const baseFolder: BaseUploadFolder =
    requestedFolder && (ALLOWED_FOLDERS as readonly string[]).includes(requestedFolder)
      ? (requestedFolder as BaseUploadFolder)
      : detectedType === "pdf"
      ? "aipp/publications/documents"
      : "aipp/publications/covers";

  if (!isRehearsalEnvironment(process.env)) {
    return baseFolder;
  }

  const rehearsalPrefix = getConfiguredRehearsalCloudinaryFolder(process.env);
  if (!rehearsalPrefix) {
    throw new Error(
      "REHEARSAL CONFIGURATION ERROR: CLOUDINARY_REHEARSAL_FOLDER (or CLOUDINARY_UPLOAD_FOLDER) must be configured to a non-production prefix (for example 'aipp/rehearsal') before uploading in rehearsal mode."
    );
  }

  if (baseFolder.startsWith("aipp/test/")) {
    return baseFolder;
  }

  return `${rehearsalPrefix}/${baseFolder.replace(/^aipp\//, "")}`;
}

export function validateCloudinaryConfig(): { valid: boolean; missing: string[] } {
  const missing: string[] = [];
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const rawUrl = process.env.CLOUDINARY_URL?.trim();

  if (!cloudName || isTemplatePlaceholderValue(cloudName)) missing.push("CLOUDINARY_CLOUD_NAME");
  if (!apiKey || isTemplatePlaceholderValue(apiKey)) missing.push("CLOUDINARY_API_KEY");
  if (!apiSecret || isPlaceholderSecret(apiSecret)) missing.push("CLOUDINARY_API_SECRET");

  if (missing.length > 0 && (!rawUrl || isPlaceholderSecret(rawUrl))) {
    return { valid: false, missing };
  }

  if (isRehearsalEnvironment(process.env) && !getConfiguredRehearsalCloudinaryFolder(process.env)) {
    return { valid: false, missing: ["CLOUDINARY_REHEARSAL_FOLDER"] };
  }

  return { valid: true, missing: [] };
}

function initializeCloudinary() {
  const validation = validateCloudinaryConfig();
  if (!validation.valid) {
    throw new Error(
      `Cloudinary configuration missing: ${validation.missing.join(", ")}`
    );
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

function generateSafePublicId(fileName: string): string {
  const parsed = path.parse(fileName);
  const baseName = parsed.name
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .slice(0, 40);
  const entropy = crypto.randomBytes(8).toString("hex");
  return `${baseName}_${Date.now()}_${entropy}`;
}

export async function uploadImageToCloudinary(
  buffer: Buffer,
  options: {
    folder: AllowedUploadFolder;
    fileName: string;
  }
): Promise<CloudinaryUploadResult> {
  initializeCloudinary();

  if (!isAllowedFolder(options.folder)) {
    throw new Error("Invalid destination folder specified");
  }

  const publicId = generateSafePublicId(options.fileName);

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        public_id: publicId,
        resource_type: "image",
        overwrite: false,
        unique_filename: true,
        transformation: [{ quality: "auto" }, { fetch_format: "auto" }],
      },
      (error, result?: UploadApiResponse) => {
        if (error) {
          reject(new Error(error.message || "Failed to upload image to Cloudinary"));
          return;
        }
        if (!result || !result.secure_url) {
          reject(new Error("Cloudinary returned invalid upload response"));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format,
          bytes: result.bytes,
          width: result.width,
          height: result.height,
          resourceType: result.resource_type,
        });
      }
    );

    uploadStream.end(buffer);
  });
}

export async function uploadPdfToCloudinary(
  buffer: Buffer,
  options: {
    folder: AllowedUploadFolder;
    fileName: string;
  }
): Promise<CloudinaryUploadResult> {
  initializeCloudinary();

  if (!isAllowedFolder(options.folder)) {
    throw new Error("Invalid destination folder specified");
  }

  const publicId = generateSafePublicId(options.fileName);

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        public_id: publicId,
        resource_type: "image",
        format: "pdf",
        overwrite: false,
        unique_filename: true,
      },
      (error, result?: UploadApiResponse) => {
        if (error) {
          reject(new Error(error.message || "Failed to upload PDF to Cloudinary"));
          return;
        }
        if (!result || !result.secure_url) {
          reject(new Error("Cloudinary returned invalid upload response"));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format || "pdf",
          bytes: result.bytes,
          pages: result.pages,
          resourceType: result.resource_type,
        });
      }
    );

    uploadStream.end(buffer);
  });
}

export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: "image" | "raw" | "video" = "image"
): Promise<{ result: string }> {
  initializeCloudinary();

  if (isRehearsalEnvironment(process.env)) {
    const rehearsalPrefix = getConfiguredRehearsalCloudinaryFolder(process.env);
    if (!rehearsalPrefix) {
      throw new Error(
        "REHEARSAL SAFETY VIOLATION: Refusing Cloudinary deletion in rehearsal without CLOUDINARY_REHEARSAL_FOLDER."
      );
    }
    const normalizedId = publicId.replace(/^\/+/, "");
    if (!normalizedId.startsWith(`${rehearsalPrefix}/`) && !normalizedId.startsWith("aipp/test/")) {
      throw new Error(
        `REHEARSAL SAFETY VIOLATION: Refusing to delete Cloudinary asset outside isolated rehearsal folder ('${rehearsalPrefix}/').`
      );
    }
  }

  return new Promise((resolve, reject) => {
    cloudinary.uploader.destroy(
      publicId,
      { resource_type: resourceType, invalidate: true },
      (error, result) => {
        if (error) {
          reject(new Error(error.message || "Failed to destroy Cloudinary asset"));
          return;
        }
        resolve(result || { result: "unknown" });
      }
    );
  });
}

export interface CloudinaryResourceSummary {
  public_id: string;
  format: string;
  resource_type: string;
  bytes: number;
  secure_url: string;
  created_at: string;
}

export async function listCloudinaryResources(options?: {
  prefix?: string;
  resourceType?: "image" | "raw" | "video";
  maxResults?: number;
  nextCursor?: string;
}): Promise<{
  resources: CloudinaryResourceSummary[];
  next_cursor?: string;
}> {
  initializeCloudinary();

  const rehearsalPrefix = isRehearsalEnvironment(process.env)
    ? getConfiguredRehearsalCloudinaryFolder(process.env)
    : null;
  if (isRehearsalEnvironment(process.env) && !rehearsalPrefix) {
    throw new Error(
      "REHEARSAL SAFETY VIOLATION: CLOUDINARY_REHEARSAL_FOLDER is required before listing Cloudinary resources in rehearsal mode."
    );
  }

  return new Promise((resolve, reject) => {
    cloudinary.api.resources(
      {
        type: "upload",
        prefix: options?.prefix || (rehearsalPrefix ? `${rehearsalPrefix}/` : "aipp/"),
        resource_type: options?.resourceType || "image",
        max_results: options?.maxResults || 100,
        next_cursor: options?.nextCursor
      },
      (error, result) => {
        if (error) {
          reject(new Error(error.message || "Failed to list Cloudinary resources"));
          return;
        }
        resolve({
          resources: (result?.resources || []).map(
            (r: {
              public_id: string;
              format: string;
              resource_type: string;
              bytes: number;
              secure_url: string;
              created_at: string;
            }) => ({
              public_id: r.public_id,
              format: r.format,
              resource_type: r.resource_type,
              bytes: r.bytes,
              secure_url: r.secure_url,
              created_at: r.created_at
            })
          ),
          next_cursor: result?.next_cursor
        });
      }
    );
  });
}


