import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const SERVER_ENTRY = path.resolve(ROOT, "mcp-server/dist/index.js");

function createMcpClient() {
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    stdio: ["pipe", "pipe", "pipe"]
  });

  let nextId = 1;
  let buffer = "";
  const pending = new Map();

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    }
  });

  let stderrBuf = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderrBuf += chunk;
  });

  const request = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method}. stderr=${stderrBuf}`));
      }, 15000);
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });

  const notify = (method, params = {}) => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  };

  return { request, notify, close: () => child.kill() };
}

async function main() {
  const client = createMcpClient();
  try {
    await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ggbi-ci-smoke", version: "1.0.0" }
    });
    client.notify("notifications/initialized", {});

    const toolsResp = await client.request("tools/list");
    const toolNames = toolsResp.tools.map((t) => t.name);
    if (toolNames.length !== 16) {
      throw new Error(`Expected 16 MCP tools, got ${toolNames.length}: ${toolNames.join(", ")}`);
    }
    if (!toolNames.includes("validate_v5_visual_integrity")) {
      throw new Error("Missing tool: validate_v5_visual_integrity");
    }

    for (const [relDir, expectedCount] of [
      ["visuals/ggbi-studio", 60],
      ["starter-templates/ggbi-visual-skeleton", 26]
    ]) {
      const callResp = await client.request("tools/call", {
        name: "validate_v5_visual_integrity",
        arguments: { visualDir: path.resolve(ROOT, relDir) }
      });
      const parsed = JSON.parse(callResp.content[0].text);
      if (!parsed.passed || parsed.issueCount !== 0 || parsed.checkedPresetCount !== expectedCount) {
        throw new Error(`Integrity failed for ${relDir}: ${JSON.stringify(parsed)}`);
      }
      console.log(`PASS validate_v5_visual_integrity(${relDir}): layout=${parsed.layoutDetected}, presets=${parsed.checkedPresetCount}, issues=0`);
    }

    const presetsResp = await client.request("tools/call", {
      name: "list_ggbi_presets",
      arguments: {}
    });
    const presets = JSON.parse(presetsResp.content[0].text);
    if (!Array.isArray(presets) || presets.length !== 60) {
      throw new Error(`Expected 60 presets from list_ggbi_presets, got ${presets?.length}`);
    }

    console.log(`PASS ggbi-mcp-server v4.0 stdio smoke: ${toolNames.length} tools, ${presets.length} presets`);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error("MCP smoke test FAILED:", err);
  process.exit(1);
});
