import { useEffect, useState } from "react";
import { getCachedPhotoObjectUrl, getPhotoObjectUrl } from "@/lib/media-store";

export function useStoredPhotoUrl(photoKey: string | null): string | null {
  const [url, setUrl] = useState<string | null>(() =>
    getCachedPhotoObjectUrl(photoKey),
  );

  useEffect(() => {
    if (!photoKey) {
      setUrl(null);
      return;
    }

    const cached = getCachedPhotoObjectUrl(photoKey);
    if (cached) {
      setUrl(cached);
      return;
    }

    let cancelled = false;
    getPhotoObjectUrl(photoKey).then((resolved) => {
      if (!cancelled) {
        setUrl(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [photoKey]);

  return url;
}
