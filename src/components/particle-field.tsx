"use client";

import { useEffect, useRef, useState } from "react";

type Particle = { x: number; y: number; r: number; blue: boolean; alpha: number };

/** Still dots behind the empty chat. Fades out once the chat starts. */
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
    let particles: Particle[] = [];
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
        blue: Math.random() < 0.18,
        alpha: 0.25 + Math.random() * 0.55
      }));
    }

    function draw() {
      if (!ctx) return;
      const dark = document.documentElement.dataset.theme === "dark";
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.blue
          ? `rgba(61, 119, 255, ${p.alpha})`
          : dark ? `rgba(205, 210, 219, ${p.alpha * 0.7})` : `rgba(70, 76, 90, ${p.alpha})`;
        ctx.fill();
      }
    }

    resize();
    draw();
    // Watch the chat panel, not the canvas, so resizing the canvas can never feed back into itself.
    const observer = new ResizeObserver(() => { resize(); draw(); });
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    // Redraw in the new colours when the theme changes.
    const themeObserver = new MutationObserver(draw);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { observer.disconnect(); themeObserver.disconnect(); };
  }, [running]);

  if (!running) return null;
  return <canvas ref={canvasRef} className={`particle-field${active ? "" : " fading"}`} aria-hidden="true" />;
}
