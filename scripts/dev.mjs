import { spawn, execSync } from "child_process";
import net from "net";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const aiOnly = process.argv.includes("--ai-only");

function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(500);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      resolve(false);
    });
  });
}

function freePortOnWindows(port) {
  if (process.platform !== "win32") return;
  try {
    const cmd = `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"`;
    execSync(cmd, { stdio: "ignore" });
  } catch {
    // Ignore cleanup errors
  }
}

function prefixOutput(stream, prefix, target) {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? "";
    for (const line of lines) {
      target.write(`[${prefix}] ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buf) target.write(`[${prefix}] ${buf}\n`);
  });
}

const children = [];

function launch(name, command, args, cwd) {
  const isWin = process.platform === "win32";
  const actualCmd = isWin && command === "npm" ? "cmd.exe" : command;
  const actualArgs = isWin && command === "npm" ? ["/c", "npm", ...args] : args;
  const proc = spawn(actualCmd, actualArgs, {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
  });
  prefixOutput(proc.stdout, name, process.stdout);
  prefixOutput(proc.stderr, name, process.stderr);
  proc.on("exit", (code) => {
    console.log(`[${name}] exited with code ${code}`);
  });
  children.push(proc);
  return proc;
}

function shutdown() {
  for (const child of children) {
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    } catch {
      // Ignore already exited
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

async function main() {
  const aiPythonWin = path.join(rootDir, "ai-service", ".venv", "Scripts", "python.exe");
  const aiPythonUnix = path.join(rootDir, "ai-service", ".venv", "bin", "python");
  const aiPython = fs.existsSync(aiPythonWin) ? aiPythonWin : fs.existsSync(aiPythonUnix) ? aiPythonUnix : "python";

  if (aiOnly) {
    freePortOnWindows(8000);
    launch("ai-service", aiPython, ["-m", "uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"], path.join(rootDir, "ai-service"));
    return;
  }

  const mongoUp = await isPortListening(27017);
  if (!mongoUp && process.platform === "win32") {
    const mongodExe = "C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe";
    if (fs.existsSync(mongodExe)) {
      console.log("[mongo] Starting MongoDB on port 27017...");
      const dbPath = path.join(rootDir, "data", "db");
      const logPath = path.join(rootDir, "data", "mongod.log");
      fs.mkdirSync(dbPath, { recursive: true });
      const mongoProc = spawn(mongodExe, ["--dbpath", dbPath, "--logpath", logPath, "--port", "27017"], {
        detached: true,
        stdio: "ignore",
      });
      mongoProc.unref();
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  for (const p of [4000, 8000, 8098]) {
    if (await isPortListening(p)) {
      console.log(`[dev] Port ${p} already in use; stopping previous listener...`);
      freePortOnWindows(p);
    }
  }

  console.log("🚀 Starting Farm Fusion 2.0 (AI Service :8000, Backend :4000, Frontend :8098)...");
  launch("ai-service", aiPython, ["-m", "uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"], path.join(rootDir, "ai-service"));
  launch("backend", "npm", ["run", "dev"], path.join(rootDir, "backend"));
  launch("frontend", "npm", ["run", "dev"], path.join(rootDir, "frontend"));
}

main().catch((err) => {
  console.error("Failed to start dev environment:", err);
  process.exit(1);
});
