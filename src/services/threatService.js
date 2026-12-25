import { analyzeUrl } from '../lib/analyzer.js';

/**
 * Mock scan API. The UI only calls scanUrl(), so Phase 2 can replace the body
 * with a real API request (e.g. POST /v1/scan) without touching components.
 * Never fetches or opens the submitted URL.
 */
export async function scanUrl(input) {
  // Analyze before waiting so invalid input fails immediately.
  const result = analyzeUrl(input);
  await new Promise((resolve) => setTimeout(resolve, 560));
  return {
    ...result,
    checkedAt: new Date().toISOString(),
  };
}
