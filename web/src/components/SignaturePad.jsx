import React, { useRef, useState, useEffect } from "react";

/**
 * HTML5 canvas signature pad. Collects strokes as normalised 0..1 points
 * so the backend can rasterise the signature identically to the mobile app.
 * onChange receives { strokes, ratio } and empty().
 */
export function SignaturePad({ onChange, height = 180 }) {
  const canvasRef = useRef(null);
  const strokesRef = useRef([]);
  const drawingRef = useRef(false);
  const [empty, setEmpty] = useState(true);

  const emit = () => {
    const c = canvasRef.current;
    const ratio = c ? c.clientWidth / c.clientHeight : 3;
    onChange?.({ strokes: strokesRef.current, ratio });
  };

  const point = (e) => {
    const c = canvasRef.current;
    const rect = c.getBoundingClientRect();
    const t = e.touches?.[0];
    const x = (t ? t.clientX : e.clientX) - rect.left;
    const y = (t ? t.clientY : e.clientY) - rect.top;
    return [Math.min(Math.max(x / rect.width, 0), 1), Math.min(Math.max(y / rect.height, 0), 1)];
  };

  const draw = () => {
    const c = canvasRef.current;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.strokeStyle = "#0A1F44";
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    strokesRef.current.forEach((st) => {
      ctx.beginPath();
      st.forEach((p, i) => {
        const x = p[0] * c.width;
        const y = p[1] * c.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  };

  useEffect(() => {
    const c = canvasRef.current;
    const resize = () => {
      c.width = c.clientWidth;
      c.height = c.clientHeight;
      draw();
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const start = (e) => {
    e.preventDefault();
    drawingRef.current = true;
    strokesRef.current.push([point(e)]);
    draw();
  };
  const move = (e) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    strokesRef.current[strokesRef.current.length - 1].push(point(e));
    draw();
  };
  const end = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setEmpty(false);
    emit();
  };

  const clear = () => {
    strokesRef.current = [];
    setEmpty(true);
    draw();
    emit();
  };

  return (
    <div className="space-y-2" data-testid="signature-pad">
      <canvas
        ref={canvasRef}
        style={{ height, touchAction: "none" }}
        className="w-full rounded-xl border-2 border-dashed border-ponus-navy2/40 bg-white cursor-crosshair"
        onMouseDown={start}
        onMouseMove={move}
        onMouseUp={end}
        onMouseLeave={end}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
      />
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{empty ? "Dibuja tu firma en el recuadro" : "Firma registrada"}</span>
        <button type="button" onClick={clear} data-testid="signature-clear" className="font-semibold text-ponus-blue hover:underline">
          Borrar
        </button>
      </div>
    </div>
  );
}
