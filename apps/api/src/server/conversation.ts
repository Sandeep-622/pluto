import type { ChatRequest } from "../../../../packages/shared/src/contract";

export type PatientPopulation = "pediatric" | "adult" | "mixed" | "unspecified";

// A guard for hard exclusions, not query planning or a clinical age definition.
export function explicitPopulation(text: string): PatientPopulation {
  if (/\b(?:not|except|excluding)\s+(?:(?:for|an?|the)\s+)*(?:children|child|kids?|bab(?:y|ies)|infants?|adults?|p[ae]ediatric\w*|\d+\s*[- ]?\s*(?:years?|months?|weeks?|days?|hours?)\s*[- ]?old)\b|\b\d+\s*(?:-|to|or)\s*\d+\s*[- ]?\s*(?:years?|months?|weeks?|days?|hours?)\b/i.test(text)) return "unspecified";
  let pediatric = /\b(?:child(?:ren)?|kids?|bab(?:y|ies)|infants?|neonat(?:al|es?)|newborns?|toddlers?|adolescents?|p[ae]ediatric\w*)\b/i.test(text);
  let adult = /\b(?:adults?|elderly|geriatric\w*)\b/i.test(text);
  for (const match of text.matchAll(/\b(\d{1,3}(?:\.\d+)?)\s*[- ]?\s*(years?|yrs?|months?|weeks?|days?|hours?)\s*[- ]?\s*(?:old|of age)\b|\b(?:aged?|age of)\s*:?\s*(\d{1,3}(?:\.\d+)?)(?:\s*(years?|yrs?|months?|weeks?|days?|hours?))?\b/gi)) {
    const age = Number(match[1] ?? match[3]);
    const unit = (match[2] ?? match[4] ?? "years").toLowerCase();
    const years = unit.startsWith("month") ? age / 12 : unit.startsWith("week") ? age / 52 : unit.startsWith("day") ? age / 365.25 : unit.startsWith("hour") ? age / (24 * 365.25) : age;
    if (years < 18) pediatric = true;
    else adult = true;
  }
  return pediatric && adult ? "mixed" : pediatric ? "pediatric" : adult ? "adult" : "unspecified";
}

export function conversationTurns(request: ChatRequest, includeCombined = false) {
  return request.history.slice(-6).filter((message) => message.role === "user" || !message.includeWeb || includeCombined)
    .map((message) => ({ ...message, content: message.content.slice(0, message.role === "user" ? 2000 : 4000) }));
}
