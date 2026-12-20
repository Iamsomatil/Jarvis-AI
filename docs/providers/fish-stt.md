---
agent:
  instructions: Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown.
  endpoint: https://docs.fish.audio/.well-known/search?q={query}
  method: GET
  documentation: https://developers.cloudflare.com/ai-search/how-to/search-for-agents/
---

> ## Documentation Index
> Fetch the complete documentation index at: https://docs.fish.audio/llms.txt
> Use this file to discover all available pages before exploring further.

# Speech to Text API

> Transcribe audio with transcribe-2-pro, the recommended speech-to-text model, or transcribe-1-pro: request and response fields, speaker turns, text format, verbatim, key terms, limits, formats, and errors

> [!WARNING]
>
> This BETA endpoint transcribes one audio file per request. Send the audio as
> `multipart/form-data` (a file upload) or `application/msgpack`. Base64-encoded
> audio in a JSON body is not supported: such a request returns 400
> `invalid_audio`.

## Select a model

Send `POST https://api.fish.audio/v1/asr` with `Authorization: Bearer <API_KEY>` and a **`model` HTTP header** that selects the model. The request is synchronous: the response arrives when the whole file has been transcribed.

| Header value | Use it for |
| - | - |
| `transcribe-2-pro` | Recommended. Recordings up to 60 minutes, with the same speaker markers, speaker turns, and cues as `transcribe-1-pro`. Adds `text_format`, `verbatim`, and `keyterms`, and uses your `language` hint. |
| `transcribe-1-pro` | The previous Pro model. Recordings up to 60 minutes, including multi-speaker conversations: speaker markers and speaker turns, with emotion and vocal-event cues preserved. |
| `transcribe-1` | Deprecated, retiring on December 31, 2026. General transcription of short recordings. Used when the `model` header is missing or not an exact match. |

`transcribe-1-pro` and `transcribe-2-pro` are the Pro models. Send `model: transcribe-2-pro` (or `model: transcribe-1-pro`) with every request, written exactly, in lowercase. If the header is missing, or its value is not an exact match (for example `Transcribe-1-Pro`, `transcribe-2pro`, or `transcribe-2`), the request is served and billed as `transcribe-1`, and no error is returned; `text_format`, `verbatim`, and `keyterms` are then ignored. If you expected a Pro model but the transcript has no speaker markers and you did not send `diarize=false`, check the header. This applies to the API playground on this page too: set its `model` header to the model you want.

The model belongs in the header for both multipart and MessagePack requests; a `model` field in the request body is ignored. See [Limits](#limits) for recording length and request size.

To link the request to your own distributed trace, also send a W3C `traceparent` header. See [Tracing & Performance Analysis](https://docs.fish.audio/api-reference/observability.md).

## Request fields

Multipart and MessagePack bodies use the same field names. Multipart values are text; MessagePack values are typed.

| Field | Required | Default | Description |
| - | - | - | - |
| `audio` | Yes | — | Exactly one audio file per request: a file upload for multipart, or binary bytes for MessagePack. The format is detected from the file contents, not the file name. See [Supported audio formats](#supported-audio-formats). |
| `language` | No | Unset | Optional language hint, such as `en`, `zh`, or `ja`. With `transcribe-1-pro`, send a lowercase ISO 639-1 code; the language is detected automatically either way. `transcribe-2-pro` passes the hint to the model and also takes ISO 639-3 codes, English names, and locales. An empty multipart value counts as unset. See [Language](#language). |
| `ignore_timestamps` | No | `true` | Default `true` (no timestamps). Set to `false` to get word-level `segments` and `speaker_turns`. Timestamps add processing time. |
| `tag_audio_events` | No | `true` | `true`: bracketed emotion and vocal-event cues such as `[laughter]` or `[高兴]` stay in `text` and in `speaker_turns`. `false`: the cues are removed. Timestamps, `duration`, and billing do not change. |
| `diarize` | No | `auto` | `auto` or `true`: return `speaker_turns` when timestamps are requested. `false`: omit `speaker_turns` and the speaker markers in `text`; the rest of the transcript does not change. |
| `num_speakers` | No | Unset | The expected number of speakers, an integer of 1 or more. Cannot be combined with `min_speakers` or `max_speakers`. |
| `min_speakers`, `max_speakers` | No | Unset | Lower and upper bounds on the number of speakers, integers of 1 or more. `min_speakers` must not exceed `max_speakers`. |
| `text_format` | No | `written` | `transcribe-2-pro` only. `written`: numbers, dates, times, and amounts in digits and symbols, such as `3:30` or `20%`. `spoken`: in words, as they were said, such as `twenty-five dollars`. See [Text format](#text-format). |
| `verbatim` | No | `true` | `transcribe-2-pro` only. `true`: filler words, stutters, repetitions, and false starts stay in the transcript. `false`: filler sounds, stutters, accidental repetitions, and short false starts are left out; nothing is reworded. See [Verbatim](#verbatim). |
| `keyterms` | No | Unset | `transcribe-2-pro` only. Up to 128 words or short phrases, such as names and product terms, for the transcript to spell as you list them. In multipart forms, repeat the field once per term. See [Key terms](#key-terms). |

In multipart forms, send `true` or `false` for `ignore_timestamps`. Any value other than `true` (case-insensitive), including `1` or an empty value, is read as `false` and turns timestamps on. In MessagePack, send a boolean; a string or `nil` returns 400.

Speaker-count hints are applied on a best-effort basis: they guide speaker identification on longer recordings and may have no effect on short ones. They cannot be sent with `diarize=false`.

`tag_audio_events`, `diarize`, the speaker-count hints, `text_format`, `verbatim`, and `keyterms` are validated strictly:

* In multipart forms, `tag_audio_events` and `verbatim` take `true` or `false`, `diarize` takes `auto`, `true`, or `false`, and `text_format` takes `written` or `spoken`, in any letter case. Speaker counts take digits only. Send each of these fields at most once. `keyterms` is the exception: send it once per term.
* In MessagePack, send `tag_audio_events` and `verbatim` as booleans, `diarize` as a boolean or one of the lowercase strings `auto`, `true`, or `false`, `text_format` as the string `written` or `spoken`, speaker counts as integers, not floats or strings, and `keyterms` as an array of strings. `nil` means the default; for `keyterms`, `nil` and an empty array mean no key terms.
* Any other value, a repeated multipart field, or a conflicting combination returns 400 with code `invalid_parameter`. So does a key term that breaks the [key term rules](#key-terms).

`text_format`, `verbatim`, and `keyterms` apply to `transcribe-2-pro` only. `transcribe-1-pro` ignores them.

**If you use `transcribe-1`:** send `audio`, `language`, and `ignore_timestamps`. The other fields apply to the Pro models; send them only with `model: transcribe-1-pro` or `model: transcribe-2-pro`.

### Examples

```bash theme={null}
curl --request POST https://api.fish.audio/v1/asr \
  --header "Authorization: Bearer $FISH_API_KEY" \
  --header "model: transcribe-2-pro" \
  --form audio=@conversation.wav \
  --form ignore_timestamps=false
```

This request returns word-level `segments` and `speaker_turns`. For a two-person interview, you can add a speaker-count hint, and remove emotion and vocal-event cues from the transcript:

```bash theme={null}
curl --request POST https://api.fish.audio/v1/asr \
  --header "Authorization: Bearer $FISH_API_KEY" \
  --header "model: transcribe-2-pro" \
  --form audio=@interview.mp3 \
  --form ignore_timestamps=false \
  --form num_speakers=2 \
  --form tag_audio_events=false
```

With `transcribe-2-pro`, you can also send a language hint and list key terms, one `keyterms` field per term:

```bash theme={null}
curl --request POST https://api.fish.audio/v1/asr \
  --header "Authorization: Bearer $FISH_API_KEY" \
  --header "model: transcribe-2-pro" \
  --form audio=@earnings-call.mp3 \
  --form language=en \
  --form-string keyterms=Kubernetes \
  --form-string "keyterms=Fish Audio"
```

`--form-string` sends each term as plain text, even one that starts with `@`, which `--form` would read as a file to upload.

Let your HTTP client set the multipart `Content-Type` and boundary. For MessagePack, set `Content-Type: application/msgpack` and encode `audio` as binary bytes. See the [Speech to Text guide](https://docs.fish.audio/features/speech-to-text.md#direct-api-messagepack) for an example.

### Text format

With `transcribe-2-pro`, `text_format` changes how the model writes numbers, dates, times, and amounts, for the whole recording. `written` (the default) writes them in digits and symbols, such as `3:30` or `20%`; in Chinese transcripts, numbers are usually Arabic digits. `spoken` writes them in words, as they were said, such as `twenty-five dollars`. `spoken` is not always followed when the request also has `keyterms`: numbers, dates, and amounts can then come back in digits and symbols, as with `written`. If you need spoken numbers, send the request without key terms.

### Verbatim

With `transcribe-2-pro`, `verbatim` controls filler words and disfluencies, for the whole recording. `true` (the default) keeps filler words, stutters, repetitions, and false starts. `false` leaves out filler sounds, stutters, accidental repetitions, and short false starts. It only removes words, and never rewords or replaces them: meaningful words stay, and so does a short reply such as `Mm-hmm`. The model decides what counts as a filler or a false start, so it can occasionally leave one in or remove a short word that was meant.

### Key terms

With `transcribe-2-pro`, send `keyterms` to list words or short phrases that may be spoken in the recording, such as names, products, and technical terms, so the transcript spells them as you list them. List only terms that are likely to occur: a listed term that is never said can occasionally appear in the transcript. Key terms have been tested on short Chinese, Japanese, and English clips.

* **Encoding:** in multipart forms, repeat the `keyterms` field once per term. In MessagePack, send an array of strings.
* **Count:** at most 128 terms per request, repeated terms included.
* **Length:** each term at most 50 characters and 8 words, counted after leading and trailing whitespace is removed and each run of whitespace inside it is read as one space. Words are separated by spaces, so a Chinese or Japanese term without spaces is one word. An empty term is refused.
* **Characters:** a term cannot contain an ASCII comma (`,`), any of `\ < > [ ] { }`, or control and invisible formatting characters, such as tabs, line breaks, or zero-width spaces. The zero-width non-joiner and joiner (U+200C, U+200D) and full-width punctuation such as `，` and `、` are accepted.
* **Reserved starts:** a term cannot start with `style:`, `format:`, `verbatim:`, `tags:`, `language hint:`, or `glossary:`, in any letter case.
* **Duplicates:** a term listed twice is used once. Two terms that differ only in letter case or character width, such as `ABC` and `ＡＢＣ`, are refused.
* **Total size:** all the terms together must fit in the model's limit of 1024 tokens. Long Chinese or Japanese terms reach it well before 128 terms, at about 32 to 37 terms of 32 characters each, and so can a few long terms in rare scripts. The error message then says the terms are too long in total for the 1024-token limit and gives the list's token count; send fewer or shorter terms.

A term that breaks a rule returns 400 with code `invalid_parameter`. The `message` names the rule and the term's position in the request, such as `keyterms[3]`, counted from 0, but never the term itself. Key terms do not change the price. With key terms, `text_format=spoken` is not always followed; see [Text format](#text-format).

## Read the response

A successful response (HTTP 200) is a JSON object:

| Field | Description |
| - | - |
| `text` | The full transcript, with inline speaker markers such as `<\|speaker:0\|>` (none with `diarize=false`) and, unless `tag_audio_events=false`, bracketed emotion and vocal-event cues such as `[高兴]` (happy) or `[laughter]`. See [Multi-speaker response format](#multi-speaker-response-format). |
| `duration` | Length of the audio in seconds, including silence. |
| `segments` | Word-level timestamps: an array of `{ "text", "start", "end" }`, with times in seconds. Empty (`[]`) when `ignore_timestamps=true` (the default), when no speech was found, or when timing is temporarily unavailable. See [Segments](#segments). |
| `speaker_turns` | The transcript as timed speaker turns. Returned when `ignore_timestamps=false` and `diarize` is not `false`; otherwise absent. See [Speaker turns](#speaker-turns). |
| `language` | The detected language's English name, such as `English` or `Chinese`. With `transcribe-2-pro`, the language of your `language` hint when the model recognizes it and the transcript agrees with it. Omitted when it cannot be determined. Intended for display. |
| `language_code` | Two-letter ISO 639-1 code for the language, such as `en`. Omitted when unknown. If the language cannot be determined and you sent a `language` hint, this reports your hint. With `transcribe-2-pro`, it reports the language of a hint the model recognizes, such as `pt` for `pt-BR`, when the transcript agrees with it. See [Language](#language). |
| `request_id` | A unique ID for this request, also present in Pro model error bodies and in the `x-request-id` response header. Platform and network-edge errors do not carry it. Include it when you contact support. |

A field that is not returned is absent from the JSON, never `null`. Do not depend on the order of keys in the JSON.

**If you use `transcribe-1`:** rely on `text`, `duration`, `segments`, `language`, and `language_code`. Speaker markers, `speaker_turns`, and `request_id` are features of the Pro models.

> [!NOTE]
>
> The SDKs select the model through the `model` header. In Python, pass
> `model="transcribe-2-pro"` to `asr.transcribe()` (`fish-audio-sdk` 1.5.0
> or later; on earlier versions, pass
> `request_options=RequestOptions(additional_headers={"model": "transcribe-2-pro"})`).
> In JavaScript, pass `model: "transcribe-2-pro"` in the request to
> `speechToText.convert()` (`fish-audio` 0.2.0 or later; on 0.1.0, pass
> `{ headers: { model: "transcribe-2-pro" } }` as the second argument). In Go,
> set `Model: fishaudio.ASRModelTranscribe2Pro` in `TranscribeParams`
> (`fish-audio-go` 1.3.0 or later). Select `transcribe-1-pro` the same way. `fish-audio-sdk` 1.9.0 or later and
> `fish-audio` 0.6.0 or later also send `tag_audio_events`, `diarize`, the
> speaker-count hints, `text_format`, `verbatim`, and `keyterms`, under the
> same names, and `fish-audio-go` 1.4.0 or later sends them from
> `TranscribeParams.Pro` (`ASRProOptions`); with earlier versions, call the API
> directly, as in the examples above. The Python SDK returns the fields listed above (`fish-audio-sdk` 1.4.0
> or later; earlier versions keep only `text`, `duration`, and `segments`). The
> JavaScript SDK returns the whole response body; its `STTResponse` type
> declares `text`, `duration`, `segments`, `request_id` (0.4.0 or later), and
> `speaker_turns` (0.6.0 or later).

### Multi-speaker response format

The Pro models mark speaker changes **inside the `text` string** with `<|speaker:N|>` markers. The label `N` identifies the speaker for the text that follows, up to the next marker. A repeated label means that speaker is speaking again.

* Markers usually have a space on each side (`<|speaker:0|> 你好。 <|speaker:1|> ...`). Do not depend on exact spacing.
* Any text before the first marker belongs to the first turn.
* Unless you send `diarize=false`, which removes the markers, a transcript with no marker comes from a single speaker; treat it as speaker 0.
* Labels identify speakers within one response only. They are not names, and the same label in two requests is not the same person. Send a whole conversation as one file.

This illustrative response has two speakers and three turns. With `ignore_timestamps=true` (the default), timestamps are skipped and `speaker_turns` is absent:

```json theme={null}
{
  "text": "<|speaker:0|> 你好。 <|speaker:1|> [高兴]很开心认识你。 <|speaker:0|> 我也是。",
  "duration": 6.4,
  "segments": [],
  "language_code": "zh",
  "language": "Chinese",
  "request_id": "5f0c7e2a-9b1d-4c3e-8f6a-2d4b7c9e1a03"
}
```

Read this as speaker 0 saying `你好。`, speaker 1 saying `[高兴]很开心认识你。`, and speaker 0 saying `我也是。`. The `[高兴]` cue describes the delivery of speaker 1's speech. There is no separate emotion field; the cues are part of the text.

### Speaker turns

With `ignore_timestamps=false`, the Pro models also return the turns as a structured `speaker_turns` array, unless you send `diarize=false`. When you request timestamps, prefer `speaker_turns` over parsing `text`.

* `speaker_turns` lists the turns in the order they occur, and is `[]` when no speech was found. Each turn is `{ "speaker": "speaker:N", "text": "...", "start": <seconds>, "end": <seconds> }`.
* `speaker` is the string `speaker:N`, where `N` matches the `<|speaker:N|>` marker in `text`. Like the markers, labels identify speakers within one response only.
* `text` is that turn's speech without speaker markers. It keeps emotion and vocal-event cues unless `tag_audio_events=false`.
* `start` and `end` come from the word timestamps. If word timing is unavailable (`segments` is empty), turn times are approximate and can cover the whole recording.
* Consecutive turns can have the same speaker. Do not assume turns are contiguous or non-overlapping.

This illustrative response is the same conversation with `ignore_timestamps=false`:

```json theme={null}
{
  "text": "<|speaker:0|> 你好。 <|speaker:1|> [高兴]很开心认识你。 <|speaker:0|> 我也是。",
  "duration": 6.4,
  "segments": [
    { "text": "你", "start": 0.24, "end": 0.52 },
    { "text": "好", "start": 0.52, "end": 0.8 },
    { "text": "很", "start": 1.6, "end": 1.84 },
    { "text": "开", "start": 1.84, "end": 2.1 },
    { "text": "心", "start": 2.1, "end": 2.36 },
    { "text": "认", "start": 2.36, "end": 2.7 },
    { "text": "识", "start": 2.7, "end": 2.98 },
    { "text": "你", "start": 2.98, "end": 3.3 },
    { "text": "我", "start": 4.5, "end": 4.78 },
    { "text": "也", "start": 4.78, "end": 5.02 },
    { "text": "是", "start": 5.02, "end": 5.4 }
  ],
  "speaker_turns": [
    { "speaker": "speaker:0", "text": "你好。", "start": 0.24, "end": 0.8 },
    {
      "speaker": "speaker:1",
      "text": "[高兴]很开心认识你。",
      "start": 1.6,
      "end": 3.3
    },
    { "speaker": "speaker:0", "text": "我也是。", "start": 4.5, "end": 5.4 }
  ],
  "language_code": "zh",
  "language": "Chinese",
  "request_id": "5f0c7e2a-9b1d-4c3e-8f6a-2d4b7c9e1a03"
}
```

See the [Speech to Text guide](https://docs.fish.audio/features/speech-to-text.md#multi-speaker-conversations) for parsing examples.

### Segments

A segment is usually one word; in Chinese and Japanese it is usually one character, or a few. Segment text has no punctuation and no speaker markers or cues, and can be normalized (for example `35` for `3.5`), so it does not always match `text` character for character. A segment can have `start` equal to `end`. Segments are not speaker turns and carry no speaker ID.

### Language

`language` is optional. Responses report one language: for recordings that switch languages, `language` and `language_code` do not list every language spoken.

With `transcribe-1-pro`:

* The language is detected automatically whether or not you send a hint, and a hint does not force the transcript into that language.
* Use a lowercase ISO 639-1 code such as `en`, `zh`, or `ja`.
* If the language cannot be determined (for example, very short audio), `language_code` reports your hint, which is not checked against the audio, and `language` may be absent.

With `transcribe-2-pro`:

* The hint is passed to the model and guides the transcription. Send it when you know the language of the recording. Without a hint, the response language is detected from the transcript, and for some languages it can be missing or name a related language, such as Hindi for Marathi.
* The hint can be an ISO 639-1 or ISO 639-3 code, an English language name, or a locale such as `pt-BR`, in any letter case.
* The model recognizes hints for the languages listed in [Language hints with transcribe-2-pro](https://docs.fish.audio/features/speech-to-text.md#language-hints-with-transcribe-2-pro). Any other hint, such as `auto`, is ignored: the model transcribes without a hint, the response language is detected as with `transcribe-1-pro`, and no error is returned.
* When the model recognizes the hint, `language` and `language_code` report the hint's language, for example `Portuguese` and `pt` for `pt-BR`, if the transcript agrees with it: no language is detected in the transcript, the language detected is the hint's, or, for a language that detection cannot identify, the transcript is mostly in a script that language is written in. Otherwise they report the detected language: Chinese speech sent with `language=ja` returns `Chinese` and `zh`.
* For `bs`, `hr`, and `sr`, `language` is `Bosnian/Croatian/Serbian` and `language_code` is the code you sent.
* Send the language that is actually spoken. A wrong hint can change the transcript, for example the script it is written in, and a wrong hint in the same script as the speech is not always caught: English speech sent with `language=az` can return `Azerbaijani`.

## Limits

* **Audio length:** up to 60 minutes per request with either Pro model. Longer audio returns 400 with code `audio_too_long`.
* **Request size:** for long recordings, send compressed audio such as MP3, Opus, or AAC. An hour of 128 kbps MP3 is about 55 MiB. A request that is too large returns 413.
* **One conversation per request:** send the whole recording in one request. Timestamps and speaker labels then cover the whole recording. Do not split a conversation, because labels are consistent only within one response.

**If you use `transcribe-1`:** it is designed for short recordings; for recordings longer than a few minutes, use `transcribe-2-pro`. It accepts up to 50 MiB per request; keep MP3 and Opus files under 25 MiB. A request that exceeds the size limit returns 413 or 400. A long request can fail with 503 if it exceeds the processing-time limit. Retry, and if it keeps failing, use `transcribe-2-pro` or split the audio.

### Processing time and timeouts

* Processing time grows with the length of the recording. Long recordings can take several minutes on either Pro model.
* Set your HTTP client's timeout accordingly. The official SDKs' default timeout can be too short for long recordings, and many HTTP libraries default to even less (httpx defaults to 5 seconds). For long recordings, use a generous timeout, for example 15 minutes: `httpx.Timeout(900.0, connect=10.0)` with httpx, `RequestOptions(timeout=900)` with the Python SDK, or `{ timeoutInSeconds: 900 }` with the JavaScript SDK.
* In Node.js, the built-in `fetch`, which the JavaScript SDK uses, also stops waiting for a response after 5 minutes, even if you set a longer timeout. To wait longer, call `setGlobalDispatcher(new Agent({ headersTimeout: 900_000, bodyTimeout: 900_000 }))` from the `undici` package once at startup. See [Processing time and timeouts](https://docs.fish.audio/features/speech-to-text.md#processing-time-and-timeouts).
* If a long request fails with a 5xx error or the connection drops, retry it.
* Each request holds one of your account's [concurrent request slots](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits.md#concurrent-request-limits) until its response is returned.

## Supported audio formats

* The Pro models accept WAV, MP3, AAC (including M4A/MP4), FLAC, Ogg (Opus or Vorbis), WebM/Matroska, and MOV, including browser recordings. For a video file, they use the first audio track. Send the original file bytes; no conversion is needed.
* Not supported: AIFF, CAF, WMA, AMR, AC-3, and raw (headerless) PCM. These return 400.

**If you use `transcribe-1`:** it accepts WAV, MP3, AAC (including M4A/MP4), FLAC, and Ogg (Opus or Vorbis). Browser WebM recordings (for example, from `MediaRecorder`) may not be accepted; convert them to Ogg/Opus, MP3, or WAV first.

## Errors

Error responses have one of these shapes:

* **Pro model errors**, from `transcribe-1-pro` and `transcribe-2-pro`, are JSON with `status`, `message`, `code`, and `request_id`. Branch on `code`, not on `message`.
* **Platform errors**, such as authentication, credit, and concurrency errors, are returned before the request reaches a model. They are JSON with exactly `status` and `message`.
* **Errors from the network edge** in front of the API, such as some 413 and 5xx responses, may not have a JSON body. Handle them by HTTP status.

This illustrative Pro model error body shows the shape:

```json theme={null}
{
  "status": 400,
  "message": "A human-readable description of the problem.",
  "code": "invalid_parameter",
  "request_id": "5f0c7e2a-9b1d-4c3e-8f6a-2d4b7c9e1a03"
}
```

| Status | `code` | Meaning | Retry? |
| - | - | - | - |
| 400 | `invalid_request` | Malformed request: the body could not be parsed, `audio` is missing, or more than one `audio` was sent. | No |
| 400 | `invalid_parameter` | A parameter has a value it does not accept, or parameters conflict. | No |
| 400 | `invalid_audio` | The audio could not be decoded, or the format is not supported. | No |
| 400 | `audio_too_long` | The audio is longer than 60 minutes. | No |
| 400 | `audio_too_short` | The audio is too short to transcribe. | No |
| 400 | — | The request body could not be read. | No |
| 401 | — | Missing or invalid API key. | No |
| 402 | — | Insufficient API credit. | No |
| 413 | `request_too_large` | The request is too large. It may come from the network edge without a JSON body. | No |
| 415 | `unsupported_media_type` | Unsupported `Content-Type`. | No |
| 429 | — (rarely `upstream_rejected`) | Usually your account is at its concurrency limit. No `Retry-After` header is sent. | Yes, with backoff |
| Other 4xx (not 429) | `upstream_rejected` | Rare: the request was rejected during transcription. | No |
| 500 | `internal_error` | Internal error. | Yes, with backoff |
| 502 | — | The service could not be reached. | Yes, with backoff |
| 503 | `upstream_unavailable` | The transcription service is temporarily unavailable. | Yes, with backoff |
| 503 | `upstream_timeout` | Processing took too long. | Yes, with backoff |
| 503 | `excessive_repetition` | The transcription produced unusable repeated output. | Yes, with backoff |
| 503 | `diarization_failed` | Speaker identification failed for this recording. | Yes, with backoff |
| 504 | — | Timed out connecting to the service. | Yes, with backoff |

* A dash means the error has no `code`; a 503 without a `code` also means the service is temporarily unavailable.
* New `code` values may be added; handle unknown codes by HTTP status.
* Retry 429 and 5xx responses with exponential backoff. Do not retry other 4xx responses; change the request first.
* Requests that return an error response are not billed.
* With the Python SDK, the raw error body is in the exception's `body` attribute; parse it with `json.loads` to read `code` and `request_id`.

**If you use `transcribe-1`:** its errors are JSON with `status` and `message`. Rely only on these two fields and on the HTTP status.

See [Errors](https://docs.fish.audio/api-reference/errors.md) for retry and SDK exception examples.

```bash cURL theme={null}
# speech.mp3 from the Text to Speech example.
curl --fail --request POST https://api.fish.audio/v1/asr \
  --header "Authorization: Bearer $FISH_API_KEY" \
  --header "model: transcribe-2-pro" \
  --form audio=@speech.mp3 \
  --form ignore_timestamps=false
```

```python Python theme={null}
from pathlib import Path

from fishaudio import FishAudio

client = FishAudio()  # reads FISH_API_KEY

# speech.mp3 from the Text to Speech example.
result = client.asr.transcribe(
    audio=Path("speech.mp3").read_bytes(),
    model="transcribe-2-pro",
    include_timestamps=True,
)
print(result.text)
```

```typescript TypeScript theme={null}
import { FishAudioClient } from "fish-audio";
import { readFile } from "node:fs/promises";

// Reads FISH_API_KEY from the environment.
const client = new FishAudioClient();

// speech.mp3 from the Text to Speech example.
const audio = await readFile("speech.mp3");
const result = await client.speechToText.convert({
  audio: new File([audio], "speech.mp3"),
  model: "transcribe-2-pro",
  ignore_timestamps: false,
});
console.log(result.text);
```

```go Go theme={null}
package main

import (
	"context"
	"fmt"
	"log"
	"os"

	"github.com/fishaudio/fish-audio-go"
)

func main() {
	client := fishaudio.NewClient() // reads FISH_API_KEY
	ctx := context.Background()
	// speech.mp3 from the Text to Speech example.
	audio, err := os.ReadFile("speech.mp3")
	if err != nil {
		log.Fatal(err)
	}
	params := &fishaudio.TranscribeParams{
		Model:             "transcribe-2-pro",
		IncludeTimestamps: fishaudio.Bool(true),
	}
	result, err := client.ASR.Transcribe(
		ctx, audio, params,
	)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(result.Text)
}
```

```json 200 theme={null}
{
  "duration": 2.690625,
  "language": "English",
  "language_code": "en",
  "request_id": "fcf92cf2-1fd3-4bef-a385-fd40c135689c",
  "segments": [
    {
      "end": 0.56,
      "start": 0.0,
      "text": "Hello"
    },
    {
      "end": 1.28,
      "start": 0.88,
      "text": "welcome"
    },
    {
      "end": 1.44,
      "start": 1.36,
      "text": "to"
    },
    {
      "end": 1.84,
      "start": 1.44,
      "text": "Fish"
    },
    {
      "end": 2.4,
      "start": 1.84,
      "text": "Audio"
    }
  ],
  "speaker_turns": [
    {
      "end": 2.4,
      "speaker": "speaker:0",
      "start": 0.0,
      "text": "Hello, welcome to Fish Audio."
    }
  ],
  "text": "<|speaker:0|> Hello, welcome to Fish Audio."
}
```

```json 400 theme={null}
{
  "status": 400,
  "message": "Invalid audio input: empty audio payload.",
  "code": "invalid_audio",
  "request_id": "787b6aff-c4bb-4eb1-a09e-008119589248"
}
```

```json 401 theme={null}
{
  "status": 401,
  "message": "Invalid Token"
}
```


## OpenAPI

````yaml post /v1/asr
openapi: 3.1.0
info:
  title: FishAudio OpenAPI
  version: '1'
servers:
  - description: Fish Audio API
    url: https://api.fish.audio
security: []
tags: []
paths:
  /v1/asr:
    post:
      tags:
        - OpenAPI v1
      summary: Speech to Text
      description: >-
        Transcribe one audio file. Send the audio as `multipart/form-data` (a
        file

        upload) or `application/msgpack`, with the same field names in both;

        multipart values are text, MessagePack values are typed. The request is

        synchronous: the response arrives when the whole file has been
        transcribed.


        ## Select a model


        Choose the model with the `model` HTTP header, written exactly, in

        lowercase. A `model` field in the body is ignored.


        - `transcribe-2-pro`: recommended. Recordings up to 60 minutes, with
          speaker markers, speaker turns and emotion and vocal-event cues. Adds
          `text_format`, `verbatim` and `keyterms`, and passes your `language`
          hint to the model.
        - `transcribe-1-pro`: the previous Pro model. Recordings up to 60
        minutes,
          with speaker markers, speaker turns and cues.
        - `transcribe-1`: deprecated, retiring on December 31, 2026. General
          transcription of short recordings, up to 50 MiB per request.

        If the header is missing or its value is not an exact match (for example

        `Transcribe-1-Pro` or `transcribe-2`), the request is served and billed
        as

        `transcribe-1`, without an error; `text_format`, `verbatim` and

        `keyterms` are then ignored. With `transcribe-1`, send only `audio`,

        `language` and `ignore_timestamps`: the other fields are for the Pro

        models.


        ## Validation


        `tag_audio_events`, `diarize`, the speaker counts, `text_format`,

        `verbatim` and `keyterms` are validated strictly. In multipart forms,
        send

        each of them at most once, except `keyterms`, which is sent once per
        term.

        Any other value, a repeated field or a conflicting combination returns
        400

        `invalid_parameter`.


        ## Limits


        Up to 60 minutes of audio per request with either Pro model (longer
        audio

        returns 400 `audio_too_long`). For long recordings, send compressed
        audio

        such as MP3, Opus or AAC; a request that is too large returns 413.

        Processing time grows with the length of the recording and can take

        several minutes, so set a generous client timeout. Send a whole

        conversation as one request: speaker labels are consistent only within
        one

        response. Each request holds one of your account's concurrent request

        slots until it is answered. Requests that return an error are not
        billed.


        See [Speech to
        Text](https://docs.fish.audio/api-reference/endpoint/openapi-v1/speech-to-text)

        for the full reference.
      parameters:
        - in: header
          name: model
          description: >-
            The speech-to-text model. `transcribe-2-pro` is recommended.
            `transcribe-1-pro` is the previous Pro model. `transcribe-1` is
            deprecated and retires on December 31, 2026. If the header is
            missing or its value is not an exact match, the request is served
            and billed as `transcribe-1`, without an error. Send it for
            multipart and MessagePack requests alike; a `model` field in the
            body is ignored.
          required: false
          schema:
            default: transcribe-1
            enum:
              - transcribe-1
              - transcribe-1-pro
              - transcribe-2-pro
            title: Model
            type: string
          deprecated: false
      requestBody:
        required: true
        content:
          multipart/form-data:
            schema:
              properties:
                audio:
                  description: >-
                    The recording, exactly one per request: a file part in a
                    multipart form, or binary (`bin`) bytes in MessagePack. The
                    format is detected from the contents, not the file name. The
                    Pro models accept WAV, MP3, AAC (including M4A/MP4), FLAC,
                    Ogg (Opus or Vorbis), WebM/Matroska and MOV (the first audio
                    track of a video); `transcribe-1` accepts WAV, MP3, AAC,
                    FLAC and Ogg. AIFF, Core Audio Format, WMA, AMR, AC-3 and
                    raw (headerless) PCM are not supported. Base64 audio in a
                    JSON body is not supported either.
                  format: binary
                  title: Audio
                  type: string
                language:
                  anyOf:
                    - type: string
                    - type: 'null'
                  default: null
                  description: >-
                    Optional language hint, such as `en`, `ja` or `es`. An empty
                    multipart value counts as unset. With `transcribe-1-pro`,
                    send a lowercase ISO 639-1 code: the language is detected
                    automatically either way, and the hint does not force the
                    transcript into it. `transcribe-2-pro` passes the hint to
                    the model as guidance and takes ISO 639-1 and ISO 639-3
                    codes, English language names and locales such as `pt-BR`,
                    in any letter case. A hint that model does not recognize,
                    such as `auto`, is ignored without an error. Send the
                    language that is actually spoken: a wrong hint can change
                    the transcript.
                  title: Language
                ignore_timestamps:
                  default: true
                  description: >-
                    `true` (the default): no timestamps. `false`: return
                    word-level `segments` and, with the Pro models,
                    `speaker_turns`; timestamps add processing time. In
                    multipart forms, any value other than `true`
                    (case-insensitive), including `1` or an empty value, is read
                    as `false`. In MessagePack, send a boolean.
                  title: Ignore Timestamps
                  type: boolean
                tag_audio_events:
                  default: true
                  description: >-
                    Pro models only. `true` (the default): bracketed emotion and
                    vocal-event cues such as `[laughter]` stay in `text` and in
                    `speaker_turns`. `false`: the cues are removed. Timestamps,
                    `duration` and billing do not change.
                  title: Tag Audio Events
                  type: boolean
                diarize:
                  anyOf:
                    - type: boolean
                    - enum:
                        - auto
                        - 'true'
                        - 'false'
                      type: string
                  default: auto
                  description: >-
                    Pro models only. `auto` (the default) or `true`: return
                    `speaker_turns` when timestamps are requested, and speaker
                    markers in `text`. `false`: omit `speaker_turns` and the
                    speaker markers in `text`; the rest of the transcript does
                    not change. In multipart forms, send `auto`, `true` or
                    `false`, in any letter case; in MessagePack, a boolean or
                    one of those lowercase strings.
                  title: Diarize
                num_speakers:
                  anyOf:
                    - maximum: 4294967295
                      minimum: 1
                      type: integer
                    - type: 'null'
                  default: null
                  description: >-
                    Pro models only. The expected number of speakers. Cannot be
                    combined with `min_speakers` or `max_speakers`, or sent with
                    `diarize=false`. Speaker-count hints are best effort: they
                    guide speaker identification on longer recordings and may
                    have no effect on short ones. In multipart forms, digits
                    only; in MessagePack, an integer, not a float or a string.
                  title: Num Speakers
                min_speakers:
                  anyOf:
                    - maximum: 4294967295
                      minimum: 1
                      type: integer
                    - type: 'null'
                  default: null
                  description: >-
                    Pro models only. The lowest number of speakers to expect;
                    must not exceed `max_speakers`. Cannot be sent with
                    `diarize=false`. Best effort, as `num_speakers`.
                  title: Min Speakers
                max_speakers:
                  anyOf:
                    - maximum: 4294967295
                      minimum: 1
                      type: integer
                    - type: 'null'
                  default: null
                  description: >-
                    Pro models only. The highest number of speakers to expect;
                    must not be less than `min_speakers`. Cannot be sent with
                    `diarize=false`. Best effort, as `num_speakers`.
                  title: Max Speakers
                text_format:
                  default: written
                  description: >-
                    `transcribe-2-pro` only; `transcribe-1-pro` ignores it. How
                    numbers, dates, times and amounts are written, for the whole
                    recording. `written` (the default): in digits and symbols,
                    such as `3:30` or `20%`. `spoken`: in words, as they were
                    said, such as `twenty-five dollars`. With `keyterms`,
                    `spoken` is not always followed; for spoken numbers, send
                    the request without key terms. In multipart forms, any
                    letter case.
                  enum:
                    - written
                    - spoken
                  title: Text Format
                  type: string
                verbatim:
                  default: true
                  description: >-
                    `transcribe-2-pro` only; `transcribe-1-pro` ignores it.
                    `true` (the default): filler words, stutters, repetitions
                    and false starts stay in the transcript. `false`: filler
                    sounds, stutters, accidental repetitions and short false
                    starts are left out; nothing is reworded, and meaningful
                    words and short replies such as `Mm-hmm` stay. In multipart
                    forms, `true` or `false` in any letter case; in MessagePack,
                    a boolean.
                  title: Verbatim
                  type: boolean
                keyterms:
                  anyOf:
                    - items:
                        type: string
                      maxItems: 128
                      type: array
                    - type: 'null'
                  default: null
                  description: >-
                    `transcribe-2-pro` only; `transcribe-1-pro` ignores it. Up
                    to 128 words or short phrases that may be spoken, such as
                    names, products and technical terms, for the transcript to
                    spell as you list them. List only terms likely to occur. In
                    multipart forms, repeat the field once per term; in
                    MessagePack, send an array of strings (`nil` or an empty
                    array means none). Each term, once leading and trailing
                    whitespace is removed and each run of whitespace inside it
                    is read as one space, is at most 50 characters and 8 words;
                    it cannot be empty, contain an ASCII comma, any of `\ < > [
                    ] { }`, or control and invisible formatting characters (the
                    zero-width non-joiner and joiner aside), or start with
                    `style:`, `format:`, `verbatim:`, `tags:`, `language hint:`
                    or `glossary:` in any letter case. A term listed twice is
                    used once; two that differ only in letter case or character
                    width are refused. All the terms together must fit in the
                    model's limit of 1024 tokens. A term that breaks a rule
                    returns 400 `invalid_parameter`, naming its position (such
                    as `keyterms[3]`). Key terms do not change the price.
                  title: Keyterms
              required:
                - audio
              type: object
          application/msgpack:
            schema:
              properties:
                audio:
                  description: >-
                    The recording, exactly one per request: a file part in a
                    multipart form, or binary (`bin`) bytes in MessagePack. The
                    format is detected from the contents, not the file name. The
                    Pro models accept WAV, MP3, AAC (including M4A/MP4), FLAC,
                    Ogg (Opus or Vorbis), WebM/Matroska and MOV (the first audio
                    track of a video); `transcribe-1` accepts WAV, MP3, AAC,
                    FLAC and Ogg. AIFF, Core Audio Format, WMA, AMR, AC-3 and
                    raw (headerless) PCM are not supported. Base64 audio in a
                    JSON body is not supported either.
                  format: binary
                  title: Audio
                  type: string
                language:
                  anyOf:
                    - type: string
                    - type: 'null'
                  default: null
                  description: >-
                    Optional language hint, such as `en`, `ja` or `es`. An empty
                    multipart value counts as unset. With `transcribe-1-pro`,
                    send a lowercase ISO 639-1 code: the language is detected
                    automatically either way, and the hint does not force the
                    transcript into it. `transcribe-2-pro` passes the hint to
                    the model as guidance and takes ISO 639-1 and ISO 639-3
                    codes, English language names and locales such as `pt-BR`,
                    in any letter case. A hint that model does not recognize,
                    such as `auto`, is ignored without an error. Send the
                    language that is actually spoken: a wrong hint can change
                    the transcript.
                  title: Language
                ignore_timestamps:
                  default: true
                  description: >-
                    `true` (the default): no timestamps. `false`: return
                    word-level `segments` and, with the Pro models,
                    `speaker_turns`; timestamps add processing time. In
                    multipart forms, any value other than `true`
                    (case-insensitive), including `1` or an empty value, is read
                    as `false`. In MessagePack, send a boolean.
                  title: Ignore Timestamps
                  type: boolean
                tag_audio_events:
                  default: true
                  description: >-
                    Pro models only. `true` (the default): bracketed emotion and
                    vocal-event cues such as `[laughter]` stay in `text` and in
                    `speaker_turns`. `false`: the cues are removed. Timestamps,
                    `duration` and billing do not change.
                  title: Tag Audio Events
                  type: boolean
                diarize:
                  anyOf:
                    - type: boolean
                    - enum:
                        - auto
                        - 'true'
                        - 'false'
                      type: string
                  default: auto
                  description: >-
                    Pro models only. `auto` (the default) or `true`: return
                    `speaker_turns` when timestamps are requested, and speaker
                    markers in `text`. `false`: omit `speaker_turns` and the
                    speaker markers in `text`; the rest of the transcript does
                    not change. In multipart forms, send `auto`, `true` or
                    `false`, in any letter case; in MessagePack, a boolean or
                    one of those lowercase strings.
                  title: Diarize
                num_speakers:
                  anyOf:
                    - maximum: 4294967295
                      minimum: 1
                      type: integer
                    - type: 'null'
                  default: null
                  description: >-
                    Pro models only. The expected number of speakers. Cannot be
                    combined with `min_speakers` or `max_speakers`, or sent with
                    `diarize=false`. Speaker-count hints are best effort: they
                    guide speaker identification on longer recordings and may
                    have no effect on short ones. In multipart forms, digits
                    only; in MessagePack, an integer, not a float or a string.
                  title: Num Speakers
                min_speakers:
                  anyOf:
                    - maximum: 4294967295
                      minimum: 1
                      type: integer
                    - type: 'null'
                  default: null
                  description: >-
                    Pro models only. The lowest number of speakers to expect;
                    must not exceed `max_speakers`. Cannot be sent with
                    `diarize=false`. Best effort, as `num_speakers`.
                  title: Min Speakers
                max_speakers:
                  anyOf:
                    - maximum: 4294967295
                      minimum: 1
                      type: integer
                    - type: 'null'
                  default: null
                  description: >-
                    Pro models only. The highest number of speakers to expect;
                    must not be less than `min_speakers`. Cannot be sent with
                    `diarize=false`. Best effort, as `num_speakers`.
                  title: Max Speakers
                text_format:
                  default: written
                  description: >-
                    `transcribe-2-pro` only; `transcribe-1-pro` ignores it. How
                    numbers, dates, times and amounts are written, for the whole
                    recording. `written` (the default): in digits and symbols,
                    such as `3:30` or `20%`. `spoken`: in words, as they were
                    said, such as `twenty-five dollars`. With `keyterms`,
                    `spoken` is not always followed; for spoken numbers, send
                    the request without key terms. In multipart forms, any
                    letter case.
                  enum:
                    - written
                    - spoken
                  title: Text Format
                  type: string
                verbatim:
                  default: true
                  description: >-
                    `transcribe-2-pro` only; `transcribe-1-pro` ignores it.
                    `true` (the default): filler words, stutters, repetitions
                    and false starts stay in the transcript. `false`: filler
                    sounds, stutters, accidental repetitions and short false
                    starts are left out; nothing is reworded, and meaningful
                    words and short replies such as `Mm-hmm` stay. In multipart
                    forms, `true` or `false` in any letter case; in MessagePack,
                    a boolean.
                  title: Verbatim
                  type: boolean
                keyterms:
                  anyOf:
                    - items:
                        type: string
                      maxItems: 128
                      type: array
                    - type: 'null'
                  default: null
                  description: >-
                    `transcribe-2-pro` only; `transcribe-1-pro` ignores it. Up
                    to 128 words or short phrases that may be spoken, such as
                    names, products and technical terms, for the transcript to
                    spell as you list them. List only terms likely to occur. In
                    multipart forms, repeat the field once per term; in
                    MessagePack, send an array of strings (`nil` or an empty
                    array means none). Each term, once leading and trailing
                    whitespace is removed and each run of whitespace inside it
                    is read as one space, is at most 50 characters and 8 words;
                    it cannot be empty, contain an ASCII comma, any of `\ < > [
                    ] { }`, or control and invisible formatting characters (the
                    zero-width non-joiner and joiner aside), or start with
                    `style:`, `format:`, `verbatim:`, `tags:`, `language hint:`
                    or `glossary:` in any letter case. A term listed twice is
                    used once; two that differ only in letter case or character
                    width are refused. All the terms together must fit in the
                    model's limit of 1024 tokens. A term that breaks a rule
                    returns 400 `invalid_parameter`, naming its position (such
                    as `keyterms[3]`). Key terms do not change the price.
                  title: Keyterms
              required:
                - audio
              type: object
      responses:
        '200':
          description: >-
            The transcript. The request is synchronous: the response arrives
            when the whole file has been transcribed.
          headers:
            x-request-id:
              description: >-
                Pro models only: the request's ID, the same value as
                `request_id` in the body.
              schema:
                type: string
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRResponseEntity'
        '400':
          description: >-
            The request was refused; do not retry it unchanged. Pro model `code`
            values: `invalid_request` (the body could not be parsed, `audio` is
            missing, or more than one `audio` was sent), `invalid_parameter` (a
            parameter has a value it does not accept, or parameters conflict),
            `invalid_audio` (the audio could not be decoded, or the format is
            not supported, including base64 audio in a JSON body),
            `audio_too_long` (longer than 60 minutes), `audio_too_short` and,
            rarely, `upstream_rejected` (the request was rejected during
            transcription; this code can come with another 4xx status too). A
            400 without a `code` means the request body could not be read.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '401':
          description: No permission -- see authorization schemes
          headers: {}
          content:
            application/json:
              schema:
                properties:
                  status:
                    title: Status
                    type: integer
                  message:
                    title: Message
                    type: string
                  reason:
                    anyOf:
                      - type: string
                      - type: 'null'
                    default: null
                    title: Reason
                required:
                  - status
                  - message
                type: object
        '402':
          description: No payment -- see charging schemes
          headers: {}
          content:
            application/json:
              schema:
                properties:
                  status:
                    title: Status
                    type: integer
                  message:
                    title: Message
                    type: string
                  reason:
                    anyOf:
                      - type: string
                      - type: 'null'
                    default: null
                    title: Reason
                required:
                  - status
                  - message
                type: object
        '403':
          description: Request forbidden -- authorization will not help
          headers: {}
          content:
            application/json:
              schema:
                properties:
                  status:
                    title: Status
                    type: integer
                  message:
                    title: Message
                    type: string
                  reason:
                    anyOf:
                      - type: string
                      - type: 'null'
                    default: null
                    title: Reason
                required:
                  - status
                  - message
                type: object
        '413':
          description: >-
            The request is too large (`request_too_large`). It may come from the
            network edge without a JSON body. Send long recordings as compressed
            audio, such as MP3, Opus or AAC.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '415':
          description: >-
            Unsupported `Content-Type` (`unsupported_media_type`). Send
            `multipart/form-data` or `application/msgpack`.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '429':
          description: >-
            Usually your account is at its concurrency limit; rarely
            `upstream_rejected`. No `Retry-After` header is sent: retry with
            exponential backoff.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '500':
          description: Internal error (`internal_error`). Retry with exponential backoff.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '502':
          description: The service could not be reached. Retry with exponential backoff.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '503':
          description: >-
            Temporarily unavailable; retry with exponential backoff. Pro model
            `code` values: `upstream_unavailable`, `upstream_timeout`
            (processing took too long), `excessive_repetition` (the
            transcription produced unusable repeated output) and
            `diarization_failed` (speaker identification failed for this
            recording). A 503 without a `code` also means the service is
            temporarily unavailable.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
        '504':
          description: Timed out connecting to the service. Retry with exponential backoff.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ASRErrorEntity'
      security:
        - BearerAuth: []
      x-codeSamples:
        - lang: bash
          label: Transcribe With Speaker Turns
          source: |-
            curl --request POST \
              --url https://api.fish.audio/v1/asr \
              --header 'Authorization: Bearer <token>' \
              --header 'model: transcribe-2-pro' \
              --form 'audio=@interview.mp3' \
              --form 'ignore_timestamps=false' \
              --form 'num_speakers=2'
        - lang: bash
          label: Language Hint and Key Terms
          source: |-
            curl --request POST \
              --url https://api.fish.audio/v1/asr \
              --header 'Authorization: Bearer <token>' \
              --header 'model: transcribe-2-pro' \
              --form 'audio=@earnings-call.mp3' \
              --form 'language=en' \
              --form-string 'keyterms=Anika Patel' \
              --form-string 'keyterms=Fish Audio'
        - lang: python
          label: Speaker Turns (MessagePack)
          source: |-
            import httpx
            import ormsgpack

            with open("interview.mp3", "rb") as f:
                audio = f.read()

            response = httpx.post(
                "https://api.fish.audio/v1/asr",
                headers={
                    "Authorization": "Bearer <token>",
                    "Content-Type": "application/msgpack",
                    "model": "transcribe-2-pro",
                },
                content=ormsgpack.packb(
                    {
                        "audio": audio,
                        "ignore_timestamps": False,
                        "num_speakers": 2,
                        "keyterms": ["Fish Audio"],
                    }
                ),
                # Long recordings can take several minutes.
                timeout=httpx.Timeout(900.0, connect=10.0),
            )
            response.raise_for_status()
            result = response.json()
            for turn in result.get("speaker_turns", []):
                print(f"{turn['start']:7.2f}s {turn['speaker']}: {turn['text']}")
components:
  schemas:
    ASRResponseEntity:
      description: >-
        A transcript. A field that is not returned is absent from the JSON,
        never `null`; do not depend on the order of the keys. With
        `transcribe-1`, rely on `text`, `duration`, `segments`, `language` and
        `language_code`: speaker markers, `speaker_turns` and `request_id` are
        features of the Pro models (`transcribe-1-pro`, `transcribe-2-pro`).
      properties:
        text:
          description: >-
            The full transcript. With the Pro models it carries inline speaker
            markers such as `<|speaker:0|>` (none with `diarize=false`) and,
            unless `tag_audio_events=false`, bracketed emotion and vocal-event
            cues such as `[laughter]`. Text before the first marker belongs to
            the first turn, and unless you send `diarize=false`, a transcript
            without markers comes from one speaker (speaker 0). Do not depend on
            the exact spacing around markers.
          title: Text
          type: string
        duration:
          description: Length of the audio in seconds, including silence.
          title: Duration
          type: number
        segments:
          description: >-
            Word-level timestamps. Empty (`[]`) when `ignore_timestamps` is
            `true` (the default), when no speech was found, or when timing is
            temporarily unavailable.
          items:
            $ref: '#/components/schemas/ASRSegment'
          title: Segments
          type: array
        speaker_turns:
          anyOf:
            - items:
                $ref: '#/components/schemas/ASRSpeakerTurn'
              type: array
            - type: 'null'
          default: null
          description: >-
            Pro models only. The transcript as timed speaker turns, in order.
            Returned when `ignore_timestamps` is `false` and `diarize` is not
            `false`, and absent otherwise; `[]` when no speech was found. When
            you request timestamps, prefer it over parsing the markers in
            `text`.
          title: Speaker Turns
        language_code:
          anyOf:
            - type: string
            - type: 'null'
          default: null
          description: >-
            The language as a two-letter ISO 639-1 code, such as `en`. Omitted
            when unknown. If the language cannot be determined and you sent a
            `language` hint, this reports your hint. With `transcribe-2-pro` it
            reports the language of a hint the model recognizes, such as `pt`
            for `pt-BR`, when the transcript agrees with it. A response reports
            one language, even for a recording that switches languages.
          title: Language Code
        language:
          anyOf:
            - type: string
            - type: 'null'
          default: null
          description: >-
            The language's English name, such as `English`, for display; use
            `language_code` in code. With `transcribe-2-pro`, the language of
            your `language` hint when the model recognizes it and the transcript
            agrees with it. Omitted when it cannot be determined.
          title: Language
        request_id:
          anyOf:
            - type: string
            - type: 'null'
          default: null
          description: >-
            Pro models only. A unique ID for this request, also returned in the
            `x-request-id` response header and in Pro model error bodies.
            Include it when you contact support.
          title: Request Id
      required:
        - text
        - duration
        - segments
      title: ASRResponseEntity
      type: object
    ASRErrorEntity:
      description: >-
        An error. Errors from the Pro models carry `status`, `message`, `code`
        and `request_id`; platform errors (authentication, credit, concurrency)
        and `transcribe-1` errors carry `status` and `message` only. Some errors
        from the network edge, such as some 413 and 5xx responses, have no JSON
        body: handle them by HTTP status.
      properties:
        status:
          description: The HTTP status code.
          title: Status
          type: integer
        message:
          description: A human-readable description of the problem. Do not parse it.
          title: Message
          type: string
        code:
          anyOf:
            - type: string
            - type: 'null'
          default: null
          description: >-
            Pro models only. A stable, machine-readable error class: branch on
            it, not on `message`. One of `invalid_request`, `invalid_parameter`,
            `invalid_audio`, `audio_too_long`, `audio_too_short`,
            `request_too_large`, `unsupported_media_type`, `upstream_rejected`,
            `internal_error`, `upstream_unavailable`, `upstream_timeout`,
            `excessive_repetition` or `diarization_failed`. New codes may be
            added: handle an unknown code by its HTTP status.
          title: Code
        request_id:
          anyOf:
            - type: string
            - type: 'null'
          default: null
          description: Pro models only. The request's ID, as in a successful response.
          title: Request Id
      required:
        - status
        - message
      title: ASRErrorEntity
      type: object
    ASRSegment:
      description: >-
        One timed unit of the transcript, usually a word (a character or a few
        in languages written without spaces). It has no punctuation, speaker
        markers or cues, and can be normalized (`35` for `3.5`), so it does not
        always match `text` character for character. `start` can equal `end`.
        Segments carry no speaker.
      properties:
        text:
          description: The text of the unit.
          title: Text
          type: string
        start:
          description: Start time, in seconds.
          title: Start
          type: number
        end:
          description: End time, in seconds.
          title: End
          type: number
      required:
        - text
        - start
        - end
      title: ASRSegment
      type: object
    ASRSpeakerTurn:
      description: >-
        One speaker turn: who said which part of `text`, and when. Turns are
        listed in the order they occur; consecutive turns can have the same
        speaker, and turns are not guaranteed to be contiguous or
        non-overlapping.
      properties:
        speaker:
          description: >-
            The speaker label, `speaker:N`, where `N` matches the
            `<|speaker:N|>` marker in `text`. Labels identify speakers within
            one response only: they are not names, and the same label in two
            responses is not the same person.
          examples:
            - speaker:0
          title: Speaker
          type: string
        text:
          description: >-
            The turn's speech, without speaker markers. Keeps emotion and
            vocal-event cues unless `tag_audio_events` is `false`.
          title: Text
          type: string
        start:
          description: >-
            Start of the turn, in seconds, from the word timestamps. When word
            timing is unavailable (`segments` is empty) turn times are
            approximate and can cover the whole recording.
          title: Start
          type: number
        end:
          description: End of the turn, in seconds.
          title: End
          type: number
      required:
        - speaker
        - text
        - start
        - end
      title: ASRSpeakerTurn
      type: object
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer

````

This documentation is built and hosted on [Mintlify](https://mintlify.com), a developer documentation platform.