/**
 * Cleaning helpers for text extracted from a PDF.
 * The goal is readable, natural narration text without dropping real content.
 */

/** Collapse whitespace, join lines broken mid-sentence, rebuild paragraphs. */
export function cleanPageText(raw: string): string {
  if (!raw) return "";

  // Normalise line endings and remove form feeds / control chars.
  let text = raw.replace(/\r\n?/g, "\n").replace(/\f/g, "\n");

  // Join hyphenated words split across a line break: "read-\ning" -> "reading".
  text = text.replace(/([A-Za-z])-\n([a-z])/g, "$1$2");

  const lines = text.split("\n").map((l) => l.trim());

  const paragraphs: string[] = [];
  let current = "";

  for (const line of lines) {
    if (!line) {
      if (current) {
        paragraphs.push(current);
        current = "";
      }
      continue;
    }
    // A line that ends with sentence-ending punctuation is a paragraph break
    // candidate only when the next line starts a new sentence; for simplicity,
    // treat blank lines as paragraph breaks and join the rest with spaces.
    // A line ending in . ! ? : followed by a capitalised next line is kept
    // joined here; the chunker later splits on sentence boundaries.
    current = current ? `${current} ${line}` : line;
  }
  if (current) paragraphs.push(current);

  // Collapse any remaining runs of whitespace.
  return paragraphs
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Remove lines that repeat on many pages (page headers / footers such as a
 * book title, author name or "Page 12"). Only removes a line when it appears
 * on at least half of the pages and on at least 3 pages, so real content is
 * never dropped from a short book. Page-number-only lines are always dropped.
 */
export function removeRepeatingLines(pages: string[]): string[] {
  if (pages.length < 3) return pages;

  // Normalise numbers so "My Book - Page 1" and "My Book - Page 2" count as
  // the same repeating footer line.
  const normalise = (line: string) => line.replace(/\d+/g, "#");

  const lineCounts = new Map<string, number>();
  for (const page of pages) {
    const seen = new Set<string>();
    for (const line of page.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // A line that is only a page number, e.g. "12" or "Page 12".
      if (/^(page\s+)?\d{1,4}$/i.test(trimmed)) {
        seen.add(`__pagenum__:${trimmed}`);
        continue;
      }
      if (trimmed.length < 60) seen.add(normalise(trimmed));
    }
    for (const key of seen) lineCounts.set(key, (lineCounts.get(key) ?? 0) + 1);
  }

  const threshold = Math.max(3, Math.ceil(pages.length / 2));
  const repeating = new Set<string>();
  for (const [line, count] of lineCounts) {
    if (count >= threshold) repeating.add(line);
  }
  if (repeating.size === 0) return pages;

  return pages.map((page) =>
    page
      .split("\n")
      .filter((line) => {
        const trimmed = line.trim();
        if (!trimmed) return true;
        if (/^(page\s+)?\d{1,4}$/i.test(trimmed)) return false;
        return !repeating.has(normalise(trimmed));
      })
      .join("\n")
  );
}

/**
 * Guess a chapter / section heading for a page. Looks at the first few
 * non-empty lines for a short line that looks like a heading: "Chapter 3",
 * "CHAPTER ONE", a numbered heading, or a short title-case line.
 */
export function detectHeading(cleanedText: string): string | undefined {
  const lines = cleanedText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);

  for (const line of lines) {
    if (/^(chapter|part|section)\s+(\d+|[IVXLCDM]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(line)) {
      return line.length <= 80 ? line : undefined;
    }
    if (/^(chapter|part|section)\b/i.test(line) && line.length <= 60) return line;
    if (/^\d+(\.\d+)*\s+[A-Z][\w'’\- ]{2,60}$/.test(line)) return line;
    // ALL-CAPS short line, likely a heading.
    if (/^[A-Z][A-Z0-9 '’&,\-:;()]{3,60}$/.test(line) && line.split(" ").length <= 8) {
      return line;
    }
  }
  return undefined;
}

/** Remove characters that read badly in TTS but keep normal punctuation. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}
