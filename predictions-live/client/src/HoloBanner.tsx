import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

/**
 * The grabbable holo-foil DD banner. Drag it and it tilts with spring
 * physics; flick and release and it keeps your momentum, wobbling back
 * to rest. The foil shine follows the tilt. Pure DOM + rAF — no WebGL,
 * so it stays smooth on a phone.
 */
export function HoloBanner() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const shineRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    rx: -6,
    ry: 14,
    vx: 0,
    vy: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    idleSince: 0,
  });

  useEffect(() => {
    const st = stateRef.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const loop = (t: number) => {
      if (!st.dragging) {
        // Spring back to a gentle resting tilt; velocity carries the flick.
        const restX = -6 + (reduced ? 0 : Math.sin(t / 2600) * 2.5);
        const restY = 14 + (reduced ? 0 : Math.cos(t / 3200) * 4);
        st.vx += (restX - st.rx) * 0.045;
        st.vy += (restY - st.ry) * 0.045;
        st.vx *= 0.9;
        st.vy *= 0.9;
        st.rx += st.vx;
        st.ry += st.vy;
      }
      const card = cardRef.current;
      if (card) {
        card.style.transform = `rotateX(${st.rx.toFixed(2)}deg) rotateY(${st.ry.toFixed(2)}deg)`;
      }
      const shine = shineRef.current;
      if (shine) {
        const px = 50 + st.ry * 2.2;
        const py = 50 - st.rx * 2.2;
        shine.style.background = `radial-gradient(420px circle at ${px}% ${py}%, rgba(255,217,122,0.34), rgba(183,139,255,0.16) 42%, transparent 68%)`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onPointerDown = (e: ReactPointerEvent) => {
    const st = stateRef.current;
    st.dragging = true;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastT = performance.now();
    st.vx = 0;
    st.vy = 0;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const st = stateRef.current;
    if (!st.dragging) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastT);
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    st.ry = Math.max(-52, Math.min(52, st.ry + dx * 0.45));
    st.rx = Math.max(-38, Math.min(38, st.rx - dy * 0.35));
    st.vy = (dx * 0.45 * 16) / dt;
    st.vx = (-dy * 0.35 * 16) / dt;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastT = now;
  };

  const endDrag = () => {
    stateRef.current.dragging = false;
  };

  return (
    <div
      ref={wrapRef}
      style={{ perspective: 1100, touchAction: "none" }}
      className="select-none"
    >
      <div
        ref={cardRef}
        role="img"
        aria-label="DD Sports Hub holographic banner. Drag it to tilt it and let go to flick it."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          position: "relative",
          borderRadius: 20,
          padding: "26px 22px 22px",
          cursor: "grab",
          background:
            "linear-gradient(150deg,#262d3f 0%,#1e232f 45%,#141926 100%)",
          border: "1px solid rgba(255,217,122,0.4)",
          boxShadow:
            "0 34px 70px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.14)",
          overflow: "hidden",
          transformStyle: "preserve-3d",
          willChange: "transform",
        }}
      >
        {/* foil rainbow wash */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(115deg, rgba(148,28,82,0.20) 0%, rgba(92,38,42,0.10) 28%, rgba(124,188,84,0.10) 55%, rgba(138,63,252,0.20) 82%, rgba(242,179,61,0.14) 100%)",
            mixBlendMode: "screen",
            pointerEvents: "none",
          }}
        />
        <div
          ref={shineRef}
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        />
        <div style={{ position: "relative", textAlign: "center" }}>
          <p
            className="mono-tag"
            style={{ color: "#ffd97a", fontSize: 11, letterSpacing: "0.34em" }}
          >
            Dan&rsquo;s Footy Tips UK
          </p>
          <p
            className="font-display"
            style={{
              fontWeight: 900,
              fontSize: "clamp(27px,8vw,52px)",
              letterSpacing: "0.05em",
              lineHeight: 1.08,
              color: "#f5f1ff",
              textShadow: "0 2px 0 rgba(148,28,82,0.55), 0 10px 30px rgba(0,0,0,0.5)",
              marginTop: 6,
            }}
          >
            DD SPORTS HUB
          </p>
          <p
            className="mono-tag"
            style={{ color: "#b9aede", fontSize: 11, letterSpacing: "0.3em", marginTop: 8 }}
          >
            Question · Test · Analyse
          </p>
        </div>
      </div>
      <p
        className="mono-tag"
        style={{ color: "var(--dim)", fontSize: 10, textAlign: "center", marginTop: 10 }}
      >
        Pull the banner · it remembers your flick
      </p>
    </div>
  );
}
