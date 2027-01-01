const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const executable = process.platform === "win32" ? ["Scripts", "scrapling.exe"] : ["bin", "scrapling"];
const localScrapling = path.join(__dirname, "../../.tmp/sanctuary-ui-tools/venv", ...executable);
const [command, ...args] = existsSync(localScrapling)
  ? [localScrapling, "mcp"]
  : ["uvx", "--from", "scrapling[ai]==0.5.4", "scrapling", "mcp"];

const server = spawn(command, args, { stdio: "inherit", windowsHide: true });
server.on("error", (error) => {
  console.error(`Scrapling MCP could not start (${error.message}). Install uv so uvx is available on PATH.`);
  process.exitCode = 1;
});
server.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
