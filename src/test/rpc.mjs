/**
 * Shared MCP-over-stdio client helper for tests and smoke scripts.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function spawnServer(workspace) {
  const child = spawn("node", [path.join(REPO_ROOT, "dist/index.js")], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, POIETIC_MCP_WORKSPACE: workspace },
  });

  let buf = "";
  const pending = new Map();
  child.stdout.on("data", (chunk) => {
    buf += chunk.toString();
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });

  let nextId = 1;
  function rpc(method, params) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, (msg) => {
        if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
        else resolve(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  async function start() {
    await rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test", version: "0.0.0" },
    });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  }

  async function call(name, args) {
    const res = await rpc("tools/call", { name, arguments: args });
    if (res.result?.isError) throw new Error(`${name} failed: ${res.result.content[0].text}`);
    return JSON.parse(res.result.content[0].text);
  }

  function close() {
    child.kill();
  }

  return { rpc, call, close, start };
}
