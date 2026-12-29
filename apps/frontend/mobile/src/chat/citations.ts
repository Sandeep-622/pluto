// Citation markers become link tokens before markdown parsing. Markdown then never reads them as reference links,
// and the renderer maps each token back to a chip, or to the original text when the section has no such source.
const marker = /\[([BW][1-9]\d*)\](?!\()/g;
const token = /\[([BW][1-9]\d*)\]\(cite:\1\)/g;
const tokenTarget = /^cite:([BW][1-9]\d*)$/;

export function markCitations(markdown: string): string {
  return markdown.replace(marker, (_match, id: string) => `[${id}](cite:${id})`);
}

// Code spans and code blocks must show the marker as written, so tokens are turned back into markers there.
export function unmarkCitations(text: string): string {
  return text.replace(token, "[$1]");
}

export function citationIdFromHref(href: string): string | undefined {
  return tokenTarget.exec(href)?.[1];
}
