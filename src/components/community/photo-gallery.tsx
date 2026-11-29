"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CommunityApiError, deletePhoto, photoUrl } from "@/lib/community/client";
import type { CommunityPhoto } from "@/lib/community/types";

export function PhotoGallery({
  photos,
  canDelete,
  onChanged,
}: {
  photos: CommunityPhoto[];
  canDelete: boolean;
  onChanged: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (photos.length === 0) return null;

  async function remove(id: string) {
    setBusy(id);
    setError(null);
    try {
      await deletePhoto(id);
      onChanged();
    } catch (err) {
      setError(err instanceof CommunityApiError ? err.message : "Could not remove the photo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-1.5">
      <ul className="flex flex-wrap gap-2" aria-label="Photos">
        {photos.map((photo, index) => (
          <li key={photo.id} className="relative">
            <a
              href={photoUrl(photo.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="block overflow-hidden rounded-md border border-line focus-visible:outline-2 focus-visible:outline-info"
              aria-label={`Open photo ${index + 1} in a new tab`}
            >
              {/* A plain img: these are same-origin, already shrunk by the server, and must not go through an optimiser. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoUrl(photo.id)}
                alt={`Photo ${index + 1} posted with this report. Not verified.`}
                width={photo.width}
                height={photo.height}
                loading="lazy"
                decoding="async"
                className="h-28 w-auto max-w-[14rem] object-cover sm:h-36"
              />
            </a>
            {photo.pending ? (
              <span className="absolute inset-x-0 bottom-0 bg-canvas/85 px-1.5 py-0.5 text-center font-mono text-[9px] text-warning">
                Waiting for approval · only you see this
              </span>
            ) : null}
            {canDelete ? (
              <Button
                type="button"
                variant="secondary"
                size="xs"
                className="absolute right-1 top-1"
                disabled={busy === photo.id}
                onClick={() => void remove(photo.id)}
                aria-label={`Delete photo ${index + 1}`}
              >
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="font-mono text-[9px] text-faint">Photos are posted by users and are not verified.</p>
      {error ? <p role="alert" className="text-[10.5px] text-critical">{error}</p> : null}
    </div>
  );
}
