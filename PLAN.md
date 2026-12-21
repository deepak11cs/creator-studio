# Plan - Fix Whisper transcript quality & transcript-based descriptions ✓ COMPLETED

## Root Causes Fixed
1. **Truncated transcript**: `analyzeVideoLocally` extracted only the first 90s of audio, and `runOnDeviceSpeechAI` capped input at 300s, so long videos were silently truncated.
2. **Repetition loops**: Whisper ran with default decoding and no anti-repetition controls, and long-form chunking used overlapping 30s/5s stride without cleaning repeated output.
3. **Generic descriptions**: `generateOptimalMetadata` used only the first 180 chars of raw transcript plus generic bullets.

## Implemented
- **Full-video audio**: `MAX_SPEECH_AUDIO_SECONDS = 1200` (20 min) used for audio extraction, worker input cap, and duration estimates.
- **Accurate local speech pipeline**:
  - `public/speech-utils.js`: transcript cleanup, quality/degeneracy detection, silence-aware speech chunking (max 28s), cue generation, and cue merging.
  - `public/ai-worker.js`: per-chunk Whisper inference with `no_repeat_ngram_size`, `repetition_penalty`, `do_sample: false`, capped `max_new_tokens`, per-chunk progress, and one stricter retry when degenerate repetition is detected.
  - `public/analyzer.js`: added `Whisper Small · English` (`Xenova/whisper-small.en`), made `base-en` the default, wired full-audio extraction, and sanitized/word-counted the returned transcript.
- **Intelligent transcript descriptions**:
  - `public/reach.js`: `buildTranscriptSummary()` extractive summarizer (focus-term + position + frequency scoring, length/sentence limits) and `extractTranscriptTakeaways()` key takeaways; used in `generateOptimalMetadata` when caption is empty; transcripts cleaned before metadata/tag extraction.
  - Fixed comparison-topic extraction at sentence punctuation boundaries.
- **UI**: default model is Base English, added Small English option, removed broken >90s warning toast, updated model hints to full 20 min audio.
- **Tests**: added `tests/speech.test.mjs`; updated stale expectations in `tests/app.test.mjs`.

## Verification
- `node --test tests/app.test.mjs tests/speech.test.mjs` — 32 tests passing.
- `node --check` on modified JS files passes.
- Biome error-level check clean on `ai-worker.js`, `analyzer.js`, `reach.js`, `speech-utils.js` (pre-existing app.js/test formatting diagnostics remain unrelated).
