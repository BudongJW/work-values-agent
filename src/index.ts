#!/usr/bin/env node

import "dotenv/config";
import { Command } from "commander";
import chalk from "chalk";
import ora from "ora";
import { loadConfig } from "./config.js";
import { collectActivities } from "./agents/collector.js";
import { analyzeActivities } from "./agents/analyzer.js";
import {
  generateDailyReport,
  generateWeeklyReport,
  exportToNotion,
} from "./agents/reporter.js";
import { upsertSelfEvaluation, getSelfEvaluations } from "./tools/database.js";

const program = new Command();

function today(): string {
  return new Date().toISOString().split("T")[0];
}

program
  .name("wva")
  .description(
    "Work Values Agent — AI-powered work activity tracker with customizable core values"
  )
  .version("0.1.0");

// ── collect ──────────────────────────────────────────────
program
  .command("collect")
  .description("Collect work activities from connected services")
  .option("-d, --date <date>", "Target date (YYYY-MM-DD)", today())
  .action(async (opts) => {
    const config = loadConfig();
    const spinner = ora(
      `Collecting activities for ${opts.date}...`
    ).start();

    try {
      const activities = await collectActivities(config, opts.date);
      spinner.succeed(
        `Collected ${activities.length} activities for ${opts.date}`
      );

      if (activities.length > 0) {
        console.log(chalk.dim("\nSources:"));
        const bySrc = activities.reduce(
          (acc, a) => {
            acc[a.source] = (acc[a.source] || 0) + 1;
            return acc;
          },
          {} as Record<string, number>
        );
        Object.entries(bySrc).forEach(([src, count]) => {
          console.log(chalk.dim(`  ${src}: ${count}`));
        });
        console.log(
          chalk.yellow(`\nRun "wva analyze -d ${opts.date}" to score activities`)
        );
      }
    } catch (err: any) {
      spinner.fail("Collection failed");
      console.error(chalk.red(err.message));
      process.exit(1);
    }
  });

// ── analyze ──────────────────────────────────────────────
program
  .command("analyze")
  .description("Analyze activities against core values")
  .option("-d, --date <date>", "Target date (YYYY-MM-DD)", today())
  .action(async (opts) => {
    const config = loadConfig();
    const spinner = ora(
      `Analyzing activities for ${opts.date}...`
    ).start();

    try {
      const { activities, summary } = await analyzeActivities(
        config,
        opts.date
      );
      spinner.succeed(`Analyzed ${activities.length} activities`);

      console.log(chalk.cyan("\n" + summary));
      console.log(
        chalk.yellow(`\nRun "wva report -d ${opts.date}" for full report`)
      );
    } catch (err: any) {
      spinner.fail("Analysis failed");
      console.error(chalk.red(err.message));
      process.exit(1);
    }
  });

// ── report ───────────────────────────────────────────────
program
  .command("report")
  .description("Generate a daily or weekly report")
  .option("-d, --date <date>", "Target date (YYYY-MM-DD)", today())
  .option("-w, --weekly", "Generate weekly report instead of daily")
  .option("--export", "Also export to Notion (if configured)")
  .action(async (opts) => {
    const config = loadConfig();
    const spinner = ora("Generating report...").start();

    try {
      const report = opts.weekly
        ? await generateWeeklyReport(config, opts.date)
        : await generateDailyReport(config, opts.date);

      spinner.succeed("Report generated");
      console.log("\n" + report);

      if (opts.export) {
        const exportSpinner = ora("Exporting to Notion...").start();
        const url = await exportToNotion(config, opts.date, report);
        if (url) {
          exportSpinner.succeed(`Exported to Notion: ${url}`);
        } else {
          exportSpinner.warn(
            "Notion export skipped (not configured or failed)"
          );
        }
      }
    } catch (err: any) {
      spinner.fail("Report generation failed");
      console.error(chalk.red(err.message));
      process.exit(1);
    }
  });

// ── evaluate ─────────────────────────────────────────────
program
  .command("evaluate")
  .description("Submit self-evaluation scores")
  .option("-d, --date <date>", "Evaluation period (YYYY-MM-DD)", today())
  .option(
    "-s, --scores <scores>",
    'Comma-separated value_key:score pairs (e.g., "ownership:4,impact:3")'
  )
  .action(async (opts) => {
    const config = loadConfig();

    if (!opts.scores) {
      // Show current evaluations and available values
      const evals = getSelfEvaluations(opts.date);
      console.log(chalk.bold(`\nSelf-Evaluation for ${opts.date}\n`));

      config.preset.values.forEach((v) => {
        const existing = evals.find((e) => e.valueKey === v.key);
        const score = existing ? `${existing.score}/5` : chalk.dim("—");
        console.log(`  ${v.name} (${v.key}): ${score}`);
      });

      console.log(
        chalk.yellow(
          `\nSubmit: wva evaluate -d ${opts.date} -s "${config.preset.values.map((v) => v.key + ":3").join(",")}"`
        )
      );
      return;
    }

    const pairs = opts.scores.split(",").map((p: string) => p.trim());
    const now = new Date().toISOString();

    for (const pair of pairs) {
      const [key, scoreStr] = pair.split(":");
      const score = parseInt(scoreStr, 10);
      if (!key || isNaN(score) || score < 1 || score > 5) {
        console.error(chalk.red(`Invalid: "${pair}" — use format key:score (1-5)`));
        continue;
      }
      upsertSelfEvaluation({
        period: opts.date,
        valueKey: key,
        score,
        comment: "",
        createdAt: now,
      });
    }

    console.log(chalk.green(`Saved ${pairs.length} evaluations for ${opts.date}`));
  });

// ── run (full pipeline) ──────────────────────────────────
program
  .command("run")
  .description("Run full pipeline: collect → analyze → report")
  .option("-d, --date <date>", "Target date (YYYY-MM-DD)", today())
  .option("--export", "Also export to Notion")
  .action(async (opts) => {
    const config = loadConfig();

    console.log(chalk.bold(`\n📋 Work Values Agent — ${opts.date}\n`));
    console.log(chalk.dim(`Preset: ${config.preset.name}`));
    console.log(chalk.dim(`Values: ${config.preset.values.length}`));
    console.log("");

    // Step 1: Collect
    const collectSpinner = ora("Step 1/3: Collecting activities...").start();
    const activities = await collectActivities(config, opts.date);
    collectSpinner.succeed(`Collected ${activities.length} activities`);

    if (activities.length === 0) {
      console.log(chalk.yellow("\nNo activities found. Check your .env configuration."));
      return;
    }

    // Step 2: Analyze
    const analyzeSpinner = ora("Step 2/3: Analyzing core values...").start();
    const { summary } = await analyzeActivities(config, opts.date);
    analyzeSpinner.succeed("Analysis complete");

    // Step 3: Report
    const reportSpinner = ora("Step 3/3: Generating report...").start();
    const report = await generateDailyReport(config, opts.date);
    reportSpinner.succeed("Report generated");

    console.log("\n" + report);

    if (opts.export) {
      const exportSpinner = ora("Exporting to Notion...").start();
      const url = await exportToNotion(config, opts.date, report);
      if (url) {
        exportSpinner.succeed(`Exported: ${url}`);
      } else {
        exportSpinner.warn("Notion export skipped");
      }
    }
  });

// ── info ─────────────────────────────────────────────────
program
  .command("info")
  .description("Show current configuration and connected services")
  .action(() => {
    const config = loadConfig();

    console.log(chalk.bold("\nWork Values Agent — Configuration\n"));
    console.log(`  Preset:   ${config.preset.name}`);
    console.log(`  Values:   ${config.preset.values.length}`);
    console.log(`  Timezone: ${config.timezone}`);
    console.log(`  Language: ${config.preset.language}`);
    console.log("");
    console.log(chalk.bold("Connected Services:"));
    console.log(
      `  Google:  ${config.google ? chalk.green("configured") : chalk.dim("not configured")}`
    );
    console.log(
      `  Notion:  ${config.notion ? chalk.green("configured") : chalk.dim("not configured")}`
    );
    console.log(
      `  Slack:   ${config.slack ? chalk.green("configured") : chalk.dim("not configured")}`
    );
    console.log("");
    console.log(chalk.bold("Core Values:"));
    config.preset.values.forEach((v) => {
      console.log(`  ${chalk.cyan(v.key)}: ${v.name} — ${v.description}`);
    });
  });

program.parse();
