import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

export default function ResizeHandle({ label, axis = 'x', value, min, max, change, reverse = false }: {
  label: string; axis?: 'x' | 'y'; value: number; min: number; max: number; change: (value: number) => void; reverse?: boolean;
}) {
  const drag = useRef<{ start: number; value: number } | null>(null);
  const clamp = (next: number) => Math.max(min, Math.min(max, next));
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { start: axis === 'x' ? event.clientX : event.clientY, value };
  };
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    change(clamp(drag.current.value + ((axis === 'x' ? event.clientX : event.clientY) - drag.current.start) * (reverse ? -1 : 1)));
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -16 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 16 : 0;
    if (delta) { event.preventDefault(); change(clamp(value + delta * (reverse ? -1 : 1))); }
  };
  return <div className={`resize-handle resize-${axis}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} onKeyDown={keyDown} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />;
}
