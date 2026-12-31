import { appendFileSync } from "node:fs";

export default class E2eSummaryReporter {
  onBegin() { this.results = []; }
  onTestEnd(test, result) {
    this.results.push({ title: test.title, status: result.status });
  }
  onEnd() {
    if (!process.env.GITHUB_STEP_SUMMARY) return;
    const lines = ["### E2E results", "", ...this.results.map(({ title, status }) => `- ${status}: ${title}`), ""];
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  }
}
