import { readFileSync } from "node:fs";
import path from "node:path";
import { Window } from "happy-dom";

export const FIXTURES = path.resolve(import.meta.dirname, "../fixtures");

export function fixture(name: string): string {
  return readFileSync(path.join(FIXTURES, name), "utf8");
}

/** Parses a fixture into a happy-dom Document at a realistic URL. */
export function fixtureDoc(name: string, url = `https://shop.example/${name}`): Document {
  const window = new Window({ url });
  window.document.write(fixture(name));
  return window.document as unknown as Document;
}

export function domParser(): DOMParser {
  return new new Window().DOMParser() as unknown as DOMParser;
}

/** A fixture's extracted text, as the extension would read it. */
export async function fixtureText(name: string): Promise<string> {
  const { extractFromDocument } = await import("../../src/core/extract");
  return extractFromDocument(fixtureDoc(name)).text;
}
