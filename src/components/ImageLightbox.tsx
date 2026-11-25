import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "./Icons";

export interface LightboxImage {
  title: string;
  src: string;
}

interface ImageLightboxProps {
  images: LightboxImage[];
  index: number | null;
  onIndexChange: (index: number | null) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

export function ImageLightbox({ images, index, onIndexChange }: ImageLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);

  const isOpen = index !== null;
  const current = index !== null ? images[index] : null;

  const resetView = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const changeZoom = (next: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    setZoom(clamped);
    if (clamped === 1) setOffset({ x: 0, y: 0 });
  };

  const goTo = (step: number) => {
    if (index === null) return;
    onIndexChange((index + step + images.length) % images.length);
  };

  // Reset the view whenever the image changes.
  useEffect(resetView, [index]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onIndexChange(null);
      else if (e.key === "ArrowRight") goTo(1);
      else if (e.key === "ArrowLeft") goTo(-1);
      else if (e.key === "+" || e.key === "=") changeZoom(zoom + 0.5);
      else if (e.key === "-") changeZoom(zoom - 0.5);
      else if (e.key === "0") resetView();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  });

  if (!current || index === null) return null;

  const handleWheel = (e: React.WheelEvent) => {
    changeZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom === 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = { x: e.clientX, y: e.clientY, offsetX: offset.x, offsetY: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    setOffset({
      x: dragStart.current.offsetX + (e.clientX - dragStart.current.x),
      y: dragStart.current.offsetY + (e.clientY - dragStart.current.y),
    });
  };

  const handlePointerUp = () => {
    dragStart.current = null;
  };

  const controlButton =
    "grid h-9 min-w-9 place-items-center rounded-full bg-white/10 px-2.5 text-sm font-bold text-white hover:bg-white/20 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-[#1a0d14]/90 backdrop-blur-sm modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${current.title}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{current.title}</p>
          <p className="text-[10px] text-white/60">
            {index + 1} / {images.length} · Scroll or use +/− to zoom; drag to pan
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className={controlButton} onClick={() => changeZoom(zoom - 0.5)} disabled={zoom <= MIN_ZOOM} title="Zoom out">
            −
          </button>
          <button type="button" className={`${controlButton} text-xs`} onClick={resetView} title="Reset zoom">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className={controlButton} onClick={() => changeZoom(zoom + 0.5)} disabled={zoom >= MAX_ZOOM} title="Zoom in">
            +
          </button>
          <button type="button" className={`${controlButton} ml-2`} onClick={() => onIndexChange(null)} title="Close (Esc)">
            <XIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Image area */}
      <div
        className={`relative flex-1 overflow-hidden select-none touch-none ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onIndexChange(null);
        }}
        onDoubleClick={() => (zoom > 1 ? resetView() : changeZoom(2.5))}
      >
        <img
          src={current.src}
          alt={current.title}
          draggable={false}
          className="absolute left-1/2 top-1/2 max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] rounded-lg object-contain shadow-2xl"
          style={{
            transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${zoom})`,
            transition: dragStart.current ? "none" : "transform 150ms ease-out",
            imageRendering: zoom >= 3 ? "pixelated" : "auto",
          }}
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(-1)}
              className="absolute left-3 top-1/2 -translate-y-1/2 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-2xl text-white hover:bg-white/20 transition cursor-pointer"
              title="Previous (←)"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => goTo(1)}
              className="absolute right-3 top-1/2 -translate-y-1/2 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-2xl text-white hover:bg-white/20 transition cursor-pointer"
              title="Next (→)"
            >
              ›
            </button>
          </>
        )}
      </div>

      {/* Thumbnails */}
      {images.length > 1 && (
        <div className="flex justify-center gap-2 px-4 pb-4 pt-2">
          {images.map((image, i) => (
            <button
              key={image.title}
              type="button"
              onClick={() => onIndexChange(i)}
              className={`overflow-hidden rounded-lg border-2 transition cursor-pointer ${i === index ? "border-[#f9a8d4]" : "border-transparent opacity-60 hover:opacity-100"}`}
              title={image.title}
            >
              <img src={image.src} alt={image.title} className="h-14 w-14 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
