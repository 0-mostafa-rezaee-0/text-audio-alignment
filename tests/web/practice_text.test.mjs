// Cleaning pasted text and cutting it into sentences.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cleanText, lessonSentences, looksEnglish, speechParts, splitSentences, titleFrom } from "../../app/static/practice/text.mjs";

test("sentences are cut as in the Python package", () => {
  const cases = JSON.parse(readFileSync(new URL("../sentences.json", import.meta.url), "utf8"));
  for (const { text, sentences } of cases) assert.deepStrictEqual(splitSentences(text), sentences, text);
});

test("Markdown from an AI chat is not read aloud", () => {
  const pasted = [
    "## Tell me about yourself", "", "I'm a **data scientist** with *five years* of experience.", "",
    "- Built `pipelines` in Python", "- Led a [small team](https://example.com)", "1. First, I listen.", "---", "> It works * very * well.",
  ].join("\r\n");
  assert.deepStrictEqual(lessonSentences(pasted), [
    "Tell me about yourself", "I'm a data scientist with five years of experience.",
    "Built pipelines in Python", "Led a small team", "First, I listen.", "It works * very * well.",
  ]);
});

test("a line break inside a paragraph does not cut a sentence", () => {
  assert.deepStrictEqual(lessonSentences("This sentence goes on\nover two lines. Next one."), ["This sentence goes on over two lines.", "Next one."]);
});

test("snake_case, minus signs and years survive cleaning", () => {
  assert.strictEqual(cleanText("Use my_file_name in 2024. It was -5 degrees."), "Use my_file_name in 2024. It was -5 degrees.");
  assert.strictEqual(cleanText("2024 was good."), "2024 was good.");
});

test("a piece without words joins the sentence before it", () => {
  assert.deepStrictEqual(lessonSentences("Well done. !!! Go on."), ["Well done. !!!", "Go on."]);
  assert.deepStrictEqual(lessonSentences(" ... "), []);
});

test("a very long sentence is spoken in parts, and nothing is lost", () => {
  const long = `${"we planned the work, checked the numbers and wrote it down, ".repeat(12)}and then we stopped.`;
  const parts = speechParts(long);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 281), String(parts.map((p) => p.length)));
  assert.strictEqual(parts.join(" "), long);
  assert.strictEqual(speechParts("x".repeat(900)).join(""), "x".repeat(900));
  assert.deepStrictEqual(speechParts("Short one."), ["Short one."]);
});

test("titles and language check", () => {
  assert.strictEqual(titleFrom(["Thank you for having me."]), "Thank you for having me");
  assert.ok(titleFrom(["word ".repeat(40)]).length <= 61);
  assert.ok(looksEnglish("Hello there, café."));
  assert.ok(!looksEnglish("سلام، حال شما چطور است؟"));
});
