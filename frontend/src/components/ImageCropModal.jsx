import { useState, useRef, useEffect, useCallback } from 'react';
import { X, Check, RotateCw, RotateCcw, Maximize2, Crop, AlertCircle, Upload } from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';

const ASPECT_OPTIONS = [
  { id: '4:3', label: '4:3 Card', ratio: 4 / 3, outW: 1200, outH: 900 },
  { id: '1:1', label: '1:1 Square', ratio: 1, outW: 1080, outH: 1080 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9, outW: 1280, outH: 720 },
];

const ImageCropEditor = ({
  imageSrc,
  fileName,
  initialAspectId,
  lockAspect,
  circularOverlay,
  onClose,
  onApply,
  onChooseAnother,
}) => {
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const pointersRef = useRef(new Map());
  const pinchRef = useRef({ active: false, startDist: 0, startZoom: 1 });

  const [aspectId, setAspectId] = useState(initialAspectId);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [loadError, setLoadError] = useState(false);
  const [stageSize, setStageSize] = useState(() =>
    initialAspectId === '1:1' ? { w: 316, h: 316 } : { w: 320, h: 240 }
  );
  const [applying, setApplying] = useState(false);

  const effectiveAspectId = lockAspect ? initialAspectId : aspectId;
  const currentAspect = ASPECT_OPTIONS.find((a) => a.id === effectiveAspectId) || ASPECT_OPTIONS[0];

  const measureStage = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const w = el.clientWidth || el.getBoundingClientRect().width;
    const h = el.clientHeight || el.getBoundingClientRect().height;
    if (w > 0 && h > 0) {
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(measureStage, 30);
    window.addEventListener('resize', measureStage);
    const ro = typeof ResizeObserver !== 'undefined' && stageRef.current
      ? new ResizeObserver(measureStage)
      : null;
    if (ro && stageRef.current) {
      ro.observe(stageRef.current);
    }
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', measureStage);
      if (ro) ro.disconnect();
    };
  }, [aspectId, measureStage]);

  const resetTransforms = useCallback(() => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleImageLoad = (e) => {
    const img = e.currentTarget;
    setLoadError(false);
    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    resetTransforms();
    measureStage();
  };

  const handleImageLoadError = () => {
    setLoadError(true);
    setNaturalSize({ w: 0, h: 0 });
  };

  // Compute scale so zoom=1 fits the image nicely ("cover" baseline)
  const getBaseScale = useCallback(() => {
    if (!naturalSize.w || !naturalSize.h || !stageSize.w || !stageSize.h) return 1;
    const rotated = rotation % 180 !== 0;
    const effW = rotated ? naturalSize.h : naturalSize.w;
    const effH = rotated ? naturalSize.w : naturalSize.h;
    return Math.max(stageSize.w / effW, stageSize.h / effH);
  }, [naturalSize, stageSize, rotation]);

  const clampOffset = useCallback(
    (x, y, targetZoom = zoom) => {
      if (!naturalSize.w || !naturalSize.h || !stageSize.w || !stageSize.h) {
        return { x: 0, y: 0 };
      }
      const rotated = rotation % 180 !== 0;
      const effW = rotated ? naturalSize.h : naturalSize.w;
      const effH = rotated ? naturalSize.w : naturalSize.h;
      const scale = getBaseScale() * targetZoom;
      const renderedW = effW * scale;
      const renderedH = effH * scale;
      const maxX = renderedW > stageSize.w ? (renderedW - stageSize.w) / 2 : 0;
      const maxY = renderedH > stageSize.h ? (renderedH - stageSize.h) / 2 : 0;
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [naturalSize, stageSize, rotation, getBaseScale, zoom]
  );

  const handleFitWholeImage = () => {
    if (!naturalSize.w || !naturalSize.h || !stageSize.w || !stageSize.h) return;
    const rotated = rotation % 180 !== 0;
    const effW = rotated ? naturalSize.h : naturalSize.w;
    const effH = rotated ? naturalSize.w : naturalSize.h;
    const containScale = Math.min(stageSize.w / effW, stageSize.h / effH);
    const coverScale = Math.max(stageSize.w / effW, stageSize.h / effH);
    const minZ = circularOverlay ? 1 : 0.4;
    const targetZoom = Math.max(minZ, Math.min(3, Number((containScale / coverScale).toFixed(2))));
    setZoom(targetZoom);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e) => {
    if (applying || loadError) return;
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
      const minZ = circularOverlay ? 1 : 0.4;
      const nextZoom = Math.max(minZ, Math.min(3, Number((pinchRef.current.startZoom * ratio).toFixed(2))));
      setZoom(nextZoom);
      setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
      return;
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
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

  useEffect(() => {
    const el = stageRef.current;
    if (!el || loadError) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const step = e.ctrlKey ? -e.deltaY * 0.01 : e.deltaY < 0 ? 0.1 : -0.1;
      const minZ = circularOverlay ? 1 : 0.4;
      const nextZoom = Math.max(minZ, Math.min(3, Number((zoom + step).toFixed(2))));
      setZoom(nextZoom);
      setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [imageSrc, loadError, circularOverlay, clampOffset, zoom]);

  const handleApplyCrop = async () => {
    if (!imgRef.current || !naturalSize.w || !stageSize.w || applying || loadError) return;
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
              <p className="text-[11px] text-slate-400 truncate">Drag to move &bull; Two-finger pinch to zoom</p>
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
          {lockAspect ? (
            <span className="px-3 py-1 rounded-xl bg-slate-800/90 border border-slate-700/70 text-[11px] font-bold text-emerald-300">
              1:1 Profile Avatar
            </span>
          ) : (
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
          )}

          {!circularOverlay && !loadError && (
            <button
              type="button"
              onClick={handleFitWholeImage}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-emerald-300 flex items-center gap-1 transition"
              title="Show entire photo without cropping edges"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit All</span>
            </button>
          )}
        </div>

        {/* Interactive Crop Stage */}
        <div className="p-4 flex items-center justify-center bg-slate-950/70 my-2 mx-4 rounded-2xl border border-slate-800">
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              ...(effectiveAspectId === '1:1' ? {} : { aspectRatio: String(currentAspect.ratio) }),
              touchAction: 'none',
            }}
            className={`relative bg-slate-950 rounded-xl overflow-hidden border-2 border-emerald-500/80 shadow-inner touch-none select-none flex items-center justify-center ${
              loadError ? '' : 'cursor-grab active:cursor-grabbing'
            } ${
              effectiveAspectId === '1:1'
                ? 'w-[min(74vw,320px)] h-[min(74vw,320px)]'
                : 'w-full max-w-[360px]'
            }`}
          >
            {loadError ? (
              <div className="p-5 text-center space-y-2.5 z-10 max-w-xs">
                <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                <p className="text-xs font-bold text-white">
                  Could not preview this photo
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  iPhone HEIC/HEIF or unsupported formats cannot be opened in this browser. Pick a JPG/PNG photo or take a screenshot of it first.
                </p>
                {onChooseAnother && (
                  <button
                    type="button"
                    onClick={onChooseAnother}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose Another Photo</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <img
                  ref={imgRef}
                  src={imageSrc}
                  alt=""
                  crossOrigin={imageSrc.startsWith('http') ? 'anonymous' : undefined}
                  onLoad={handleImageLoad}
                  onError={handleImageLoadError}
                  draggable={false}
                  style={{
                    transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${displayScale})`,
                    transformOrigin: 'center center',
                    maxWidth: 'none',
                    maxHeight: 'none',
                  }}
                  className="pointer-events-none select-none"
                />

                {circularOverlay ? (
                  <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.62)]" />
                ) : (
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                    {Array.from({ length: 9 }).map((_, idx) => (
                      <div key={idx} className="border border-white/15" />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="px-4 pb-4 pt-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadError}
              onClick={() => {
                setRotation((r) => (r + 90) % 360);
                setOffset({ x: 0, y: 0 });
              }}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate</span>
            </button>
            <button
              type="button"
              disabled={loadError}
              onClick={resetTransforms}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <button
            type="button"
            disabled={applying || loadError || !naturalSize.w}
            onClick={handleApplyCrop}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition"
          >
            <Check className="w-4 h-4" />
            <span>{applying ? 'Saving...' : 'Done'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const ImageCropModal = ({
  isOpen,
  imageSrc,
  fileName = 'item-photo.jpg',
  initialAspectId = '4:3',
  lockAspect = false,
  circularOverlay = false,
  onClose,
  onApply,
  onChooseAnother,
}) => {
  useScrollLock(Boolean(isOpen && imageSrc));

  if (!isOpen || !imageSrc) return null;

  return (
    <ImageCropEditor
      key={imageSrc}
      imageSrc={imageSrc}
      fileName={fileName}
      initialAspectId={initialAspectId}
      lockAspect={lockAspect}
      circularOverlay={circularOverlay}
      onClose={onClose}
      onApply={onApply}
      onChooseAnother={onChooseAnother}
    />
  );
};

export default ImageCropModal;
