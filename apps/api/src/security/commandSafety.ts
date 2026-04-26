const allowedCommands = new Set(["npm", "node", "npx", "tsx"]);
const blockedPatterns = ["rm -rf", "sudo", "chmod 777", "mkfs", "shutdown", "reboot", ":(){", "curl ", "wget ", "> /dev/", "dd if=", "powershell -enc"];

export function validateCommand(command: string) {
  const normalized = command.trim();
  for (const blocked of blockedPatterns) {
    if (normalized.includes(blocked)) return { ok: false, reason: `Blocked unsafe pattern: ${blocked}` };
  }

  const executable = normalized.split(/\s+/)[0];
  if (!allowedCommands.has(executable)) return { ok: false, reason: "Command is not in the safe allowlist." };

  return { ok: true };
}
