import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import type { AppConfig, ValuesPreset } from "./types.js";

const PRESETS_DIR = resolve(import.meta.dirname, "../presets");

function loadPreset(name: string): ValuesPreset {
  // Built-in preset
  const builtinPath = resolve(PRESETS_DIR, `${name}.json`);
  if (existsSync(builtinPath)) {
    return JSON.parse(readFileSync(builtinPath, "utf-8"));
  }

  // Custom file path
  const customPath = resolve(process.cwd(), name);
  if (existsSync(customPath)) {
    return JSON.parse(readFileSync(customPath, "utf-8"));
  }

  console.error(`Preset not found: ${name}`);
  console.error(`Available presets: ${getAvailablePresets().join(", ")}`);
  process.exit(1);
}

function getAvailablePresets(): string[] {
  const { readdirSync } = require("fs");
  return readdirSync(PRESETS_DIR)
    .filter((f: string) => f.endsWith(".json"))
    .map((f: string) => f.replace(".json", ""));
}

export function loadConfig(): AppConfig {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error(
      "ANTHROPIC_API_KEY is required. Get one at https://console.anthropic.com/settings/keys"
    );
    process.exit(1);
  }

  const presetName = process.env.VALUES_PRESET || "example";
  const presetPath = process.env.VALUES_FILE;
  const preset = loadPreset(presetPath || presetName);

  const config: AppConfig = {
    anthropicApiKey: apiKey,
    timezone: process.env.TIMEZONE || "UTC",
    preset,
    port: parseInt(process.env.PORT || "3000", 10),
  };

  // Optional: Google Workspace
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    config.google = {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri:
        process.env.GOOGLE_REDIRECT_URI || "http://localhost:3000/oauth2callback",
      userEmail: process.env.GOOGLE_USER_EMAIL || "",
    };
  }

  // Optional: Notion
  if (process.env.NOTION_TOKEN) {
    config.notion = {
      token: process.env.NOTION_TOKEN,
      exportPageId: process.env.NOTION_EXPORT_PAGE_ID,
    };
  }

  // Optional: Slack
  if (process.env.SLACK_USER_TOKEN) {
    config.slack = {
      userToken: process.env.SLACK_USER_TOKEN,
    };
  }

  return config;
}
