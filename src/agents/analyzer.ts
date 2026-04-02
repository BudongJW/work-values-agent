import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AppConfig, Activity } from "../types.js";
import {
  getActivitiesByDate,
  insertActivities,
  clearActivitiesByDate,
  upsertDailySummary,
} from "../tools/database.js";

/**
 * Analyzer Agent
 * Uses Claude to tag each activity with matching core values,
 * calculate scores, and generate a daily summary.
 */
export async function analyzeActivities(
  config: AppConfig,
  date: string
): Promise<{ activities: Activity[]; summary: string }> {
  const activities = getActivitiesByDate(date);

  if (activities.length === 0) {
    return { activities: [], summary: "No activities found for this date." };
  }

  const valuesJson = JSON.stringify(config.preset.values, null, 2);
  const activitiesJson = JSON.stringify(
    activities.map((a) => ({
      id: a.id,
      source: a.source,
      type: a.type,
      title: a.title,
      description: a.description,
      origin: a.origin,
    })),
    null,
    2
  );

  const prompt = `Analyze these work activities against the core values framework.

## Core Values
${valuesJson}

## Activities (${date})
${activitiesJson}

## Instructions
For EACH activity:
1. Identify which core values it demonstrates (can be multiple or none)
2. Assign a score 0-100 based on how strongly it reflects those values
3. Activities with origin "referenced" should get a 0.7x score multiplier
4. Categorize into a business domain (e.g., "engineering", "design", "communication", "planning")

Then generate:
- Per-value aggregate scores (0-100)
- A concise daily summary (2-3 sentences, in the language of the preset: ${config.preset.language === "ko" ? "Korean" : "English"})

## Output Format
Return a JSON code block:
\`\`\`json
{
  "analyzed_activities": [
    {
      "id": 1,
      "core_values": ["ownership", "impact"],
      "score": 85,
      "category": "engineering"
    }
  ],
  "value_scores": {
    "ownership": 78,
    "collaboration": 45
  },
  "daily_summary": "Today you focused on..."
}
\`\`\``;

  let analysisResult: any = null;

  for await (const message of query({
    prompt,
    options: {
      systemPrompt: ANALYZER_SYSTEM_PROMPT,
      allowedTools: [],
      permissionMode: "dontAsk",
      maxTurns: 5,
    },
  })) {
    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.result
    ) {
      analysisResult = extractAnalysis(message.result);
    }
  }

  if (!analysisResult) {
    return { activities, summary: "Analysis failed." };
  }

  // Update activities with analysis results
  const updatedActivities = activities.map((a) => {
    const analysis = analysisResult.analyzed_activities.find(
      (aa: any) => aa.id === a.id
    );
    if (analysis) {
      return {
        ...a,
        coreValues: analysis.core_values || [],
        score: analysis.score || 0,
        category: analysis.category || "",
      };
    }
    return a;
  });

  // Save updated activities
  clearActivitiesByDate(date);
  insertActivities(updatedActivities);

  // Save daily summary
  const highlights = updatedActivities
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  upsertDailySummary({
    date,
    totalActivities: updatedActivities.length,
    valueScores: analysisResult.value_scores || {},
    highlights,
    aiSummary: analysisResult.daily_summary || "",
    collectedAt: new Date().toISOString(),
  });

  return {
    activities: updatedActivities,
    summary: analysisResult.daily_summary,
  };
}

const ANALYZER_SYSTEM_PROMPT = `You are a work activity analyzer. Your job is to evaluate work activities against a set of core values and produce structured analysis.

Rules:
- Be fair and consistent in scoring
- An activity can match 0-3 core values
- Score range: 0 (no relevance) to 100 (perfect alignment)
- Apply 0.7x multiplier for "referenced" origin activities
- Generate aggregate value scores as weighted averages
- Write summaries that are encouraging but honest`;

function extractAnalysis(result: string): any {
  const jsonMatch =
    result.match(/```json\s*([\s\S]*?)```/) || result.match(/\{[\s\S]*\}/);

  if (!jsonMatch) return null;
  return JSON.parse(jsonMatch[1] || jsonMatch[0]);
}
