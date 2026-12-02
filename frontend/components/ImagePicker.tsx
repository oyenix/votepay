// File: frontend/components/ImagePicker.tsx
"use client";

import { ImagePlus, Link2, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Spinner } from "@/components/ui";
import { API_URL, getToken } from "@/lib/api";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 5 * 1024 * 1024;

/** Upload an image to the backend; returns its public URL. */
async function uploadImage(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/uploads/image`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body,
    });
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "The image couldn't be uploaded.");
  return data.url as string;
}

/**
 * Wide image picker (upload a file or paste a link) used for campaign cover images.
 * Controlled: `value` is the image URL ("" = no image).
 */
export function ImagePicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [mode, setMode] = useState<"upload" | "link">(value && !value.includes("/storage/v1/") ? "link" : "upload");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [broken, setBroken] = useState(false);

  async function handleFile(file?: File) {
    if (!file) return;
    setError("");
    if (!TYPES.includes(file.type)) return setError("Choose a JPG, PNG, WebP or GIF image.");
    if (file.size > MAX_BYTES) return setError("That image is over 5 MB. Choose a smaller one.");
    setUploading(true);
    try {
      onChange(await uploadImage(file));
      setBroken(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  const fileInput = (
    <input
      type="file"
      accept={TYPES.join(",")}
      className="sr-only"
      disabled={uploading}
      onChange={(e) => {
        handleFile(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  return (
    <div className="space-y-3">
      <div role="tablist" className="flex w-fit gap-1 rounded-full border-2 border-ink bg-white p-1">
        {(["upload", "link"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`tab flex items-center gap-1 px-3 py-1 text-xs ${mode === m ? "tab-active" : ""}`}
          >
            {m === "upload" ? <Upload className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {m === "upload" ? "Upload" : "Paste link"}
          </button>
        ))}
      </div>

      {value && !broken ? (
        <div className="overflow-hidden rounded-2xl border-2 border-ink bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="Cover preview" className="aspect-[1.91/1] w-full object-cover" onError={() => setBroken(true)} />
          <div className="flex flex-wrap gap-2 border-t-2 border-ink p-3">
            {mode === "upload" && (
              <label className="btn btn-secondary btn-sm cursor-pointer">
                Change
                {fileInput}
              </label>
            )}
            <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => onChange("")}>
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          </div>
        </div>
      ) : mode === "upload" ? (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`flex aspect-[1.91/1] max-h-56 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink px-4 text-center transition-colors ${
            dragging ? "bg-brand-tint" : "bg-white hover:bg-paper"
          } ${uploading ? "pointer-events-none opacity-70" : ""}`}
        >
          {uploading ? (
            <>
              <Spinner className="h-7 w-7" />
              <span className="font-bold">Uploading…</span>
            </>
          ) : (
            <>
              <span className="flex h-12 w-12 -rotate-6 items-center justify-center rounded-xl border-2 border-ink bg-brand shadow-pop">
                <ImagePlus className="h-6 w-6" />
              </span>
              <span className="font-bold">Tap to upload a cover image</span>
              <span className="text-xs text-muted">Wide images look best (1200 × 630) · JPG, PNG, WebP or GIF · max 5 MB</span>
            </>
          )}
          {fileInput}
        </label>
      ) : (
        <input
          type="url"
          aria-label="Cover image link"
          className="input"
          placeholder="https://…"
          value={value}
          onChange={(e) => {
            setBroken(false);
            onChange(e.target.value);
          }}
        />
      )}

      {error && <p className="field-error">{error}</p>}
      {value && broken && <p className="field-error">We couldn&apos;t load this image. Check the link or upload a file.</p>}
    </div>
  );
}