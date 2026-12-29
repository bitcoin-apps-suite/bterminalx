# The Agents view (desktop only)

It shows every agent in this window: who needs you, who's working, who has finished.

**How it knows.** Programs tell it, with the open Program Status Protocol, OSC 7501 (revision 0.4, https://www.superlogical.com/rex/docs/build/program-status). Claude Code 2.1.351 and Codex 0.177.3 both send it once the terminal answers their question, in our tests of December 2026. Nothing reads the screen, and no settings file of anybody's is touched. An agent that doesn't report is "working" while it prints and "quiet" when it stops; we never claim to know more.

**What a report can do.** Move its own row between groups and add small print to it. It's a program's own words, so: the protocol's limits are enforced and a report that breaks one is dropped whole; text is shown as text with invisible and direction characters removed, under words of ours; the only thing a report gets sent back is the fixed answer `7501;?`, three times a second at most. A report made while nothing is running, by a file you printed say, is dropped after a moment. There is no Approve button anywhere: you answer in the terminal.

**New agent.** You choose a folder, Claude Code or Codex, what it should do, and whether it gets its own copy of the project (a git worktree beside the folder, on a branch of its own). The app then types that command into a new shell where you can see it. There's still no "run this" message: it uses the same typing as the keyboard. Your words go in single quotes, on one line, only for zsh and bash, after `--` so they can't be an option. It waits for the prompt, never adds a flag that skips permissions, and what's typed is fixed when you press Start. A copy isn't offered for a project whose settings aren't all on the safe list, and the project's hooks don't run while it's made. Branch and folder names keep only a-z, 0-9 and hyphens from your words.

**See changes.** The main process runs git to count changed files and show the difference since the agent started. Running git in a folder can run programs that folder names, so:
- git is started directly, never through a shell, from a fixed list of places; 5 seconds and 2 MB at most;
- a project may only have settings of its own that are on a short list of safe ones (addresses, branches, names, line endings). Any other setting and no changes are shown, and we say which. The settings are read through git itself, so a `.git` that points elsewhere is followed. Your own global settings still apply; the machine's don't;
- hooks, file-watchers, external diffs, text converters, submodules and fetching missing objects are switched off as well;
- git itself runs in a macOS sandbox where it can start nothing but itself, write nothing and reach no network, so a setting changed just after the check still runs nothing (it also means Git LFS files can't be compared);
- only for the folder you chose, or the copy made from it, worked out by main; the page can only name a shell number.

**Memory.** macOS's own figure for free memory; below 25% the New agent box says so first. It never stops you.

**The Dock** shows how many need you. No other notifications yet.

**Left out for now:** resuming agents after a restart, tidying away finished copies, other agents by name.
