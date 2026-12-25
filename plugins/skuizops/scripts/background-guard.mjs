// Bash guard (run by bash-guard.mjs): subagents run every command in the foreground.
// A subagent that starts a background shell reports, then stays open waiting for that shell,
// so the orchestrator never sees it finish. The main session (no agent_id) is not affected.

export function backgroundViolation(input) {
  if (!input.agent_id || input.tool_input?.run_in_background !== true) return null;
  return "subagents run commands in the foreground. Run it again without run_in_background (raise timeout up to 600000 ms if it is long); start and stop any server it needs inside the same command.";
}
