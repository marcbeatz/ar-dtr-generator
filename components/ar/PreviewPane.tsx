"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  bytes: Uint8Array;
  warnings: string[];
  stale: boolean;
  busy: boolean;
  onBack: () => void;
  onDownload: () => void;
  onRegenerate: () => void;
};

export function PreviewPane({ bytes, warnings, stale, busy, onBack, onDownload, onRegenerate }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Each document gets its own pdf.js worker; destroying the task on cleanup
    // ends that worker so repeated previews don't pile up in memory.
    let task: { destroy: () => Promise<void> } | null = null;
    const host = pagesRef.current;
    if (!host) return;
    setFailed(false);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        // Served from public/, copied there by scripts/copy-pdf-worker.mjs.
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        if (cancelled) return;
        // pdf.js takes ownership of the buffer it is given, so it gets a copy
        // and the original stays intact for the download.
        const loading = pdfjs.getDocument({ data: bytes.slice() });
        task = loading;
        const doc = await loading.promise;
        if (cancelled) return;
        setPageCount(doc.numPages);
        host.replaceChildren();
        const ratio = window.devicePixelRatio || 1;
        const width = host.clientWidth || 800;
        for (let number = 1; number <= doc.numPages; number += 1) {
          const page = await doc.getPage(number);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (width / base.width) * ratio });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `Pahina ${number} ng ${doc.numPages}`);
          host.appendChild(canvas);
          const context = canvas.getContext("2d");
          if (context) await page.render({ canvasContext: context, viewport }).promise;
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [bytes]);

  return (
    <section className="preview-pane" aria-labelledby="preview-title" aria-busy={busy}>
      <div className="preview-bar">
        <button className="ghost" type="button" onClick={onBack}>← Balik sa pag-edit</button>
        <h2 id="preview-title" ref={heading} tabIndex={-1}>
          Silip{pageCount ? <span className="preview-count"> · {pageCount} pahina</span> : null}
        </h2>
        {stale ? (
          <button className="primary" type="button" disabled={busy} onClick={onRegenerate}>
            {busy ? "Binubuo ang silip…" : "Silipin ulit"}
          </button>
        ) : (
          <button className="primary" type="button" onClick={onDownload}>I-download ang PDF</button>
        )}
      </div>
      {stale ? <p className="stale" role="status">May binago ka mula noong silip na 'to. Silipin ulit para ma-download ang pinakabago.</p> : null}
      {warnings.length ? (
        <ul className="preview-warnings" aria-label="Mga dapat tingnan">
          {warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}
      {failed ? (
        <p className="error" role="alert">Hindi kayang ipakita ng browser na &apos;to ang silip. Puwede mo pa ring i-download at buksan ang PDF.</p>
      ) : null}
      <div className="preview-pages" ref={pagesRef} />
    </section>
  );
}
