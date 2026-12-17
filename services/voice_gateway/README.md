# voice_gateway (planned)

Turns text into Hindi speech and a farmer's voice note into text.

| Direction | Planned tool |
|---|---|
| Text -> speech (Hindi) | a free Hindi TTS (e.g. edge-tts); Amazon Polly when running on AWS |
| Speech -> text (Hindi) | Whisper (faster-whisper) locally; Amazon Transcribe on AWS |

Status: **not started.** Good first issue for a contributor. It should expose the same two
operations locally and over HTTP (`POST /voice/speak`, `POST /voice/transcribe`) and be wired
into the notifier (send audio) and the Telegram webhook (receive voice replies).
