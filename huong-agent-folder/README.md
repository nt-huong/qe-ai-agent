# One huong-agent folder for all projects (macOS)

`~/huong-agent` holds the only real copy of the agents and skills. `link.sh` puts links to them in `~/.cursor`, so Cursor can use them in every project.

```
~/huong-agent/
  agents/    the subagents
  skills/    the commands and huong-agent, which chooses the right subagent
  link.sh    makes the links
```

## Set up
1. Unpack the zip in your home folder, so that you have `~/huong-agent`.
2. In Terminal: `bash ~/huong-agent/link.sh`. The last line must be `DONE. Restart Cursor.`
3. Restart Cursor, open any project and type `/huong-agent analyst requirement @your-file`.

Your other files in `~/.cursor` are not touched. An earlier copy of one of these agents or skills is moved to `~/.huong-agent-link/backup`.

## Change the agents
| What you do | Then |
|---|---|
| Edit an agent or skill | Nothing. The link shows the new text. Start a new chat. |
| Add, rename or remove one | Run `bash ~/huong-agent/link.sh` again. For a new job, also add a row to the table in `skills/huong-agent/SKILL.md`, or huong-agent does not know it. |
| Move the folder | Run `link.sh` again from the new place. |

To let Cursor change its own agents, open `~/huong-agent` as the folder in Cursor and ask there. Then new files land in the right place.

If a program replaced a link in `~/.cursor` by a normal file, or created a new `huong-...` agent there, `link.sh` tells you and changes nothing. Then choose:
```
bash ~/huong-agent/link.sh add huong-bug-finder       # move the one in ~/.cursor into this folder
bash ~/huong-agent/link.sh discard huong-bug-finder   # keep the one in this folder
```

## Other commands
```
bash ~/huong-agent/link.sh status   # what is linked
bash ~/huong-agent/link.sh unlink   # remove the links, keep this folder
```

## Good to know
- **A newer zip overwrites your own edits.** Copy the folder first: `cp -R ~/huong-agent ~/huong-agent-before`.
- **Agents in a project win.** If a project has its own `.cursor/agents` with the same names, Cursor uses those. Delete them there to use this folder.
- **An agent or skill is missing in Cursor?** Run `link.sh status`. If all are linked, update Cursor: linked skills need version 2.5 or later, and some versions did not read linked agents. If that does not help, run `link.sh unlink` and copy `agents` and `skills` into `~/.cursor` instead.
- Do not name a file `AGENTS.md` inside a skill: Cursor adds such a file to every chat.
