import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AppConfig, Activity } from "../types.js";
import { insertActivities, clearActivitiesByDate } from "../tools/database.js";

/**
 * Collector Agent
 * Uses Claude + MCP to gather work activities from connected services.
 * Each source (Calendar, Gmail, Drive, Notion, Slack) is collected
 * and normalized into the Activity format.
 */
export async function collectActivities(
  config: AppConfig,
  date: string
): Promise<Activity[]> {
  const sources = getEnabledSources(config);
  if (sources.length === 0) {
    console.log(
      "No data sources configured. Set up Google, Notion, or Slack in .env"
    );
    return [];
  }

  const valuesContext = config.preset.values
    .map((v) => `- ${v.key}: ${v.name} — ${v.description}`)
    .join("\n");

  const prompt = buildCollectorPrompt(date, sources, valuesContext, config);
  const mcpServers = buildMcpServers(config);

  const activities: Activity[] = [];

  for await (const message of query({
    prompt,
    options: {
      systemPrompt: COLLECTOR_SYSTEM_PROMPT,
      allowedTools: [
        "Bash",
        "Read",
        "Write",
        ...Object.keys(mcpServers).map((s) => `mcp__${s}__*`),
      ],
      permissionMode: "acceptEdits",
      mcpServers,
      maxTurns: 30,
    },
  })) {
    // Capture the final result which contains collected activities as JSON
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.result
    ) {
      try {
        const parsed = extractActivitiesFromResult(message.result, date);
        activities.push(...parsed);
      } catch {
        // Agent returned non-JSON summary — that's ok
      }
    }
  }

  if (activities.length > 0) {
    clearActivitiesByDate(date);
    insertActivities(activities);
  }

  return activities;
}

const COLLECTOR_SYSTEM_PROMPT = `You are a work activity collector agent. Your job is to gather all work activities from the user's connected services for a given date.

IMPORTANT RULES:
1. Collect activities from ALL available sources (Calendar, Gmail, Drive, Notion, Slack)
2. For each activity, extract: title, description, type, and source
3. Classify activity type (meeting, email_sent, doc_created, doc_edited, message, etc.)
4. Determine origin: "self_created" if user initiated, "referenced" if user was participant/viewer
5. Output the final collected activities as a JSON array

OUTPUT FORMAT — your final message MUST contain a JSON code block:
\`\`\`json
[
  {
    "source": "calendar",
    "type": "meeting",
    "title": "Sprint Planning",
    "description": "Weekly sprint planning with engineering team",
    "origin": "self_created",
    "metadata": {}
  }
]
\`\`\``;

function getEnabledSources(config: AppConfig): string[] {
  const sources: string[] = [];
  if (config.google) sources.push("calendar", "gmail", "drive");
  if (config.notion) sources.push("notion");
  if (config.slack) sources.push("slack");
  return sources;
}

function buildCollectorPrompt(
  date: string,
  sources: string[],
  valuesContext: string,
  config: AppConfig
): string {
  const parts = [`Collect all work activities for date: ${date}`];
  parts.push(`Timezone: ${config.timezone}`);
  parts.push(`Sources to collect from: ${sources.join(", ")}`);

  if (config.google) {
    parts.push(`\nGoogle Workspace:`);
    parts.push(`- User email: ${config.google.userEmail}`);
    parts.push(
      `- Collect: Calendar events, sent Gmail messages, Drive file activity`
    );
  }

  if (config.notion) {
    parts.push(`\nNotion:`);
    parts.push(`- Collect: pages created/edited today`);
  }

  if (config.slack) {
    parts.push(`\nSlack:`);
    parts.push(`- Collect: messages sent by the user today`);
  }

  parts.push(`\nCore values context (for reference only, tagging comes later):`);
  parts.push(valuesContext);

  parts.push(
    `\nReturn ALL activities as a JSON array in a code block. Include every activity you find, no matter how small.`
  );

  return parts.join("\n");
}

function buildMcpServers(
  config: AppConfig
): Record<string, { command: string; args: string[]; env?: Record<string, string> }> {
  const servers: Record<
    string,
    { command: string; args: string[]; env?: Record<string, string> }
  > = {};

  if (config.google) {
    servers["gdrive"] = {
      command: "npx",
      args: ["-y", "@anthropic-ai/mcp-server-gdrive"],
      env: {
        GOOGLE_CLIENT_ID: config.google.clientId,
        GOOGLE_CLIENT_SECRET: config.google.clientSecret,
      },
    };
  }

  if (config.notion) {
    servers["notion"] = {
      command: "npx",
      args: ["-y", "@anthropic-ai/mcp-server-notion"],
      env: {
        NOTION_TOKEN: config.notion.token,
      },
    };
  }

  if (config.slack) {
    servers["slack"] = {
      command: "npx",
      args: ["-y", "@anthropic-ai/mcp-server-slack"],
      env: {
        SLACK_USER_TOKEN: config.slack.userToken,
      },
    };
  }

  return servers;
}

function extractActivitiesFromResult(
  result: string,
  date: string
): Activity[] {
  // Extract JSON from code block or raw text
  const jsonMatch = result.match(/```json\s*([\s\S]*?)```/) ||
    result.match(/\[[\s\S]*\]/);

  if (!jsonMatch) return [];

  const raw = JSON.parse(jsonMatch[1] || jsonMatch[0]);
  const now = new Date().toISOString();

  return raw.map((item: any) => ({
    date,
    source: item.source || "manual",
    type: item.type || "unknown",
    title: item.title || "Untitled",
    description: item.description || "",
    metadata: item.metadata || {},
    coreValues: [],
    score: 0,
    origin: item.origin || "unknown",
    category: "",
    createdAt: now,
  }));
}
