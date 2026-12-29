import sharp from "sharp";
import { figures, topics, type Topic } from "./content";

const escapeXml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

function drawing(topic: Topic, heading: string, colour: string): string {
  const boxes = topic.steps.slice(0, 4).map((step, index) => {
    const y = 130 + index * 135;
    const label = step.length > 46 ? `${step.slice(0, 45).trimEnd()}…` : step;
    const arrow = index < 3 ? `<path d="M450 ${y + 90}v32m-9-11 9 13 9-13" fill="none" stroke="${colour}" stroke-width="4"/>` : "";
    return `<rect x="90" y="${y}" width="720" height="88" rx="14" fill="#fff" stroke="${colour}" stroke-width="3"/>
      <text x="450" y="${y + 53}" text-anchor="middle" font-size="26" fill="#1c2430">${escapeXml(label)}</text>${arrow}`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="720" font-family="Helvetica, Arial, sans-serif">
    <rect width="900" height="720" fill="#f4f7fb"/>
    <text x="450" y="60" text-anchor="middle" font-size="34" font-weight="700" fill="${colour}">${escapeXml(topic.title)}</text>
    <text x="450" y="98" text-anchor="middle" font-size="20" fill="#5a6675">${escapeXml(heading)}</text>
    ${boxes}
    <text x="450" y="700" text-anchor="middle" font-size="18" fill="#5a6675">Generated for the Medeula demo. Not medical advice.</text>
  </svg>`;
}

export async function bookFigure(id: string, variant: "thumbnail" | "display"): Promise<Buffer | undefined> {
  const figure = figures.find((item) => item.id === id);
  if (!figure) return undefined;
  const image = sharp(Buffer.from(drawing(figure.topic, "Sample book figure", "#2f6bb0")));
  return (variant === "thumbnail" ? image.resize(450) : image).jpeg({ quality: 82 }).toBuffer();
}

export async function webImage(name: string): Promise<Buffer | undefined> {
  const match = /^([a-z-]+?)(-small)?\.png$/.exec(name);
  const topic = topics.find((item) => item.webImage && item.key === match?.[1]);
  if (!topic) return undefined;
  const image = sharp(Buffer.from(drawing(topic, "Sample web image", "#1f7a5a")));
  return (match?.[2] ? image.resize(450) : image).png().toBuffer();
}
