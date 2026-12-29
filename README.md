# AI Assistant

## Description

AI Assistant is a configurable conversational assistant that combines natural-language interaction with extensible tools and output channels.

## Goal

Provide a simple foundation for building a useful, adaptable assistant that can understand requests, perform actions, and deliver responses in the contexts where they are needed.

## Usage

### Prerequisites

- Node.js 20.6 or later
- npm
- A configured model provider

### Setup

```sh
npm install
cp .env.example .env
```

Add a Gemini API key to `.env` as `GEMINI_API_KEY` (you can create one in [Google AI Studio](https://aistudio.google.com/apikey)). Update `config.json` and `.env` for the environment. Build and run the assistant with:

```sh
npm run build
npm start
```

By default, the assistant reads the request from `prompts/user/current.md`. Requests can also be supplied directly or from another file:

```sh
npm start -- --prompt "What is the weather?"
npm start -- --prompt-file path/to/prompt.md
```

Use `--verbose` to print prompt-loading details. Run tests with `npm test`.

## Current Tools

- `get_temperature`: retrieves the current temperature for a city.
- `get_indoor_conditions`: retrieves compact current readings or hourly average historical temperature, humidity, and air pressure from the configured BME280 sensors. Historical hours with no numeric readings are `null`; hour labels are UTC.
- `get_current_datetime`: retrieves the current local date and time for the configured time zone.
- `get_forecast`: retrieves the daily forecast for the configured location.

## Current Integrations

- **Open-Meteo**: weather data source used by the temperature tool.
- **Home Assistant**: optional response publisher that writes the assistant's response to an `input_text` entity.
- **Console**: publishes responses to the terminal.

Home Assistant requires `HOME_ASSISTANT_TOKEN` in `.env` when enabled in `config.json`.
The configured `temperatureEntityId`, `humidityEntityId`, and `pressureEntityId` values select the fixed sensors. Historical queries depend on Home Assistant Recorder and history data being retained for the requested interval.

## Current Supported Model Providers

- **Google Gemini**: the active provider. The model is configured under `gemini.model` in `config.json`; authentication uses `GEMINI_API_KEY` from `.env`. The Gemini client supports streaming responses, tool calls, and structured JSON responses.
- **Ollama**: an Ollama client is included and connects using the host and model configured under `ollama` in `config.json`, but startup currently uses Gemini.

The Gemini model configured in `config.json` is `gemini-3.7-flash`.
