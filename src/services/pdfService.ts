import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { cleanForSpeech, cleanPageText, detectHeading, removeRepeatingLines } from "../utils/textCleaner";
import { chunkPages } from "../utils/textChunker";
import type { ExtractedBook, ExtractedPage } from "../types";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export class PdfError extends Error {
  code:
    | "invalid"
    | "password"
    | "no-text"
    | "too-large"
    | "unknown";

  constructor(
    message: string,
    code:
      | "invalid"
      | "password"
      | "no-text"
      | "too-large"
      | "unknown",
  ) {
    super(message);
    this.name = "PdfError";
    this.code = code;
  }
}

/** Roughly 200 MB guard — a browser tab cannot comfortably hold much more. */
const MAX_FILE_SIZE = 200 * 1024 * 1024;

export function makeBookId(file: File): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Extract text from a PDF entirely in the browser. The file is never
 * uploaded anywhere. Returns an ExtractedBook with cleaned pages, detected
 * headings and sentence-boundary chunks.
 */
export async function extractPdf(
  file: File,
  onProgress?: (page: number, total: number) => void,
): Promise<ExtractedBook> {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
    throw new PdfError(
      "That file does not look like a PDF. Please choose a PDF document.",
      "invalid",
    );
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new PdfError(
      "This PDF is too large to read in the browser (over 200 MB). Please try a smaller file.",
      "too-large",
    );
  }

  const buffer = await file.arrayBuffer();
  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: buffer });
    pdf = await loadingTask.promise;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/password/i.test(message)) {
      throw new PdfError(
        "This PDF is password-protected. Please remove the password and upload it again.",
        "password",
      );
    }
    throw new PdfError(
      "This file could not be read as a PDF. It may be damaged or in an unsupported format.",
      "invalid",
    );
  }

  const totalPages = pdf.numPages;
  const rawPages: string[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const items = (
      content.items as Array<Record<string, unknown>>
    ).filter(
      (item) => typeof item.str === "string" && Array.isArray(item.transform),
    ) as Array<{ str: string; transform: number[] }>;

    // Group items into lines by their y position, then rebuild the page
    // text top to bottom. A gap much larger than the usual line spacing
    // marks a paragraph break, which keeps headings and paragraphs apart.
    const lines: Array<{ y: number; text: string }> = [];
    for (const item of items) {
      const y = Math.round(item.transform[5]);
      const existing = lines.find((l) => Math.abs(l.y - y) <= 2);
      if (existing) {
        existing.text += (existing.text.endsWith(" ") ? "" : " ") + item.str;
      } else {
        lines.push({ y, text: item.str });
      }
    }
    lines.sort((a, b) => b.y - a.y);
    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i++) gaps.push(lines[i - 1].y - lines[i].y);
    // Typical line spacing is the most common gap (heading gaps and the
    // jump to a footer are larger, so the median would be inflated).
    const gapCounts = new Map<number, number>();
    for (const g of gaps) gapCounts.set(g, (gapCounts.get(g) ?? 0) + 1);
    let typicalGap = 16;
    let bestCount = 0;
    for (const [g, count] of gapCounts) {
      if (count > bestCount || (count === bestCount && g < typicalGap)) {
        typicalGap = g;
        bestCount = count;
      }
    }
    const paragraphGap = Math.max(1.7 * typicalGap, 24);

    let pageText = "";
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        const gap = lines[i - 1].y - lines[i].y;
        pageText += gap > paragraphGap ? "\n\n" : "\n";
      }
      pageText += lines[i].text;
    }
    rawPages.push(pageText);
    onProgress?.(pageNum, totalPages);
  }

  const totalChars = rawPages.join("").replace(/\s/g, "").length;
  if (totalChars < 50) {
    throw new PdfError(
      "This PDF has no text that can be read. It is probably a scanned copy made of images. " +
        "ReadAloud NG cannot read scanned PDFs yet — the pages need OCR (optical character recognition) " +
        "first. Please try a text-based PDF, or run the scanned PDF through an OCR tool and upload the result.",
      "no-text",
    );
  }

  const withoutRepeats = removeRepeatingLines(rawPages);
  const pages: ExtractedPage[] = withoutRepeats.map((raw, i) => {
    const cleaned = cleanPageText(raw);
    return {
      pageNumber: i + 1,
      rawText: raw,
      cleanedText: cleaned,
      heading: detectHeading(cleaned),
    };
  });

  // Carry the last seen heading forward so every chunk knows its chapter.
  let lastHeading: string | undefined;
  const pagesWithChapters = pages.map((p) => {
    if (p.heading) lastHeading = p.heading;
    return { ...p, heading: lastHeading };
  });

  const chunks = chunkPages(
    pagesWithChapters
      .filter((p) => p.cleanedText.trim().length > 0)
      .map((p) => ({
        text: cleanForSpeech(p.cleanedText),
        startPage: p.pageNumber,
        endPage: p.pageNumber,
        chapter: p.heading,
      })),
  );

  const title =
    file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() ||
    "Untitled book";

  return {
    title,
    fileName: file.name,
    fileSize: file.size,
    bookId: makeBookId(file),
    totalPages,
    pages,
    chunks,
    totalChars: chunks.reduce((sum, c) => sum + c.text.length, 0),
  };
}
