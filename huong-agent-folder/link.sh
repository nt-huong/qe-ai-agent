#!/bin/bash
# Links the agents and skills in this folder into ~/.cursor, so Cursor can use them in every project.
# This folder stays the only real copy. Whatever is in the way is moved to ~/.huong-agent-link/backup, never deleted.
#
#   bash link.sh                 link everything; run it again after you add, rename or remove an agent or skill
#   bash link.sh status          show what is linked, change nothing
#   bash link.sh add <name>      move an agent or skill from ~/.cursor into this folder and link it
#   bash link.sh discard <name>  move the copy in ~/.cursor to the backup and link the one in this folder
#   bash link.sh unlink          remove the links; this folder stays as it is

set -u
HERE=$(cd "$(dirname "$0")" && pwd -P) || exit 1
CURSOR="$HOME/.cursor"
STATE="$HOME/.huong-agent-link"
LINKED="$STATE/linked.txt"   # what this script has linked before, one "agents/<file>" or "skills/<folder>" per line
BACKUP="$STATE/backup/$(date +%Y-%m-%d-%H%M%S)"

die() { echo "ERROR: $*" >&2; exit 1; }
here_items() {
  local f
  for f in "$HERE"/agents/*.md; do [ -f "$f" ] && echo "agents/$(basename "$f")"; done
  for f in "$HERE"/skills/*/; do [ -d "$f" ] && echo "skills/$(basename "$f")"; done
}
was_linked() { [ -f "$LINKED" ] && grep -qxF -- "$1" "$LINKED"; }
remember() {
  was_linked "$1" && return
  mkdir -p "$STATE" && echo "$1" >> "$LINKED" || die "Cannot write to $STATE."
}
# to_backup <root> <item> <name of the root in the backup>
to_backup() {
  mkdir -p "$BACKUP/$3/$(dirname "$2")" && mv "$1/$2" "$BACKUP/$3/$2" || die "Cannot move $1/$2 to $BACKUP."
}
make_link() {
  ln -s "$HERE/$1" "$CURSOR/$1" || die "Cannot create the link $CURSOR/$1."
  remember "$1"
}
# whole <agents|skills>: true if ~/.cursor/<part> already is this folder, so single links are not needed
whole() { [ -d "$CURSOR/$1" ] && [ "$(cd "$CURSOR/$1" && pwd -P)" = "$HERE/$1" ]; }
check_part() {
  local real
  whole "$1" && return
  if [ -L "$CURSOR/$1" ]; then
    die "$CURSOR/$1 is itself a link to $(readlink "$CURSOR/$1"). Remove that link (its files stay): rm \"$CURSOR/$1\" and run this again."
  fi
  [ -d "$CURSOR/$1" ] || return 0
  real=$(cd "$CURSOR/$1" && pwd -P)
  case "$real/" in "$HERE"/*) die "$CURSOR/$1 is inside $HERE. Move this folder out of ~/.cursor first." ;; esac
}
# state <item>: linked, missing, moved (an old link of this script), copy (same content), edited, other
state() {
  local at="$CURSOR/$1" from="$HERE/$1"
  if whole "$(dirname "$1")"; then echo linked
  elif [ -L "$at" ]; then
    if [ "$(readlink "$at")" = "$from" ]; then echo linked
    elif was_linked "$1"; then echo moved
    else echo other; fi
  elif [ ! -e "$at" ]; then echo missing
  elif diff -rq -x .DS_Store "$from" "$at" > /dev/null 2>&1; then echo copy
  elif was_linked "$1"; then echo edited
  else echo other; fi
}
name_of() { basename "$1" .md; }
# old_links: links in ~/.cursor to an agent or skill that this folder no longer has
old_links() {
  local at item
  for at in "$CURSOR"/agents/* "$CURSOR"/skills/*; do
    [ -L "$at" ] && [ ! -e "$at" ] || continue
    item="$(basename "$(dirname "$at")")/$(basename "$at")"
    case "$(readlink "$at")" in "$HERE"/*) echo "$item" ;; *) was_linked "$item" && echo "$item" ;; esac
  done
}
new_agents() {
  local at
  for at in "$CURSOR"/agents/huong-*.md; do
    [ -f "$at" ] && [ ! -L "$at" ] && [ ! -e "$HERE/agents/$(basename "$at")" ] && echo "agents/$(basename "$at")"
  done
}
# report: what needs a choice of the user. Returns 1 if a copy in ~/.cursor was changed.
report() {
  local item changed=0
  while IFS= read -r item; do
    [ -n "$item" ] && [ "$(state "$item")" = edited ] || continue
    changed=1
    echo "CHANGED: ~/.cursor/$item is no longer a link and differs from this folder. Choose which one to keep:"
    echo "  the one in ~/.cursor:  bash \"$HERE/link.sh\" add $(name_of "$item")"
    echo "  the one in this folder: bash \"$HERE/link.sh\" discard $(name_of "$item")"
  done <<< "$(here_items)"
  while IFS= read -r item; do
    [ -n "$item" ] || continue
    echo "NEW: ~/.cursor/$item is not in this folder. To move it in: bash \"$HERE/link.sh\" add $(name_of "$item")"
  done <<< "$(new_agents)"
  return $changed
}
summary() {
  local item agents=0 skills=0 all=0
  while IFS= read -r item; do
    all=$((all + 1))
    [ "$(state "$item")" = linked ] || continue
    case "$item" in agents/*) agents=$((agents + 1)) ;; *) skills=$((skills + 1)) ;; esac
  done <<< "$(here_items)"
  echo "$1: $agents agents and $skills skill folders are linked ($((agents + skills)) of $all)."
  [ $((agents + skills)) = "$all" ]
}
# pick <name>: the agent or skill with that name that is a normal file or folder in ~/.cursor
pick() {
  local name="${1%.md}" found=""
  case "$name" in ''|.*|*/*) die "Give the name of one agent or skill, for example huong-bug-finder." ;; esac
  [ -f "$CURSOR/agents/$name.md" ] && [ ! -L "$CURSOR/agents/$name.md" ] && ! whole agents && found="agents/$name.md"
  if [ -d "$CURSOR/skills/$name" ] && [ ! -L "$CURSOR/skills/$name" ] && ! whole skills; then
    [ -z "$found" ] || die "There is an agent and a skill named $name. Move one of them yourself."
    found="skills/$name"
  fi
  [ -n "$found" ] || die "~/.cursor has no agent or skill named $name of its own. If it is a link, it is already in this folder."
  ITEM="$found"
}

[ -d "$HERE/agents" ] && [ -d "$HERE/skills" ] || die "The folders agents and skills must be beside link.sh, in $HERE."
[ -n "$(here_items)" ] || die "There are no agents or skills in $HERE."

case "${1:-link}" in
  link)
    check_part agents; check_part skills
    mkdir -p "$CURSOR/agents" "$CURSOR/skills" || die "Cannot create $CURSOR."
    while IFS= read -r item; do
      [ -n "$item" ] || continue
      rm "$CURSOR/$item" && echo "REMOVED: the link $item, this folder no longer has it."
    done <<< "$(old_links)"
    while IFS= read -r item; do
      case "$(state "$item")" in
        missing) make_link "$item" ;;
        moved) rm "$CURSOR/$item" && make_link "$item" ;;
        copy) to_backup "$CURSOR" "$item" cursor; make_link "$item" ;;
        other) to_backup "$CURSOR" "$item" cursor; make_link "$item"
          echo "BACKUP: your earlier $item was different. It is now in $BACKUP/cursor/$item" ;;
      esac
    done <<< "$(here_items)"
    report
    if summary RESULT; then echo "DONE. Restart Cursor."; else echo "NOT DONE. See the lines above."; exit 1; fi ;;
  status)
    while IFS= read -r item; do
      now=$(state "$item")
      [ "$now" = linked ] || [ "$now" = edited ] || echo "NOT LINKED: $item"
    done <<< "$(here_items)"
    while IFS= read -r item; do [ -z "$item" ] || echo "OLD LINK: $item is no longer in this folder."; done <<< "$(old_links)"
    report
    summary STATUS || { echo "To link everything: bash \"$HERE/link.sh\""; exit 1; } ;;
  add)
    pick "${2:-}"
    [ -e "$HERE/$ITEM" ] && to_backup "$HERE" "$ITEM" folder
    mv "$CURSOR/$ITEM" "$HERE/$ITEM" || die "Cannot move $CURSOR/$ITEM to $HERE."
    make_link "$ITEM"
    [ -e "$BACKUP" ] && echo "BACKUP: the earlier version of this folder is in $BACKUP/folder/$ITEM"
    echo "DONE. $ITEM is in this folder and linked. Restart Cursor." ;;
  discard)
    pick "${2:-}"
    [ -e "$HERE/$ITEM" ] || die "This folder has no $ITEM, so there is nothing to link."
    to_backup "$CURSOR" "$ITEM" cursor
    make_link "$ITEM"
    echo "BACKUP: the copy from ~/.cursor is in $BACKUP/cursor/$ITEM"
    echo "DONE. $ITEM is linked to this folder. Restart Cursor." ;;
  unlink)
    count=0
    for part in agents skills; do
      if whole "$part"; then echo "NOTE: $CURSOR/$part is one link to the whole folder, not made by this script. To remove it: rm \"$CURSOR/$part\""; continue; fi
      for at in "$CURSOR/$part"/*; do
        [ -L "$at" ] || continue
        case "$(readlink "$at")" in "$HERE"/*) rm "$at" && count=$((count + 1)) ;; esac
      done
    done
    echo "DONE. $count links removed. This folder is unchanged. Earlier copies, if there were any, are in $STATE/backup." ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
