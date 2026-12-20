import React, { useState, useRef, useEffect, useCallback } from 'react';
import { X, Check, RotateCw, RotateCcw, ZoomIn, ZoomOut, Maximize2, Crop } from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';

const ASPECT_OPTIONS = [
  { id: '4:3', label: '4:3 Card', ratio: 4 / 3, outW: 1200, outH: 900 },
  { id: '1:1', label: '1:1 Square', ratio: 1, outW: 1080, outH: 1080 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9, outW: 1280, outH: 720 },
];

const ImageCropModal = ({
  isOpen,
  imageSrc,
  fileName = 'item-photo.jpg',
  onClose,
  onApply,
}) => {
  useScrollLock(Boolean(isOpen && imageSrc));

  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const pointersRef = useRef(new Map());
  const pinchRef = useRef({ active: false, startDist: 0, startZoom: 1 });

  const [aspectId, setAspectId] = useState('4:3');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [stageSize, setStageSize] = useState({ w: 320, h: 240 });
  const [applying, setApplying] = useState(false);

  const currentAspect = ASPECT_OPTIONS.find((a) => a.id === aspectId) || ASPECT_OPTIONS[0];

  const measureStage = useCallback(() => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setStageSize({ w: rect.width, h: rect.height });
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const t = setTimeout(measureStage, 30);
    window.addEventListener('resize', measureStage);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', measureStage);
    };
  }, [isOpen, aspectId, measureStage]);

  const resetTransforms = useCallback(() => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleImageLoad = (e) => {
    const img = e.currentTarget;
    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    resetTransforms();
    measureStage();
  };

  // Compute scale so zoom=1 fits the image nicely ("cover" baseline)
  const getBaseScale = useCallback(() => {
    if (!naturalSize.w || !naturalSize.h || !stageSize.w || !stageSize.h) return 1;
    const rotated = rotation % 180 !== 0;
    const effW = rotated ? naturalSize.h : naturalSize.w;
    const effH = rotated ? naturalSize.w : naturalSize.h;
    return Math.max(stageSize.w / effW, stageSize.h / effH);
  }, [naturalSize, stageSize, rotation]);

  const handleFitWholeImage = () => {
    if (!naturalSize.w || !naturalSize.h || !stageSize.w || !stageSize.h) return;
    const rotated = rotation % 180 !== 0;
    const effW = rotated ? naturalSize.h : naturalSize.w;
    const effH = rotated ? naturalSize.w : naturalSize.h;
    const containScale = Math.min(stageSize.w / effW, stageSize.h / effH);
    const coverScale = Math.max(stageSize.w / effW, stageSize.h / effH);
    const targetZoom = Math.max(0.4, Math.min(3, Number((containScale / coverScale).toFixed(2))));
    setZoom(targetZoom);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e) => {
    if (applying) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if synthetic or unsupported
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      pinchRef.current.active = false;
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: offset.x,
        origY: offset.y,
      };
    } else if (pointersRef.current.size >= 2) {
      dragRef.current.active = false;
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchRef.current = {
        active: true,
        startDist: Math.max(10, dist),
        startZoom: zoom,
      };
    }
  };

  const handlePointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size >= 2 && pinchRef.current.active) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const ratio = dist / pinchRef.current.startDist;
      const nextZoom = Math.max(0.4, Math.min(3, Number((pinchRef.current.startZoom * ratio).toFixed(2))));
      setZoom(nextZoom);
      return;
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxPan = Math.max(stageSize.w, stageSize.h) * Math.max(0.8, zoom);
    setOffset({
      x: Math.max(-maxPan, Math.min(maxPan, dragRef.current.origX + dx)),
      y: Math.max(-maxPan, Math.min(maxPan, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if pointer already released
    }

    if (pointersRef.current.size < 2) {
      pinchRef.current.active = false;
    }
    if (pointersRef.current.size === 1) {
      const [remaining] = Array.from(pointersRef.current.values());
      dragRef.current = {
        active: true,
        startX: remaining.x,
        startY: remaining.y,
        origX: offset.x,
        origY: offset.y,
      };
    } else if (pointersRef.current.size === 0) {
      dragRef.current.active = false;
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.max(0.4, Math.min(3, Number((z + delta).toFixed(2)))));
  };

  const handleApplyCrop = async () => {
    if (!imgRef.current || !naturalSize.w || !stageSize.w || applying) return;
    setApplying(true);
    try {
      const { outW, outH } = currentAspect;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');

      // Clean dark-slate neutral fill if user zooms out ("Fit All")
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, outW, outH);

      const scaleFactor = outW / stageSize.w;
      const baseScale = getBaseScale();
      const totalScale = baseScale * zoom * scaleFactor;

      ctx.save();
      ctx.translate(outW / 2 + offset.x * scaleFactor, outH / 2 + offset.y * scaleFactor);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(
        imgRef.current,
        -naturalSize.w / 2,
        -naturalSize.h / 2,
        naturalSize.w,
        naturalSize.h
      );
      ctx.restore();

      const blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Could not export cropped photo');

      const cleanBaseName = (fileName || 'item-photo').replace(/\.[^/.]+$/, '');
      const croppedFile = new File([blob], `${cleanBaseName}-cropped.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
      const croppedUrl = URL.createObjectURL(blob);
      onApply(croppedFile, croppedUrl);
    } catch (err) {
      console.error('Crop export failed:', err);
    } finally {
      setApplying(false);
    }
  };

  if (!isOpen || !imageSrc) return null;

  const baseScale = getBaseScale();
  const displayScale = baseScale * zoom;

  return (
    <div
      className="fixed inset-0 !mt-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overscroll-contain animate-fade-in"
      onClick={() => !applying && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="bg-slate-900 text-white w-full max-w-lg rounded-3xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Crop className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">Adjust &amp; Crop Photo</h3>
              <p className="text-[11px] text-slate-400 truncate">Drag to move &bull; Pinch/slide to zoom</p>
            </div>
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
            aria-label="Close crop editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Aspect Ratio Presets */}
        <div className="px-4 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-xl bg-slate-800/90 border border-slate-700/70 gap-1">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setAspectId(opt.id);
                  setOffset({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                  aspectId === opt.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleFitWholeImage}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-emerald-300 flex items-center gap-1 transition"
            title="Show entire photo without cropping edges"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Fit All</span>
          </button>
        </div>

        {/* Interactive Crop Stage */}
        <div className="p-4 flex items-center justify-center bg-slate-950/70 my-2 mx-4 rounded-2xl border border-slate-800">
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ aspectRatio: String(currentAspect.ratio), touchAction: 'none' }}
            className="relative w-full max-w-[380px] max-h-[45vh] bg-slate-950 rounded-xl overflow-hidden border-2 border-emerald-500/80 shadow-inner touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop preview"
              onLoad={handleImageLoad}
              draggable={false}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${displayScale})`,
                transformOrigin: 'center center',
                maxWidth: 'none',
                maxHeight: 'none',
              }}
              className="pointer-events-none select-none"
            />

            {/* Rule-of-thirds grid overlay */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="border border-white/15" />
              ))}
            </div>
          </div>
        </div>

        {/* Zoom & Rotate Controls */}
        <div className="px-4 pb-3 space-y-3">
          <div className="flex items-center gap-3">
            <ZoomOut className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="range"
              min="0.4"
              max="3"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              aria-label="Zoom level"
              className="flex-1 accent-emerald-500 cursor-pointer"
            />
            <ZoomIn className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="text-[11px] font-mono text-slate-300 w-10 text-right">
              {Math.round(zoom * 100)}%
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={resetTransforms}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={applying}
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={applying || !naturalSize.w}
                onClick={handleApplyCrop}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition"
              >
                <Check className="w-4 h-4" />
                <span>{applying ? 'Saving...' : 'Done'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImageCropModal;
