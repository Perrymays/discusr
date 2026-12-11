import { useEffect, useRef, useState } from "react";
import { ui } from "../lib";

export function ImageCrop({ file, kind, onCancel, onSave }) {
  const frameRef = useRef(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);
  const [url, setUrl] = useState("");
  const [natural, setNatural] = useState(null);
  const [frame, setFrame] = useState({ w: 280, h: kind === "avatar" ? 280 : 120 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNatural(null);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      setFrame({ w: rect.width, h: rect.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const cover = () => {
    if (!natural || !frame.w || !frame.h) return 1;
    return Math.max(frame.w / natural.w, frame.h / natural.h);
  };

  const clamp = (x, y, zoomValue) => {
    if (!natural) return { x, y };
    const scale = cover() * zoomValue;
    const maxX = Math.max(0, (natural.w * scale - frame.w) / 2);
    const maxY = Math.max(0, (natural.h * scale - frame.h) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const scale = cover() * zoom;
  const display = natural ? { w: natural.w * scale, h: natural.h * scale } : null;

  const save = () => {
    const image = imageRef.current;
    if (!image || !natural) return;
    const outW = kind === "avatar" ? 512 : 1500;
    const outH = kind === "avatar" ? 512 : 500;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    const imageLeft = (frame.w - natural.w * scale) / 2 + offset.x;
    const imageTop = (frame.h - natural.h * scale) / 2 + offset.y;
    ctx.drawImage(
      image,
      -imageLeft / scale,
      -imageTop / scale,
      frame.w / scale,
      frame.h / scale,
      0,
      0,
      outW,
      outH,
    );
    onSave(canvas.toDataURL("image/jpeg", 0.92));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className={`flex h-[53px] shrink-0 items-center justify-between border-b px-2 ${ui.line}`}>
        <button type="button" onClick={onCancel} className={`rounded-full px-3 py-2 text-[15px] ${ui.hover}`}>Cancel</button>
        <h2 className="text-[16px] font-bold">{kind === "avatar" ? "Crop profile photo" : "Crop banner"}</h2>
        <button type="button" onClick={save} disabled={!natural} className={`rounded-full px-4 py-1.5 text-[15px] font-bold ${ui.accentBg} disabled:opacity-40`}>Save</button>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 py-6">
        <div
          ref={frameRef}
          className={`relative touch-none overflow-hidden bg-black ${kind === "avatar" ? "h-[260px] w-[260px] rounded-full" : "aspect-[3/1] w-full max-w-[520px] rounded-xl"}`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
          }}
          onPointerMove={(event) => {
            if (!dragRef.current) return;
            const next = clamp(
              dragRef.current.ox + event.clientX - dragRef.current.x,
              dragRef.current.oy + event.clientY - dragRef.current.y,
              zoom,
            );
            setOffset(next);
          }}
          onPointerUp={() => { dragRef.current = null; }}
          onPointerCancel={() => { dragRef.current = null; }}
        >
          {url && (
            <img
              ref={imageRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
              className="absolute max-w-none select-none"
              style={display ? {
                width: display.w,
                height: display.h,
                left: "50%",
                top: "50%",
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              } : { opacity: 0 }}
            />
          )}
        </div>
        <label className="flex w-full max-w-[320px] items-center gap-3 text-[14px]">
          <span className={ui.muted}>Zoom</span>
          <input
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            aria-label="Zoom"
            onChange={(event) => {
              const nextZoom = Number(event.target.value);
              setZoom(nextZoom);
              setOffset((current) => clamp(current.x, current.y, nextZoom));
            }}
            className="w-full accent-[#0f6e6b]"
          />
        </label>
        <p className={`text-center text-[13px] ${ui.muted}`}>Drag to move. Use the slider to zoom.</p>
      </div>
    </div>
  );
}
