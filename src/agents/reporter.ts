import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AppConfig } from "../types.js";
import {
  getDailySummary,
  getActivitiesByDate,
  getActivitiesByRange,
  getSelfEvaluations,
} from "../tools/database.js";

/**
 * Reporter Agent
 * Generates formatted daily/weekly reports using Claude.
 */
export async function generateDailyReport(
  config: AppConfig,
  date: string
): Promise<string> {
  const summary = getDailySummary(date);
  const activities = getActivitiesByDate(date);
  const selfEvals = getSelfEvaluations(date);

  if (!summary && activities.length === 0) {
    return `No data available for ${date}. Run "wva collect --date ${date}" first.`;
  }

  const valuesMap = Object.fromEntries(
    config.preset.values.map((v) => [v.key, v.name])
  );
  const lang = config.preset.language === "ko" ? "Korean" : "English";

  const prompt = `Generate a daily work report.

## Date: ${date}
## Language: ${lang}

## AI Summary
${summary?.aiSummary || "Not yet analyzed"}

## Value Scores (AI)
${summary ? Object.entries(summary.valueScores).map(([k, v]) => `- ${valuesMap[k] || k}: ${v}/100`).join("\n") : "Not available"}

## Self-Evaluation Scores
${selfEvals.length > 0 ? selfEvals.map((e) => `- ${valuesMap[e.valueKey] || e.valueKey}: ${e.score}/5 — ${e.comment}`).join("\n") : "No self-evaluation submitted"}

## Activities (${activities.length} total)
${activities.map((a) => `- [${a.source}/${a.type}] ${a.title} (score: ${a.score}, values: ${a.coreValues.join(",")})`).join("\n")}

## Instructions
Create a well-formatted report with:
1. Executive summary (2-3 sentences)
2. Core value scorecard (table format with AI score and self-eval if available)
3. Gap analysis (where AI scores and self-eval differ significantly)
4. Top highlights
5. Suggestions for tomorrow

Use markdown formatting. Be encouraging but constructive.`;

  let report = "";

  for await (const message of query({
    prompt,
    options: {
      systemPrompt: `You are a professional work report generator. Create clear, actionable reports in ${lang}. Use markdown formatting.`,
      allowedTools: [],
      permissionMode: "dontAsk",
      maxTurns: 3,
    },
  })) {
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.result
    ) {
      report = message.result;
    }
  }

  return report || "Report generation failed.";
}

export async function generateWeeklyReport(
  config: AppConfig,
  endDate: string
): Promise<string> {
  // Calculate week start (Monday)
  const end = new Date(endDate);
  const dayOfWeek = end.getDay();
  const start = new Date(end);
  start.setDate(end.getDate() - ((dayOfWeek + 6) % 7)); // Monday
  const startDate = start.toISOString().split("T")[0];

  const activities = getActivitiesByRange(startDate, endDate);
  const valuesMap = Object.fromEntries(
    config.preset.values.map((v) => [v.key, v.name])
  );
  const lang = config.preset.language === "ko" ? "Korean" : "English";

  // Collect daily summaries for the week
  const dailySummaries: string[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const d = cursor.toISOString().split("T")[0];
    const summary = getDailySummary(d);
    if (summary) {
      dailySummaries.push(
        `### ${d}\n- Activities: ${summary.totalActivities}\n- Summary: ${summary.aiSummary}\n- Scores: ${JSON.stringify(summary.valueScores)}`
      );
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  const prompt = `Generate a weekly work report.

## Week: ${startDate} ~ ${endDate}
## Language: ${lang}
## Total Activities: ${activities.length}

## Daily Breakdown
${dailySummaries.join("\n\n") || "No daily data available"}

## Core Values
${config.preset.values.map((v) => `- ${v.key}: ${v.name}`).join("\n")}

## Instructions
Create a comprehensive weekly report with:
1. Week overview (3-4 sentences)
2. Core value trend analysis (which improved, which need attention)
3. Activity distribution by source and type
4. Top 5 achievements of the week
5. Focus areas for next week
6. Consistency score (% of working days with logged activities)

Use markdown with tables where appropriate.`;

  let report = "";

  for await (const message of query({
    prompt,
    options: {
      systemPrompt: `You are a professional weekly report generator. Identify trends and patterns across the week. Write in ${lang}. Use markdown.`,
      allowedTools: [],
      permissionMode: "dontAsk",
      maxTurns: 3,
    },
  })) {
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.result
    ) {
      report = message.result;
    }
  }

  return report || "Weekly report generation failed.";
}

/**
 * Export report to Notion (if configured)
 */
export async function exportToNotion(
  config: AppConfig,
  date: string,
  report: string
): Promise<string | null> {
  if (!config.notion?.exportPageId) {
    return null;
  }

  const prompt = `Create a Notion page with this report content.

Parent page ID: ${config.notion.exportPageId}
Page title: "${date} Work Values Report"

Report content (markdown):
${report}

Use the Notion MCP tools to create a child page under the parent and populate it with the report content.`;

  let notionUrl: string | null = null;

  for await (const message of query({
    prompt,
    options: {
      systemPrompt:
        "You are a Notion export agent. Create well-formatted Notion pages from report data.",
      allowedTools: ["mcp__notion__*"],
      permissionMode: "acceptEdits",
      mcpServers: {
        notion: {
          command: "npx",
          args: ["-y", "@anthropic-ai/mcp-server-notion"],
          env: { NOTION_TOKEN: config.notion.token },
        },
      },
      maxTurns: 10,
    },
  })) {
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.result
    ) {
      const urlMatch = message.result.match(
        /https:\/\/www\.notion\.so\/[^\s)]+/
      );
      if (urlMatch) notionUrl = urlMatch[0];
    }
  }

  return notionUrl;
}
