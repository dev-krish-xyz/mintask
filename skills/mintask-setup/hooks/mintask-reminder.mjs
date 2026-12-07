#!/usr/bin/env node
// Claude Code Stop hook for mintask ticket tracking.
//
// When a turn changed files in a repo whose instruction file has a
// `mintask project: KEY` line, but ran no `mt` command that updates a ticket,
// this blocks the stop once and asks the agent to update the board first.
// It never blocks twice in a row, never blocks in other repos, and any error
// lets the agent finish. Set MINTASK_REMINDER=off to turn it off.

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const INSTRUCTION_FILES = ["CLAUDE.md", "CLAUDE.local.md", path.join(".claude", "CLAUDE.md"), "AGENTS.md", "GEMINI.md"]
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"])
const MT_UPDATE = /(^|[\s;&|(`])(?:mt|\S*mt\.mjs)\s+(?:move|note|add|edit|link|import|rm)\b/

function readStdin() {
  try {
    return JSON.parse(fs.readFileSync(0, "utf8") || "{}")
  } catch {
    return {}
  }
}

// Walks up from `start` to the repo root, looking for a mintask project line.
export function findProject(start) {
  let dir = path.resolve(start)
  for (;;) {
    for (const name of INSTRUCTION_FILES) {
      let text
      try {
        text = fs.readFileSync(path.join(dir, name), "utf8")
      } catch {
        continue
      }
      const match = text.match(/mintask project:\s*([A-Za-z]{2,6})\b/)
      if (match) return { key: match[1].toUpperCase(), root: dir }
    }
    const parent = path.dirname(dir)
    if (fs.existsSync(path.join(dir, ".git")) || parent === dir) return null
    dir = parent
  }
}

function isUserPrompt(entry) {
  if (entry.type !== "user" || entry.isMeta || entry.isSidechain) return false
  const content = entry.message?.content
  if (typeof content === "string") return true
  return Array.isArray(content) && content.some((block) => block.type === "text") && !content.some((block) => block.type === "tool_result")
}

// Returns the tool calls made since the user's last prompt.
export function toolCallsThisTurn(transcriptText) {
  const lines = transcriptText.split("\n")
  const calls = []
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i]) continue
    let entry
    try {
      entry = JSON.parse(lines[i])
    } catch {
      continue
    }
    if (isUserPrompt(entry)) break
    if (entry.type !== "assistant" || entry.isSidechain || !Array.isArray(entry.message?.content)) continue
    for (const block of entry.message.content) {
      if (block.type === "tool_use") calls.push({ name: block.name, input: block.input ?? {} })
    }
  }
  return calls
}

// True when git ignores the file (private notes, plans, scratch), so it never
// lands in a commit. Any git error counts as not ignored.
export function isGitIgnored(relative, root) {
  try {
    execFileSync("git", ["check-ignore", "-q", "--", relative], { cwd: root, stdio: "ignore", timeout: 2000 })
    return true
  } catch {
    return false
  }
}

// True for files in the repo that count as work. Edits to the instruction
// files themselves (for example during setup) and to git-ignored files (for
// example planning notes) are not work on a ticket.
function isWorkFile(file, root) {
  const relative = path.relative(root, path.resolve(root, file))
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) return false
  return !INSTRUCTION_FILES.includes(relative) && !isGitIgnored(relative, root)
}

export function decide(input, transcriptText) {
  if (process.env.MINTASK_REMINDER === "off" || input.stop_hook_active) return null
  const project = findProject(input.cwd || process.cwd())
  if (!project) return null
  const calls = toolCallsThisTurn(transcriptText)
  const edited = calls.some((call) => {
    const file = call.input.file_path ?? call.input.notebook_path
    return EDIT_TOOLS.has(call.name) && typeof file === "string" && isWorkFile(file, project.root)
  })
  if (!edited) return null
  const updated = calls.some((call) => call.name === "Bash" && MT_UPDATE.test(String(call.input.command ?? "")))
  if (updated) return null
  return {
    decision: "block",
    reason:
      `This turn changed files in a repo tracked in mintask project ${project.key}, but no ticket was updated. ` +
      "Before finishing, bring the board up to date using the mintask-setup skill: " +
      "move the ticket you worked on (in_progress when started, in_review with a note on what changed and how it was tested when ready for the user; done only after the user approves), " +
      "move put-off work to backlog with the reason, and file new work you found as tickets. " +
      "If this change needs no ticket, say so in one line and finish.",
  }
}

function main() {
  const input = readStdin()
  let transcript = ""
  try {
    transcript = input.transcript_path ? fs.readFileSync(input.transcript_path, "utf8") : ""
  } catch {
    return
  }
  const result = decide(input, transcript)
  if (result) process.stdout.write(JSON.stringify(result))
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("mintask-reminder.mjs")) {
  try {
    main()
  } catch {
    // Never stop the agent because of a bug in the reminder.
  }
}
