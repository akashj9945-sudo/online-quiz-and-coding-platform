const express = require("express");
const fs = require("fs");
const { exec, spawn } = require("child_process");
const cors = require("cors");
const path = require("path");
const http = require("http");
const WebSocket = require("ws");
require("dotenv").config();
const mongoose = require("mongoose");
const authRoutes = require("./routes/auth");
const quizRoutes = require("./routes/quiz");

const app = express();
app.use(cors());
app.use(express.json());
// --- MongoDB connection for auth + quiz ---
mongoose
  .connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  })
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection error:", err.message));

// Auth + Quiz routes (REST)
app.use("/auth", authRoutes);
app.use("/quiz", quizRoutes);


const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const WORK_DIR = path.join(__dirname, "runtime");
if (!fs.existsSync(WORK_DIR)) {
  fs.mkdirSync(WORK_DIR);
}

// Detect main class name from Java source
function detectMainClassName(code) {
  if (!code) return "Main";
  // Prefer explicit public class
  let m = code.match(/public\s+class\s+([A-Za-z_]\w*)/);
  if (m && m[1]) return m[1];
  // Otherwise, pick first class that seems to have main method nearby
  m = code.match(/class\s+([A-Za-z_]\w*)[^{]*\{[\s\S]*?public\s+static\s+void\s+main\s*\(/);
  if (m && m[1]) return m[1];
  // Fallback
  return "Main";
}


function cleanJavaCode(code) {
  return (code || "")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
}

// Simple HTTP endpoint kept for compatibility (non-interactive mode if ever needed)
app.post("/run-java", (req, res) => {
  const rawCode = req.body.code || "";
  const code = cleanJavaCode(rawCode);
  const input = req.body.input || "";
  if (!code.trim()) {
    return res.json({ output: "No code received." });
  }
  const mainClass = detectMainClassName(code);
  const javaFile = path.join(WORK_DIR, mainClass + ".java");
  fs.writeFileSync(javaFile, code, "utf8");

  exec("javac " + mainClass + ".java", { cwd: WORK_DIR, timeout: 8000 }, (err, stdout, stderr) => {
    if (err || stderr) {
      return res.json({ output: stderr || String(err) });
    }
    const child = spawn("java", [mainClass], { cwd: WORK_DIR });
    let output = "";
    child.stdout.on("data", d => output += d.toString());
    child.stderr.on("data", d => output += d.toString());
    child.on("close", codeExit => {
      if (!output.trim()) {
        output = "(Program finished with exit code " + codeExit + " but no output)";
      }
      res.json({ output });
    });
    if (input && input.length) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
});

// WebSocket interactive Java runner
wss.on("connection", (ws) => {
  let child = null;

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch (e) {
      ws.send(JSON.stringify({ type: "error", data: "Invalid message" }));
      return;
    }

    if (msg.type === "start") {
      const rawCode = msg.code || "";
      const code = cleanJavaCode(rawCode);
      if (!code.trim()) {
        ws.send(JSON.stringify({ type: "error", data: "No code received." }));
        ws.send(JSON.stringify({ type: "end" }));
        return;
      }

      // detect main class and write code
      const mainClass = detectMainClassName(code);
      const javaFile = path.join(WORK_DIR, mainClass + ".java");
      try {
        fs.writeFileSync(javaFile, code, "utf8");
      } catch (e) {
        ws.send(JSON.stringify({ type: "error", data: "Failed to write file: " + e.message }));
        ws.send(JSON.stringify({ type: "end" }));
        return;
      }

      // compile
      ws.send(JSON.stringify({ type: "status", data: "Compiling..." }));
      exec("javac " + mainClass + ".java", { cwd: WORK_DIR, timeout: 8000 }, (err, stdout, stderr) => {
        if (err || stderr) {
          ws.send(JSON.stringify({ type: "output", data: (stderr || String(err)) + "\n" }));
          ws.send(JSON.stringify({ type: "error", data: "Compilation failed" }));
          ws.send(JSON.stringify({ type: "end" }));
          return;
        }

        // start program
        ws.send(JSON.stringify({ type: "status", data: "Running program..." }));
        child = spawn("java", [mainClass], { cwd: WORK_DIR });

        child.stdout.on("data", (chunk) => {
          ws.send(JSON.stringify({ type: "output", data: chunk.toString() }));
        });
        child.stderr.on("data", (chunk) => {
          ws.send(JSON.stringify({ type: "output", data: chunk.toString() }));
        });
        child.on("error", (e2) => {
          ws.send(JSON.stringify({ type: "output", data: "Error running program: " + e2.message + "\n" }));
          ws.send(JSON.stringify({ type: "error", data: "Runtime error" }));
          ws.send(JSON.stringify({ type: "end" }));
        });
        child.on("close", () => {
          ws.send(JSON.stringify({ type: "end" }));
        });
      });
    } else if (msg.type === "stdin") {
      if (child && child.stdin.writable) {
        child.stdin.write(msg.data || "");
      }
    }
  });

  ws.on("close", () => {
    if (child) {
      try {
        child.kill();
      } catch (e) {}
    }
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log("Java Compiler + WebSocket server running on port " + PORT);
});