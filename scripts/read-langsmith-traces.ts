// Operator-side diagnostic. See docs/observability.md for examples.
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const [command = "", ...args] = process.argv.slice(2);
const [identifier = "", option] = args;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const queryWindow = ["roots", "spans", "tool-results"].includes(command) && args.length === 2;
const trace = command === "trace" && uuid.test(identifier) &&
  (args.length === 1 || (args.length === 2 && args[1] === "--tool-results"));
const single = command === "run" && uuid.test(identifier) &&
  (args.length === 1 || (args.length === 2 && args[1] === "--payloads"));
if (!queryWindow && !trace && !single) throw Error("Usage: roots|spans|tool-results <UTC-start> <UTC-end> | trace <uuid> [--tool-results] | run <uuid> [--payloads]");

function timeRange() {
  const start = new Date(identifier), end = new Date(option ?? "");
  if (!args.every(value => value.endsWith("Z")) || !(start < end)) throw Error("Use an increasing UTC time range ending in Z.");
  return { min_start_time: start.toISOString(), max_start_time: end.toISOString() };
}
const window = queryWindow ? timeRange() : null;
const endpoint = new URL(process.env.LANGSMITH_ENDPOINT || "https://api.smith.langchain.com");
if (!["https://api.smith.langchain.com", "https://eu.api.smith.langchain.com"].includes(endpoint.origin) ||
    endpoint.username || endpoint.password) throw Error("Expected a LangSmith cloud endpoint.");
const key = process.env.LANGSMITH_API_KEY;
if (!key) throw Error("Missing LANGSMITH_API_KEY.");
const headers: Record<string,string> = { "x-api-key": key, accept: "application/json", "content-type": "application/json" };
if (process.env.LANGSMITH_WORKSPACE_ID) headers["X-Tenant-Id"] = process.env.LANGSMITH_WORKSPACE_ID;

function object(value: unknown): value is Record<string,unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
async function read(path: string, body?: Record<string,unknown>) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(new URL("/api/v2/" + path, endpoint), {
      method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error", signal: AbortSignal.timeout(60_000),
    });
    if (response.ok) {
      const page: unknown = await response.json();
      if (!object(page)) throw Error("Unexpected LangSmith response.");
      return page;
    }
    if (attempt >= 3 || (response.status !== 429 && response.status < 500)) {
      throw Error(`LangSmith ${path.split("?")[0]} returned HTTP ${response.status}.`);
    }
    const retrySeconds = Number(response.headers.get("retry-after")) || 2 ** attempt;
    if (retrySeconds > 60) throw Error(`LangSmith requested a retry after ${retrySeconds}s.`);
    await delay(1000 * retrySeconds);
  }
}
type Row = Record<string,unknown> & { id: string };
function items(page: Record<string,unknown>): Row[] {
  if (!Array.isArray(page.items) || !page.items.every((row: unknown): row is Row => object(row) && typeof row.id === "string")) {
    throw Error("Expected a LangSmith v2 items list with run or project IDs.");
  }
  return page.items;
}

const projectName = process.env.LANGSMITH_PROJECT || "PocketProducer";
const projects = await read("sessions?" + new URLSearchParams({ name: projectName }).toString());
const matching = items(projects).filter(project => project.name === projectName);
const project = matching[0];
if (!project || matching.length !== 1 || projects.next_cursor || !uuid.test(project.id)) {
  throw Error("Expected one matching tracing project.");
}
const fields = ["ID", "TRACE_ID", "NAME", "RUN_TYPE", "START_TIME", "END_TIME", "STATUS", "FEEDBACK_STATS"];
let rows;
let filename;
if (window) {
  const roots = command === "roots";
  const results = command === "tool-results";
  const byId = new Map<string,Row>();
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await read("runs/query", {
      project_ids: [project.id], ...window, page_size: results ? 100 : 500, cursor,
      ...(roots ? { is_root: true } : { trace_filter: 'eq(name, "native-construction")' }),
      ...(results ? { run_type: "TOOL" } : {}),
      selects: [...fields, ...(roots ? ["METADATA", "TAGS"] : results ? ["OUTPUTS"] : ["TOTAL_COST"])],
    });
    for (const row of items(page)) byId.set(row.id, row);
    if (page.next_cursor != null && typeof page.next_cursor !== "string") throw Error("Unexpected LangSmith page cursor.");
    cursor = page.next_cursor ?? undefined;
    if (cursor && seen.has(cursor)) throw Error("LangSmith returned a repeated page cursor.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  rows = [...byId.values()];
  filename = command + "-" + Object.values(window).join("_").replaceAll(":", "-");
} else {
  const params = new URLSearchParams({ project_id: project.id });
  for (const field of fields) params.append("selects", field);
  if (single) {
    params.append("selects", "ERROR_PREVIEW");
    if (args[1] === "--payloads") {
      params.append("selects", "INPUTS");
      params.append("selects", "OUTPUTS");
    }
    const row = await read(`runs/${identifier}?${params.toString()}`);
    if (row.id !== identifier) throw Error("Unexpected LangSmith run ID.");
    rows = [row];
    filename = identifier + (option ? "-run-payloads" : "-run");
  } else {
    if (args[1] === "--tool-results") {
      params.set("filter", 'eq(run_type, "tool")');
      params.append("selects", "OUTPUTS");
    }
    rows = items(await read(`traces/${identifier}/runs?${params.toString()}`));
    filename = identifier + (option ? "-tool-results" : "-spans");
  }
}
const directory = ".local/reviews/langsmith-v2/" + project.id;
await mkdir(directory, { recursive: true });
const file = directory + "/" + filename + ".json";
await writeFile(file, JSON.stringify(rows), { mode: 0o600 });
console.log(`Read ${rows.length} runs into ${file}`);
