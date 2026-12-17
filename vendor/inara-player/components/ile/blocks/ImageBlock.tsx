"use client";

// Copied from inara-next components/ile/blocks/ImageBlock.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import Image from "next/image";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, X } from "lucide-react";
import type { ImageAlign, ImageSize, LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";

/** Phones get more room at the small sizes; a 40%-wide image on a 360px screen is a thumbnail. */
const SIZE_CLASS: Record<ImageSize, string> = {
  small: "w-2/3 sm:w-2/5",
  medium: "w-full sm:w-3/5",
  large: "w-full sm:w-4/5",
  full: "w-full",
};

const ALIGN_CLASS: Record<ImageAlign, { figure: string; caption: string }> = {
  left: { figure: "me-auto", caption: "text-start" },
  center: { figure: "mx-auto", caption: "text-center" },
  right: { figure: "ms-auto", caption: "text-end" },
};

/** Zoom steps in the enlarged view, as a share of the screen's width. */
const ZOOM_STEPS = [1, 1.5, 2, 3];

export default function ImageBlock({ block }: { block: Extract<LessonBlock, { type: "image" }> }) {
  const { image_url, alt, caption, size = "full", align = "center" } = block.data;
  const [failed, setFailed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const printMode = useLessonPrintMode();
  const placement = ALIGN_CLASS[align];

  const picture = (
    <Image
      src={image_url}
      alt={alt}
      width={0}
      height={0}
      unoptimized
      sizes="(max-width: 768px) 100vw, 704px"
      className="h-auto w-full"
      onError={() => setFailed(true)}
    />
  );

  return (
    <figure className={`ile-block ile-image my-8 ${SIZE_CLASS[size]} ${placement.figure}`}>
      {failed ? (
        <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-ile-small text-slate-500">
          Image unavailable: {alt}
        </div>
      ) : printMode ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">{picture}</div>
      ) : (
        // Diagrams are often too small to read in the lesson column: a tap opens them full screen.
        // The zoom-in cursor says so on hover; a badge on top covered part of the diagram.
        <button
          type="button"
          onClick={() => setEnlarged(true)}
          aria-label={`Enlarge image: ${alt}`}
          className="relative block w-full cursor-zoom-in overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {picture}
        </button>
      )}
      {caption ? (
        <figcaption className={`mt-3 text-ile-small text-slate-500 ${placement.caption}`}>{caption}</figcaption>
      ) : null}
      {enlarged ? <EnlargedImage src={image_url} alt={alt} onClose={() => setEnlarged(false)} /> : null}
    </figure>
  );
}

/** The image over the whole screen, with zoom in and out; scroll to move around a zoomed image. */
function EnlargedImage({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const control =
    "flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow hover:bg-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-[100] flex flex-col bg-slate-950/90">
      <div className="flex shrink-0 items-center justify-end gap-2 p-3">
        <button type="button" className={control} onClick={() => setStep((s) => s - 1)} disabled={step === 0} aria-label="Zoom out">
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        <span className="min-w-[3rem] text-center text-ile-small font-semibold text-white">{Math.round(ZOOM_STEPS[step] * 100)}%</span>
        <button
          type="button"
          className={control}
          onClick={() => setStep((s) => s + 1)}
          disabled={step === ZOOM_STEPS.length - 1}
          aria-label="Zoom in"
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" className={`${control} ms-2`} onClick={onClose} aria-label="Close">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {/* Clicking the dark area around the image closes it, like most image viewers. */}
      <div
        className="flex-1 overflow-auto p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={src}
          alt={alt}
          style={{ width: `${ZOOM_STEPS[step] * 100}%`, maxWidth: step === 0 ? "min(100%, 1600px)" : "none" }}
          className="mx-auto h-auto rounded-lg bg-white"
        />
      </div>
    </div>,
    document.body,
  );
}
