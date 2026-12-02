import type { ChatRequest } from "../../../src/lib/contract";

export type PatientPopulation = "pediatric" | "adult" | "mixed" | "unspecified";

function ambiguousPopulation(text: string): boolean {
  return /\b(?:not|except|excluding)\s+(?:(?:for|an?|the)\s+)*(?:children|child|kids?|bab(?:y|ies)|infants?|adults?|p[ae]ediatric\w*|\d+\s*[- ]?\s*(?:years?|months?|weeks?|days?|hours?)\s*[- ]?old)\b|\b\d+\s*(?:-|to|or)\s*\d+\s*[- ]?\s*(?:years?|months?|weeks?|days?|hours?)\b/i.test(text);
}

export function patientPopulation(text: string): PatientPopulation {
  // Negation and age ranges need interpretation; do not turn them into a hard age assumption.
  if (ambiguousPopulation(text)) return "unspecified";
  let pediatric = /\b(?:child(?:ren)?|kids?|bab(?:y|ies)|infants?|neonat(?:al|es?)|newborns?|toddlers?|adolescents?|p[ae]ediatric\w*)\b/i.test(text);
  let adult = /\b(?:adults?|elderly|geriatric\w*)\b/i.test(text);
  for (const match of text.matchAll(/\b(\d{1,3}(?:\.\d+)?)\s*[- ]?\s*(years?|yrs?|months?|weeks?|days?|hours?)\s*[- ]?\s*(?:old|of age)\b|\b(?:aged?|age of)\s*:?\s*(\d{1,3}(?:\.\d+)?)(?:\s*(years?|yrs?|months?|weeks?|days?|hours?))?\b/gi)) {
    const age = Number(match[1] ?? match[3]);
    const unit = (match[2] ?? match[4] ?? "years").toLowerCase();
    const years = unit.startsWith("month") ? age / 12 : unit.startsWith("week") ? age / 52
      : unit.startsWith("day") ? age / 365.25 : unit.startsWith("hour") ? age / (24 * 365.25) : age;
    if (years < 18) pediatric = true;
    else adult = true;
  }
  return pediatric && adult ? "mixed" : pediatric ? "pediatric" : adult ? "adult" : "unspecified";
}

function isFollowUp(question: string): boolean {
  const text = question.trim().replace(/^(?:(?:and|also|now|then)[,\s]+)+/i, "");
  return /^(?:what about|how about)\b|^for\s+(?:an?\s+)?\d/i.test(text)
    || /^(?:why|elaborate|expand|continue|go on|tell me more|explain more|(?:the )?(?:causes|symptoms|management|complications|prognosis|prevention))(?:\s+please)?[?.!]*$/i.test(text)
    || /^(?:explain|describe|summari[sz]e|elaborate on|expand on|tell me more about)\s+(?:it|that|this|those|these|(?:the )?(?:first|second|third|last|next) point)\b|^(?:what|why|how|which|can|could|does|do|is|are)\b[^?\n]{0,80}\b(?:it|that|this|those|these|they|them|its|their)\b|^(?:can|could) you (?:elaborate|expand|continue|explain further)\b/i.test(text);
}

export function conversationContext(request: ChatRequest) {
  const priorTurns = request.history.slice(-6).filter((message) => message.role === "user" || !message.includeWeb)
    .map((message) => ({ ...message, content: message.content.slice(0, message.role === "user" ? 2000 : 4000) }));
  const previousUsers: typeof priorTurns = [];
  if (isFollowUp(request.question)) {
    for (const message of priorTurns.filter((message) => message.role === "user").reverse()) {
      previousUsers.unshift(message);
      if (!isFollowUp(message.content)) break;
    }
  }
  const population = patientPopulation(request.question);
  const inheritedPopulation = [...previousUsers].reverse().map((message) => patientPopulation(message.content))
    .find((value) => value !== "unspecified") ?? "unspecified";
  return {
    priorTurns,
    population: population !== "unspecified" || ambiguousPopulation(request.question) ? population : inheritedPopulation,
    retrievalQuery: [...previousUsers.map((message) => message.content.slice(0, 1000)), request.question].join("\n")
  };
}
