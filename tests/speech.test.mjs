import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCuesFromChunkText,
  buildFixedChunks,
  buildSpeechChunks,
  cleanTranscriptText,
  mergeAdjacentCues,
  splitTextForCues,
  transcriptQuality,
} from "../public/speech-utils.js";
import {
  buildTranscriptSummary,
  extractConceptBullets,
  extractTranscriptTakeaways,
  generateAutoMetadata,
  generateOptimalMetadata,
} from "../public/reach.js";

test("cleans Whisper noise, immediate loops, and repeated sentences", () => {
  const raw =
    "[Music] hello hello hello world. This is a test. This is a test. (applause)";
  assert.equal(cleanTranscriptText(raw), "hello world. This is a test.");
  assert.equal(
    cleanTranscriptText("we need to go we need to go we need to go we need to go"),
    "we need to go",
  );
  assert.equal(cleanTranscriptText(""), "");
  assert.equal(cleanTranscriptText("   "), "");
});

test("detects degenerate repetition loops while accepting normal speech", () => {
  assert.equal(transcriptQuality("you you you you you").degenerate, true);
  assert.equal(
    transcriptQuality(
      "we need to go we need to go we need to go we need to go",
    ).degenerate,
    true,
  );
  assert.equal(
    transcriptQuality(
      "Today we compare WebSockets and server sent events for realtime applications.",
    ).degenerate,
    false,
  );
  assert.equal(transcriptQuality("hi").degenerate, false);
});

test("builds silence-aware speech chunks within the max chunk duration", () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 12);
  for (let i = sr * 2; i < sr * 5; i++) {
    pcm[i] = 0.2 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  for (let i = sr * 7; i < sr * 11; i++) {
    pcm[i] = 0.2 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  // Nearby speech regions are packed into a single Whisper window (Whisper
  // pads every call to ~30 s), so short pauses do not create extra chunks.
  const chunks = buildSpeechChunks(pcm, sr);
  assert.equal(chunks.length, 1);
  assert.ok(chunks[0].startSec >= 1.7 && chunks[0].startSec <= 2.0);
  assert.ok(chunks[0].endSec >= 11.0 && chunks[0].endSec <= 11.3);
  for (const chunk of chunks) assert.ok(chunk.durationSec <= 28.01);

  const continuous = new Float32Array(sr * 40);
  for (let i = 0; i < continuous.length; i++) {
    continuous[i] = 0.15 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  const split = buildSpeechChunks(continuous, sr);
  assert.ok(split.length >= 2);
  for (const chunk of split) {
    assert.ok(chunk.durationSec <= 28.01, `duration=${chunk.durationSec}`);
  }
  assert.equal(buildSpeechChunks(new Float32Array(sr * 3), sr).length, 0);

  // A loud intro/SFX must not mask quieter speech for the rest of the video.
  const loudThenQuiet = new Float32Array(sr * 20);
  for (let i = 0; i < sr * 1.5; i++) {
    loudThenQuiet[i] = 0.9 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  for (let i = sr * 2; i < sr * 19; i++) {
    loudThenQuiet[i] = 0.02 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  const loudChunks = buildSpeechChunks(loudThenQuiet, sr);
  assert.ok(loudChunks.length >= 1, `chunks=${loudChunks.length}`);
  assert.ok(
    loudChunks[loudChunks.length - 1].endSec >= 18.5,
    `lastEnd=${loudChunks[loudChunks.length - 1].endSec}`,
  );

  const fixed = buildFixedChunks(new Float32Array(sr * 75), sr, 28);
  assert.equal(fixed.length, 3);
  assert.equal(fixed[0].startSec, 0);
  assert.equal(fixed[2].endSec, 75);
  for (const chunk of fixed) assert.ok(chunk.durationSec <= 28.01);
});

test("builds and merges chunk cues without overlaps or duplicate text", () => {
  const rawChunks = [
    { text: "Hello world", timestamp: [0, 1.5] },
    { text: "Second part", timestamp: [1.5, 3] },
  ];
  const cues = buildCuesFromChunkText(
    rawChunks,
    "Hello world Second part",
    10,
    13,
  );
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0].timestamp, [10, 11.5]);
  assert.deepEqual(cues[1].timestamp, [11.5, 13]);

  const merged = mergeAdjacentCues([
    { timestamp: [10, 11.5], text: "Hello world" },
    { timestamp: [11.5, 13], text: "Second part" },
    { timestamp: [12.8, 15], text: "Second part" },
    { timestamp: [12.9, 16], text: "Third part" },
  ]);
  assert.equal(merged.length, 3);
  assert.equal(merged[1].text, "Second part");
  assert.equal(merged[2].text, "Third part");
  assert.ok(merged[2].timestamp[0] >= merged[1].timestamp[1]);
  for (let i = 1; i < merged.length; i++) {
    assert.ok(merged[i].timestamp[0] >= merged[i - 1].timestamp[1]);
  }

  const fallback = buildCuesFromChunkText(
    [],
    "First sentence. Second sentence.",
    5,
    9,
  );
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].text, "First sentence.");
  assert.ok(fallback[1].timestamp[1] <= 9);
  assert.deepEqual(splitTextForCues("One two three four five", 2), [
    "One two",
    "three four",
    "five",
  ]);
});

test("summarizes a transcript extractively with focus terms and length limits", () => {
  const transcript =
    "Today we compare WebSockets and SSE for realtime applications. " +
    "WebSockets keep a persistent bidirectional connection so the server can push updates instantly. " +
    "SSE streams events over a single HTTP connection. " +
    "In this video we also cover polling. " +
    "WebSockets handle high frequency traffic with lower overhead. " +
    "Polling is simple but wastes requests. " +
    "Polling is simple but wastes requests.";
  const summary = buildTranscriptSummary(transcript, {
    maxSentences: 3,
    maxChars: 340,
    focusText: "WebSockets vs SSE",
  });
  assert.ok(summary.length > 40);
  assert.ok(summary.length <= 341);
  assert.match(summary, /WebSockets|SSE/);
  assert.match(summary, /[.!?…]$/);
  const sentenceCount = summary.split(/(?<=[.!?…])\s+/).filter(Boolean).length;
  assert.ok(sentenceCount <= 3);
  assert.doesNotMatch(summary, /(Polling is simple but wastes requests\.\s*){2,}/);

  const one = buildTranscriptSummary(transcript, { maxSentences: 1 });
  assert.equal(one.split(/(?<=[.!?…])\s+/).filter(Boolean).length, 1);

  const unpunctuated = Array.from(
    { length: 60 },
    (_, i) => `word${i}`,
  ).join(" ");
  const compact = buildTranscriptSummary(unpunctuated, {
    maxSentences: 2,
    maxChars: 140,
  });
  assert.ok(compact.length > 20 && compact.length <= 141);
  assert.equal(buildTranscriptSummary(""), "");
});

test("extracts transcript takeaways and generates summarized descriptions", () => {
  const transcript =
    "Redis caching speeds up reads. Redis cache invalidation prevents stale data. " +
    "Redis caching uses memory. Cache invalidation avoids stale responses. " +
    "Redis caching speeds up reads. Redis caching speeds up reads.";
  const takeaways = extractTranscriptTakeaways(transcript, {
    limit: 3,
    focusText: "Redis Caching",
  });
  assert.ok(takeaways.length >= 1 && takeaways.length <= 3);
  assert.ok(takeaways.every((t) => typeof t === "string" && t.length >= 4));
  assert.match(takeaways[0], /Redis|Cache/i);

  const opt = generateOptimalMetadata({
    title: "Redis Caching",
    caption: "",
    tags: [],
    categoryId: "28",
    contentKind: "video",
    transcriptText: transcript,
  });
  assert.match(opt.caption, /Key takeaways:/);
  assert.match(opt.caption, /Redis/i);
  assert.ok(opt.caption.length < 900);
  assert.doesNotMatch(
    opt.caption,
    /(Redis caching speeds up reads\.\s*){2,}/i,
  );

  const auto = generateAutoMetadata({
    fileName: "recording.mp4",
    transcriptText:
      "Today we compare WebSockets vs SSE vs Polling. " +
      "WebSockets keep a persistent connection while SSE streams events. " +
      "WebSockets keep a persistent connection while SSE streams events.",
  });
  assert.equal(auto.title, "WebSockets vs SSE vs Polling");
  assert.match(auto.caption, /Key takeaways:/);
  assert.doesNotMatch(
    auto.caption,
    /(WebSockets keep a persistent connection while SSE streams events\.\s*){2,}/i,
  );
});

test("packs separated short speech bursts into few chunks", () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 20);
  const bursts = [
    [sr * 2, sr * 3],
    [sr * 5, sr * 6],
    [sr * 8, sr * 9],
  ];
  for (const [s, e] of bursts) {
    for (let i = s; i < e; i++) {
      pcm[i] = 0.2 * Math.sin((2 * Math.PI * 300 * i) / sr);
    }
  }
  const chunks = buildSpeechChunks(pcm, sr);
  assert.ok(chunks.length <= 1, `chunks=${chunks.length}`);
  for (const chunk of chunks) assert.ok(chunk.durationSec <= 28.01);
});

test("buildTranscriptSummary filters scenario/meta sentences and keeps concept sentences", () => {
  const transcript =
    "Today we compare WebSockets and SSE for realtime applications. " +
    "WebSockets keep a persistent bidirectional connection so the server can push updates instantly. " +
    "SSE streams events over a single HTTP connection. " +
    "In this video we also cover polling. " +
    "Polling is simple but wastes requests.";
  const summary = buildTranscriptSummary(transcript, {
    maxSentences: 3,
    focusText: "WebSockets vs SSE",
  });
  assert.ok(!/Today we compare/.test(summary), summary);
  assert.ok(!/In this video/.test(summary), summary);
  assert.match(summary, /WebSockets keep/);
  assert.match(summary, /SSE streams/);
  assert.match(summary, /Polling is simple/);
  const sentenceCount = summary.split(/(?<=[.!?…])\s+/).filter(Boolean).length;
  assert.ok(sentenceCount <= 3, `sentenceCount=${sentenceCount}`);
});

test("extractConceptBullets states the topic, its explanation, and subtopics", () => {
  const transcript =
    "Today we compare WebSockets and SSE for realtime applications. " +
    "WebSockets keep a persistent bidirectional connection so the server can push updates instantly. " +
    "SSE streams events over a single HTTP connection. " +
    "In this video we also cover polling. " +
    "Polling is simple but wastes requests.";
  const bullets = extractConceptBullets(transcript, {
    limit: 4,
    focusText: "WebSockets vs SSE",
  });
  assert.ok(bullets.length >= 2 && bullets.length <= 4);
  assert.ok(bullets.some((b) => /^WebSockets:/.test(b)), bullets.join(" | "));
  assert.ok(bullets.some((b) => /^SSE:/.test(b)), bullets.join(" | "));
  assert.ok(bullets.some((b) => /^Polling:/.test(b)), bullets.join(" | "));
  assert.ok(!bullets.some((b) => /Today we compare/.test(b)));
  assert.ok(!bullets.some((b) => /In this video/.test(b)));

  const opt = generateOptimalMetadata({
    title: "WebSockets vs SSE",
    caption: "",
    tags: [],
    categoryId: "28",
    contentKind: "video",
    transcriptText: transcript,
  });
  assert.match(opt.caption, /Key takeaways:/);
  assert.match(opt.caption, /WebSockets: keep/);
  assert.match(opt.caption, /SSE: streams/);
  assert.match(opt.caption, /Polling: simple/);
  assert.ok(!/Today we compare/.test(opt.caption));
  assert.ok(!/In this video/.test(opt.caption));
});
