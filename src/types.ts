/** Core value definition */
export interface CoreValue {
  key: string;
  name: string;
  description: string;
  keywords: string[];
}

/** Values preset configuration */
export interface ValuesPreset {
  name: string;
  description: string;
  language: "ko" | "en";
  values: CoreValue[];
}

/** Collected work activity */
export interface Activity {
  id?: number;
  date: string; // YYYY-MM-DD
  source: "calendar" | "gmail" | "drive" | "notion" | "slack" | "manual";
  type: string;
  title: string;
  description: string;
  metadata: Record<string, unknown>;
  coreValues: string[]; // matched value keys
  score: number; // 0-100
  origin: "self_created" | "referenced" | "unknown";
  category: string;
  createdAt: string;
}

/** Daily summary with scores per value */
export interface DailySummary {
  date: string;
  totalActivities: number;
  valueScores: Record<string, number>; // value_key -> 0-100
  highlights: Activity[];
  aiSummary: string;
  collectedAt: string;
}

/** Self-evaluation entry */
export interface SelfEvaluation {
  period: string;
  valueKey: string;
  score: number; // 1-5
  comment: string;
  createdAt: string;
}

/** Agent SDK query options subset */
export interface AgentConfig {
  model?: "claude-sonnet-4-6" | "claude-opus-4-6" | "claude-haiku-4-5-20251001";
  systemPrompt: string;
  allowedTools: string[];
  mcpServers?: Record<string, McpServerConfig>;
}

export interface McpServerConfig {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  type?: "http" | "sse";
  url?: string;
  headers?: Record<string, string>;
}

/** App-wide configuration */
export interface AppConfig {
  anthropicApiKey: string;
  timezone: string;
  preset: ValuesPreset;
  google?: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    userEmail: string;
  };
  notion?: {
    token: string;
    exportPageId?: string;
  };
  slack?: {
    userToken: string;
  };
  port: number;
}
