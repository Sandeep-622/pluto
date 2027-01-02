"use client";

import { useEffect, useId, useRef } from "react";
import { animateMedeulaLogo } from "./medeula-motion";
import { MedeulaArtwork } from "./medeula-artwork";
import "./medeula-loading-screen.css";

export function MedeulaLoadingScreen({ restoringSession = false }: { restoringSession?: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const prefix = `medeula-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    if (restoringSession && !document.documentElement.hasAttribute("data-session")) return;
    if (svgRef.current) return animateMedeulaLogo(svgRef.current, prefix);
  }, [prefix, restoringSession]);

  return <main className="medeula-loading-screen" aria-busy="true">
    <div className="medeula-loading-logo" role="status" aria-label="Loading Medeula">
      <MedeulaArtwork prefix={prefix} svgRef={svgRef} />
    </div>
  </main>;
}
