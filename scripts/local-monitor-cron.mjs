const secret = process.env.CRON_SECRET;
const baseUrl = (process.env.MONITOR_CRON_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const timestamp = new Date().toISOString();

if (!secret) {
  console.error(`${timestamp} ERROR: CRON_SECRET is not configured`);
  process.exit(1);
}

try {
  const response = await fetch(`${baseUrl}/api/cron/check-monitors`, {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(55_000),
  });
  const body = await response.text();
  console.log(`${timestamp} HTTP ${response.status}: ${body}`);
  if (!response.ok) process.exitCode = 1;
} catch (error) {
  console.error(`${timestamp} ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
