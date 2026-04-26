import { execFile } from "child_process";
import { validateCommand } from "../security/commandSafety.js";

export function runSafeCommand(command: string) {
  const safety = validateCommand(command);
  if (!safety.ok) return Promise.resolve({ ok: false, output: "", error: safety.reason });

  const [file, ...args] = command.trim().split(/\s+/);
  return new Promise<{ ok: boolean; output: string; error?: string }>((resolve) => {
    execFile(file, args, { timeout: 120000, shell: false }, (error, stdout, stderr) => {
      if (error) resolve({ ok: false, output: stdout, error: stderr || error.message });
      else resolve({ ok: true, output: stdout || stderr });
    });
  });
}
