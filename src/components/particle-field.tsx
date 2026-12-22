"use client";

import { useEffect, useRef, useState } from "react";

type Particle = { x: number; y: number; r: number; vx: number; vy: number; blue: boolean; alpha: number };

/** Slowly drifting dust behind the empty chat. Fades out once the chat starts. */
export function ParticleField({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Keep animating through the fade-out, then stop.
  const [running, setRunning] = useState(active);
  if (active && !running) setRunning(true);

  useEffect(() => {
    if (active) return;
    const timer = window.setTimeout(() => setRunning(false), 1600);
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
        r: Math.random() < 0.08 ? 1.6 + Math.random() * 1.4 : 0.5 + Math.random() * 1.1,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12 - 0.03,
        blue: Math.random() < 0.18,
        alpha: 0.25 + Math.random() * 0.55
      }));
    }

    function draw() {
      if (!ctx) return;
      const dark = document.documentElement.dataset.theme === "dark";
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (!reduce.matches) {
          p.x += p.vx; p.y += p.vy;
          // Wrap inside the canvas so no dot is ever drawn past its edge.
          if (p.x < p.r) p.x = width - p.r; else if (p.x > width - p.r) p.x = p.r;
          if (p.y < p.r) p.y = height - p.r; else if (p.y > height - p.r) p.y = p.r;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.blue
          ? `rgba(61, 119, 255, ${p.alpha})`
          : dark ? `rgba(205, 210, 219, ${p.alpha * 0.7})` : `rgba(70, 76, 90, ${p.alpha})`;
        ctx.fill();
      }
      if (!reduce.matches) frame = requestAnimationFrame(draw);
    }

    const restart = () => { cancelAnimationFrame(frame); draw(); };
    resize();
    draw();
    // Watch the chat panel, not the canvas, so resizing the canvas can never feed back into itself.
    const observer = new ResizeObserver(() => { resize(); restart(); });
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    reduce.addEventListener("change", restart);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); reduce.removeEventListener("change", restart); };
  }, [running]);

  if (!running) return null;
  return <canvas ref={canvasRef} className={`particle-field${active ? "" : " fading"}`} aria-hidden="true" />;
}
