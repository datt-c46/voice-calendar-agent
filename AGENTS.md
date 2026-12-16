# Voice Calendar Agent

## Project

Desktop Voice Agent for Google Calendar.

## Stack

- Electron
- React
- TypeScript
- Vite
- pnpm

## Architecture

- React Renderer handles UI.
- Electron Main Process handles privileged operations.
- Preload exposes a minimal IPC API.
- Google Calendar integration must run outside the renderer.
- Secrets must never be exposed to React renderer code.

## Coding Rules

- Use TypeScript.
- Prefer small modules.
- Avoid any unless necessary.
- Keep business logic outside React components.
- Use interfaces for external services.
- Use async/await.
- Validate external data.
- Add error handling for IPC and API calls.
- Texts shown to the user live in src/shared/i18n (vi, en, zh), never in a component.

## Voice Architecture

Microphone
-> VAD
-> On-device speech, only the model of the language chosen in Settings (src/main/speech): wake phrase while waiting,
Vietnamese commands of one or two words while listening
-> Server STT, in the chosen language: everything else; when it cannot tell, the on-device Vietnamese text is used
-> Intent/Entity Extraction
-> Calendar Service
-> TTS

## AI Architecture

AI providers must be replaceable.

Use interfaces such as:

- SpeechToText
- LanguageModel
- TextToSpeech

## Calendar Architecture

Google Calendar operations must be isolated inside a calendar service.

## Development Strategy

Build the MVP incrementally.

Do not implement:

- long-term memory
- streaming

until the basic Calendar CRUD flow works.
