"use client";

import { useEffect, useRef, useState } from "react";

type Particle = { x: number; y: number; r: number; vx: number; vy: number; blue: boolean; alpha: number; phase: number; speed: number };

/** Slowly drifting, softly twinkling dots behind the empty chat. Fades out once the chat starts. */
export function ParticleField({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Keep the canvas through the fade-out, then remove it.
  const [running, setRunning] = useState(active);
  if (active && !running) setRunning(true);

  useEffect(() => {
    if (active) return;
    const timer = window.setTimeout(() => setRunning(false), 1900);
    return () => window.clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    if (!running) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let particles: Particle[] = [];
    let frame = 0;
    let width = 0;
    let height = 0;

    function resize() {
      if (!canvas || !ctx) return;
      const ratio = window.devicePixelRatio || 1;
      const rect = canvas.parentElement?.getBoundingClientRect();
      width = Math.floor(rect?.width ?? canvas.clientWidth);
      height = Math.floor(rect?.height ?? canvas.clientHeight);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.round(Math.min(160, (width * height) / 9000));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() < 0.1 ? 2.6 + Math.random() * 1.6 : 1.1 + Math.random() * 1.3,
        vx: 0,
        vy: -(0.12 + Math.random() * 0.3),
        blue: Math.random() < 0.18,
        alpha: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 0.9
      }));
    }

    function draw(time = performance.now()) {
      if (!ctx) return;
      const dark = document.documentElement.dataset.theme === "dark";
      const still = reduce.matches;
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (!still) {
          p.x += p.vx; p.y += p.vy;
          // Wrap inside the panel so no dot is drawn past its edge.
          if (p.x < p.r) p.x = width - p.r; else if (p.x > width - p.r) p.x = p.r;
          if (p.y < p.r) p.y = height - p.r; else if (p.y > height - p.r) p.y = p.r;
        }
        // Soft twinkle: each dot breathes between about 55% and 100% of its brightness.
        const a = still ? p.alpha : p.alpha * (0.775 + 0.225 * Math.sin(time / 1000 * p.speed + p.phase));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.blue
          ? `rgba(61, 119, 255, ${a})`
          : dark ? `rgba(205, 210, 219, ${a * 0.7})` : `rgba(70, 76, 90, ${a})`;
        ctx.fill();
      }
      if (!still) frame = requestAnimationFrame(draw);
    }
    const restart = () => { cancelAnimationFrame(frame); draw(); };

    resize();
    draw();
    // Watch the chat panel, not the canvas, so resizing the canvas can never feed back into itself.
    const observer = new ResizeObserver(() => { resize(); restart(); });
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    // Redraw in the new colours when the theme changes.
    const themeObserver = new MutationObserver(restart);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    reduce.addEventListener("change", restart);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); themeObserver.disconnect(); reduce.removeEventListener("change", restart); };
  }, [running]);

  if (!running) return null;
  return <canvas ref={canvasRef} className={`particle-field${active ? "" : " fading"}`} aria-hidden="true" />;
}
