import { useState } from "react";
import { apiUrl } from "@pluto/shared/api";
import type { BookVisual } from "@pluto/shared/contract";
import { useSession } from "@/session/session-context";
import { AppText } from "@/ui";
import { ImageCard, ImageViewer } from "./image-preview";
import { VisualGroup } from "./visual-group";

const unavailable = "This book visual is unavailable or your session expired.";

function attributionOf(visual: BookVisual): string {
  return `${visual.title}${visual.edition !== "unknown" ? ` (${visual.edition})` : ""} · Physical PDF page ${visual.physicalPage} · [${visual.sourceId}]`;
}

// Book pages are only for signed-in readers, so the request carries the token and the picture is never written to disk.
function useBookAsset(visual: BookVisual, variant: "thumbnail" | "display") {
  const { token } = useSession();
  const [failedToken, setFailedToken] = useState<string | null>(null);
  const failed = !token || failedToken === token;
  return {
    source: failed ? null : { uri: apiUrl("book-assets", `${visual.releaseId}/${visual.assetId}/${variant}`), headers: { Authorization: `Bearer ${token}` } },
    onError: () => setFailedToken(token)
  };
}

export function BookImages({ visuals }: { visuals: BookVisual[] }) {
  const [selected, setSelected] = useState<BookVisual | null>(null);
  if (!visuals.length) return null;
  return (
    <VisualGroup
      title="Book figures, tables and flowcharts"
      note="Reviewed source visuals from the pilot sample, not current clinical guidance. Labels and table cells are not used as answer evidence."
    >
      {visuals.map((visual, index) => <BookImageCard key={`${visual.releaseId}-${visual.assetId}`} visual={visual} index={index} onOpen={() => setSelected(visual)} />)}
      {selected ? <BookImageViewer visual={selected} onClose={() => setSelected(null)} /> : null}
    </VisualGroup>
  );
}

function BookImageCard({ visual, index, onOpen }: { visual: BookVisual; index: number; onOpen: () => void }) {
  const asset = useBookAsset(visual, "thumbnail");
  return (
    <ImageCard {...asset} unavailable={unavailable} caption={visual.caption} label={`Enlarge book visual ${index + 1}`} onOpen={onOpen}>
      <AppText variant="caption" tone="muted">{attributionOf(visual)}</AppText>
    </ImageCard>
  );
}

function BookImageViewer({ visual, onClose }: { visual: BookVisual; onClose: () => void }) {
  const asset = useBookAsset(visual, "display");
  return (
    <ImageViewer {...asset} unavailable={unavailable} caption={visual.caption} onClose={onClose}>
      <AppText variant="caption" tone="muted">{attributionOf(visual)}</AppText>
    </ImageViewer>
  );
}
