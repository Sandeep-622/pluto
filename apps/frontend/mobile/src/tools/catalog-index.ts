import type { Specialty, Tool, ToolKind } from "@pluto/shared/calculators/types";

export type ToolFilter = { kind?: ToolKind; specialty?: Specialty };
export type Department = { id: string; name: Specialty };
export type DepartmentCount = Department & { count: number };
export type TextPart = { text: string; match: boolean };

export type Catalog = {
  find: (id: string) => Tool | undefined;
  // Tools in the web's A–Z order.
  list: (filter?: ToolFilter) => Tool[];
  count: (filter?: ToolFilter) => number;
  // Every word must appear in the tool's name, purpose, keywords or specialty. Name matches come first.
  search: (query: string, filter?: ToolFilter) => Tool[];
  // Departments with at least one matching tool, in the registry's order.
  departments: (kind?: ToolKind) => DepartmentCount[];
  // Departments whose name or aliases ("heart", "kids") start with every typed word.
  searchDepartments: (query: string, kind?: ToolKind) => DepartmentCount[];
};

export type Registry = {
  TOOLS: Tool[];
  SPECIALTIES: readonly Department[];
  searchSpecialties: (query: string) => readonly Department[];
};

type Entry = { tool: Tool; name: string; text: string };

const nonAscii = /[^\x00-\x7f]/;
const alphabet = " _-–,;:!?.'’\"()[]{}@*/\\&#%`^+±<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";

// Unicode normalisation is slow on Hermes, and most tool text does not need it.
export function normalizeText(text: string): string {
  const lower = text.toLowerCase();
  return nonAscii.test(lower) ? lower.normalize("NFKD").replace(/[\u0300-\u036f]/g, "") : lower;
}

// localeCompare is too slow on Hermes for thousands of names, so names are ordered by these keys instead.
function sortKey(normalizedName: string): string {
  let key = "";
  for (const char of normalizedName) {
    const position = alphabet.indexOf(char);
    key += String.fromCharCode(33 + (position < 0 ? alphabet.length : position));
  }
  return key;
}

// The same words the web's searchTools looks through.
function searchableText(tool: Tool): string {
  const acronyms = (tool.name.match(/\(([^)]+)\)/g) ?? []).join(" ");
  const kindWords = tool.kind === "score" ? "score criteria rule" : "calculator formula calc";
  return normalizeText([tool.name, tool.purpose, tool.keywords.join(" "), acronyms, tool.specialty, kindWords].join(" "));
}

function wordsOf(query: string): string[] {
  return normalizeText(query).split(/\s+/).filter(Boolean);
}

export function createCatalog(registry: Registry): Catalog {
  // Many departments share a tool, so most names repeat.
  const names = new Map<string, { name: string; key: string }>();
  const nameOf = (label: string) => {
    let known = names.get(label);
    if (!known) {
      const name = normalizeText(label);
      names.set(label, (known = { name, key: sortKey(name) }));
    }
    return known;
  };
  const entries: Entry[] = registry.TOOLS.map((tool, index) => ({ tool, index, text: searchableText(tool), ...nameOf(tool.name) })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.index - b.index));

  const byId = new Map(registry.TOOLS.map((tool) => [tool.id, tool]));
  const counts = new Map<string, number>();
  const countKey = ({ kind, specialty }: ToolFilter) => `${kind ?? ""}|${specialty ?? ""}`;
  for (const { kind, specialty } of registry.TOOLS) {
    for (const filter of [{}, { kind }, { specialty }, { kind, specialty }]) {
      const key = countKey(filter);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  const matches = (tool: Tool, { kind, specialty }: ToolFilter) => (!kind || tool.kind === kind) && (!specialty || tool.specialty === specialty);
  const count = (filter: ToolFilter = {}) => counts.get(countKey(filter)) ?? 0;
  const list = (filter: ToolFilter = {}) => entries.filter((entry) => matches(entry.tool, filter)).map((entry) => entry.tool);
  const withCounts = (departments: readonly Department[], kind?: ToolKind) =>
    departments.map(({ id, name }) => ({ id, name, count: count({ kind, specialty: name }) })).filter((department) => department.count > 0);

  return {
    find: (id) => byId.get(id),
    list,
    count,
    search(query, filter = {}) {
      const words = wordsOf(query);
      if (!words.length) return list(filter);
      const inName: Tool[] = [];
      const elsewhere: Tool[] = [];
      for (const { tool, name, text } of entries) {
        if (!matches(tool, filter) || !words.every((word) => text.includes(word))) continue;
        (words.every((word) => name.includes(word)) ? inName : elsewhere).push(tool);
      }
      return inName.concat(elsewhere);
    },
    departments: (kind) => withCounts(registry.SPECIALTIES, kind),
    searchDepartments: (query, kind) => withCounts(registry.searchSpecialties(query), kind)
  };
}

// Splits a label into matched and unmatched pieces for highlighting.
export function matchParts(label: string, query: string): TextPart[] {
  const words = wordsOf(query);
  const text = normalizeText(label);
  // Normalising can change the length, and then positions no longer line up.
  if (!words.length || text.length !== label.length) return [{ text: label, match: false }];
  const marked = new Array<boolean>(label.length).fill(false);
  for (const word of words) {
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) marked.fill(true, at, at + word.length);
  }
  const parts: TextPart[] = [];
  for (let start = 0; start < label.length; ) {
    let end = start + 1;
    while (end < label.length && marked[end] === marked[start]) end += 1;
    parts.push({ text: label.slice(start, end), match: marked[start] });
    start = end;
  }
  return parts;
}
