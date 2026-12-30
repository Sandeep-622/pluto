import { useState } from "react";
import { webImageSchema, type WebImage } from "@pluto/shared/contract";
import { demo } from "@/demo/demo-variant";
import { AppText } from "@/ui";
import { ImageCard, ImageViewer, ViewSourceLink } from "./image-preview";
import { VisualGroup } from "./visual-group";

const unavailable = "This image could not be loaded. Open the source page to view it.";
const captionOf = (image: WebImage) => image.caption ?? `Web image from ${new URL(image.sourceUrl).hostname}`;
const sourceOf = (url: string | undefined) => (url ? { uri: demo?.imageUrl(url) ?? url } : null);

// The next address to try after `url` failed: the smaller preview once, then nothing.
const fallbackFor = (image: WebImage, url: string | undefined) => (url === image.url && image.thumbnailUrl !== image.url ? image.thumbnailUrl : undefined);

export function WebImages({ images, notice }: { images: WebImage[]; notice?: string }) {
  const [selected, setSelected] = useState<{ image: WebImage; url: string } | null>(null);
  const safeImages = images.flatMap((image) => webImageSchema.safeParse(image).data ?? []).slice(0, 3);
  if (!safeImages.length) return null;
  return (
    <VisualGroup
      title="Web images and flowcharts"
      note="Images and published flowcharts load from external websites, not your books. Check the source, date, patient population and usage rights; these visuals are not verified medical guidance or a personal treatment plan."
      notice={notice}
    >
      {safeImages.map((image, index) => <WebImageCard key={image.url} image={image} index={index} onOpen={(url) => setSelected({ image, url })} />)}
      {selected ? <WebImageViewer image={selected.image} initialUrl={selected.url} onClose={() => setSelected(null)} /> : null}
    </VisualGroup>
  );
}

function WebImageCard({ image, index, onOpen }: { image: WebImage; index: number; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState<string | undefined>(image.url);
  return (
    <ImageCard
      source={sourceOf(url)}
      unavailable={unavailable}
      caption={captionOf(image)}
      label={`Enlarge image ${index + 1}`}
      onError={() => setUrl(fallbackFor(image, url))}
      onOpen={() => url && onOpen(url)}
    >
      {url && url !== image.url ? <AppText variant="caption" tone="muted">Showing a smaller preview because the original could not be loaded.</AppText> : null}
      <ViewSourceLink url={image.sourceUrl} />
    </ImageCard>
  );
}

function WebImageViewer({ image, initialUrl, onClose }: { image: WebImage; initialUrl: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | undefined>(initialUrl);
  return (
    <ImageViewer source={sourceOf(url)} unavailable={unavailable} caption={captionOf(image)} onError={() => setUrl(fallbackFor(image, url))} onClose={onClose}>
      <ViewSourceLink url={image.sourceUrl} />
    </ImageViewer>
  );
}
