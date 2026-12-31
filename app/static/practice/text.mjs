// Text preparation: clean what was pasted, cut it into sentences, and cut a
// very long sentence into parts the voice model can say. Pure functions.

// Sentence rules are the same as in src/textalign/text.py; both are tested
// against tests/sentences.json.
const END = ".!?؟۔।…";
const CLOSERS = "\"'”’)]}»";
const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc",
  "e.g", "i.e", "no", "fig", "inc", "ltd", "co", "u.s", "u.k",
]);

const inClass = (chars) => chars.replace(/[\]\\^-]/g, "\\$&");
const SENTENCE_END = new RegExp(`[${inClass(END)}]+[${inClass(CLOSERS)}]*(?=\\s|$)`, "g");

// 12,000 characters are about 13 minutes of speech, or 38 MB of sound. That
// stays under the 50 MB that one audio file may have.
export const MAX_VOICE_CHARS = 12000;
export const MAX_RECORDING_CHARS = 40000;
export const MAX_SENTENCES = 600;

// Text copied from an AI chat is usually Markdown. Drop the marks that would
// be read aloud, and make every heading and list item a paragraph of its own.
export function cleanText(raw) {
  const lines = String(raw).replace(/\r\n?/g, "\n").split("\n").map((line) => {
    let s = line.trim();
    if (/^([-*_])(\s*\1){2,}$/.test(s) || /^```/.test(s)) return "";
    s = s.replace(/^>\s?/, "");
    const item = /^(#{1,6}|[-*+•–]|\d{1,3}[.)])\s+/.exec(s);
    if (item) s = s.slice(item[0].length);
    s = s
      .replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, "$1")
      .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
      .replace(/(^|[\s(])[*_](?=\S)([^*_]+?)(?<=\S)[*_](?=$|[\s).,;:!?])/g, "$1$2")
      .replace(/`([^`]*)`/g, "$1")
      .trim();
    return item ? `\n${s}\n` : s;
  });
  return lines.join("\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

// The sentences of `text`, in order, with inner line breaks turned into spaces.
export function splitSentences(text) {
  const cuts = new Set([text.length]);
  for (const m of text.matchAll(SENTENCE_END)) {
    const wordStart = Math.max(text.lastIndexOf(" ", m.index - 1), text.lastIndexOf("\n", m.index - 1)) + 1;
    const before = text.slice(m.index === 0 ? 0 : wordStart, m.index).toLowerCase().replace(/^["'(“‘]+|["'(“‘]+$/g, "");
    if (m[0] === "." && (ABBREVIATIONS.has(before) || /^[a-z]$/.test(before))) continue;
    cuts.add(m.index + m[0].length);
  }
  for (const m of text.matchAll(/\n\s*\n/g)) cuts.add(m.index);
  const out = [];
  let pos = 0;
  for (const cut of [...cuts].sort((a, b) => a - b)) {
    const s = text.slice(pos, cut).replace(/\s+/g, " ").trim();
    if (s) out.push(s);
    pos = cut;
  }
  return out;
}

// Sentences ready for a lesson: something with no letter or digit (a stray
// quote mark, say) cannot be spoken, so it joins the sentence before it.
export function lessonSentences(raw) {
  const out = [];
  for (const s of splitSentences(cleanText(raw))) {
    if (/[\p{L}\p{N}]/u.test(s)) out.push(s);
    else if (out.length) out[out.length - 1] += ` ${s}`;
  }
  return out;
}

// The voice model silently drops everything after about 510 phonemes, so a
// long sentence is spoken in parts, cut at a comma where possible.
export function speechParts(sentence, max = 280) {
  const parts = [];
  let rest = sentence.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    let cut = -1;
    for (const m of head.matchAll(/[,;:،؛—–]\s/g)) if (m.index > max / 3) cut = m.index + 1;
    if (cut < 0) cut = head.lastIndexOf(" ");
    if (cut <= 0) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function titleFrom(sentences) {
  const first = (sentences[0] || "Untitled").replace(/[.!?…]+$/, "");
  return first.length <= 60 ? first : `${first.slice(0, 60).replace(/\s+\S*$/, "")}…`;
}

// Text direction, so Persian and Arabic sentences read right to left.
export const dirOf = (text) => (/[\u0590-\u08ff]/.test(text) ? "rtl" : "ltr");

// The built-in natural voice only speaks English.
export const looksEnglish = (text) => {
  const letters = text.match(/\p{L}/gu) || [];
  const latin = letters.filter((c) => /[A-Za-zÀ-ɏ]/.test(c)).length;
  return letters.length > 0 && latin / letters.length > 0.9;
};
