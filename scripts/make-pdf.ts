// Generates tests/fixtures/terms.pdf: a real, multi-page PDF with an extractable text
// layer, built by hand so the fixture is reproducible without a PDF library.
import { writeFileSync } from "node:fs";
import path from "node:path";

const PARAGRAPHS = [
  "Zipscoot Rental Agreement",
  "Last updated: April 2, 2026",
  "This Rental Agreement governs your use of Zipscoot electric scooters and the Zipscoot app. By starting a ride you agree to these terms.",
  "Your Zipscoot Pass will automatically renew every month and your card will be charged until you cancel in the app.",
  "Ride fees are non-refundable once a ride has started, even if you end it early.",
  "Zipscoot may change prices and fees at any time without prior notice by updating the app.",
  "Any dispute arising out of this agreement shall be resolved by binding arbitration, and you agree to bring claims only in your individual capacity.",
  "You agree to indemnify and hold harmless Zipscoot from any claim arising from your use of a scooter, including injury to third parties.",
  "In no event shall Zipscoot be liable for any indirect, incidental or consequential damages arising from a ride.",
  "We collect your precise location during every ride and for thirty minutes after it ends.",
  "We may suspend or terminate your account at any time without notice if we believe you have broken these terms.",
  "This agreement is governed by the laws of the State of New York. If any provision is held unenforceable, the remaining provisions shall remain in full force and effect.",
  "Questions about this Rental Agreement can be sent to legal@zipscoot.example.",
];

function wrap(text: string, width = 88): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if ((cur + " " + word).trim().length > width) {
      lines.push(cur);
      cur = word;
    } else cur = (cur + " " + word).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

const esc = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c);

// Lay out lines, 24 per page (forces a second page), with a blank line between paragraphs.
const lines = PARAGRAPHS.flatMap((p) => [...wrap(p), ""]);
const pages: string[][] = [];
for (let i = 0; i < lines.length; i += 24) pages.push(lines.slice(i, i + 24));

const objects: string[] = [];
// push() returns the new length, which is the 1-based PDF object number.
const add = (body: string) => objects.push(body);

const catalogId = add(""); // placeholder, filled in below
const pagesId = add("");
const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
const pageIds: number[] = [];
for (const pageLines of pages) {
  const ops = ["BT", "/F1 11 Tf", "14 TL", "56 780 Td"];
  for (const line of pageLines) ops.push(`(${esc(line)}) Tj`, "T*");
  ops.push("ET");
  const stream = ops.join("\n");
  const contentId = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  pageIds.push(
    add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    ),
  );
}
objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
objects[pagesId - 1] =
  `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

let pdf = "%PDF-1.4\n";
const offsets: number[] = [];
objects.forEach((body, i) => {
  offsets.push(Buffer.byteLength(pdf));
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
});
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info << /Title (Zipscoot Rental Agreement) >> >>\nstartxref\n${xref}\n%%EOF\n`;

const out = path.resolve(import.meta.dirname, "../tests/fixtures/terms.pdf");
writeFileSync(out, pdf, "latin1");
console.log(`wrote ${out} (${pages.length} pages)`);
