"use client";

import { ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import type { EvidenceRecord } from "@/lib/types";

function EvidenceItem({ evidence }: { evidence: EvidenceRecord }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDataProvider()
      .getEvidenceUrl(evidence.evidenceId)
      .then((result) => {
        if (cancelled) return;
        setUrl(result.url);
      })
      .catch((caught) => {
        if (cancelled) return;
        setError(caught);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [evidence.evidenceId]);

  if (loading) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-cream-200 bg-cream-50 text-xs text-ink-500">
        Loading evidence…
      </div>
    );
  }
  if (error || !url) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-800">
        Evidence could not be loaded: {getErrorMessage(error)}
      </div>
    );
  }
  if (evidence.contentType === "application/pdf") {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 rounded-xl border border-cream-300 bg-white px-4 py-2 text-sm font-semibold text-forest-700 hover:border-forest-300"
      >
        Open uploaded PDF
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={`Uploaded evidence (${evidence.purpose.replaceAll("_", " ").toLowerCase()})`}
        className="h-48 w-full rounded-xl border border-cream-200 object-cover sm:h-56"
      />
    </a>
  );
}

export function EvidenceGallery({
  evidence,
}: {
  evidence: EvidenceRecord[] | undefined;
}) {
  if (!evidence || evidence.length === 0) return null;
  return (
    <div className="mt-5 space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-forest-900">
        <ImageIcon aria-hidden className="size-4" />
        Uploaded photographs ({evidence.length})
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {evidence.map((item) => (
          <EvidenceItem key={item.evidenceId} evidence={item} />
        ))}
      </div>
    </div>
  );
}
