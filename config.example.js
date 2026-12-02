// Optional: copy this file to public/config.js (git-ignored) to change the defaults, then rebuild.
// (It lives outside public/ so the release package does not ship it.)
// The API key is NOT read from here: enter it in the panel's ⚙ settings (stored only in chrome.storage.local).
export const DEFAULTS = {
  provider: "token-factory", // "token-factory" | "mkp" | "openrouter" | "custom"
  customEndpoint: "", // only for provider "custom", e.g. "https://api.example.com/v1"
  model: "Qwen3.8-27B",
  vision: true, // send screenshots to the model (needs an image+text model)
  autoScreenshot: true, // attach a fresh screenshot after every action
  maxSteps: 200,
}
