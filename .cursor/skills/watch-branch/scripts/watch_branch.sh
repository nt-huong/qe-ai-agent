#!/bin/bash
# Watches branches on a Git server and shows a box on the Mac when new code arrives.
# Uses no AI. It keeps its own copy of the history and never touches your working folder.
#
#   watch_branch.sh on --repo <folder or URL> --branch <name> [--every <minutes>]
#   watch_branch.sh status | now | sample
#   watch_branch.sh off [--watch <branch or ID> | --all]
#   watch_branch.sh export --out <folder> [--watch <branch or ID>] [--since YYYY-MM-DD | --from <commit>|local]
#
# "check" is what the background job runs. Keep the code compatible with bash 3.2 (macOS).

set -u
umask 077
case "${LANG:-}" in *UTF-8 | *utf8) ;; *) LANG=en_US.UTF-8 ;; esac
export LANG
unset LC_ALL GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_ASKPASS SSH_ASKPASS
# The job cannot answer a login question, so Git must fail instead of asking.
export GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

ROOT="$HOME/.huong-merge-watcher"
WATCHES="$ROOT/watches"
LABEL=com.huong.merge-watcher
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
TAB=$'\t'
SEP=$'\037'
BOX_SECONDS=600
WARN_AFTER_MINUTES=240

# Never put in the diff that the AI reads: possible secrets and generated files.
HIDDEN=(':(glob)**/.env*' '*.pem' '*.key' '*.p12' '*.pfx' '*.jks' '*.keystore' '*.lock'
  '*package-lock.json' '*pnpm-lock.yaml' '*.min.js' '*.min.css' '*.map')

die() { echo "ERROR: $*"; exit 1; }
log() { mkdir -p "$ROOT" && echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >>"$ROOT/log.txt"; }
rd() { cat "$1/$2" 2>/dev/null; }
wr() { printf '%s\n' "$3" >"$1/$2.tmp" && mv "$1/$2.tmp" "$1/$2"; }
# LC_ALL=C: the macOS tools stop at text that is not valid UTF-8, for example an old commit message.
clean() { LC_ALL=C tr -d '\000-\010\013-\037\177'; }
clean_fields() { LC_ALL=C tr -d '\000-\010\013-\036\177'; }
no_login() { LC_ALL=C sed -E 's#(://)[^/@[:space:]]*@#\1#g'; }
lines() { LC_ALL=C grep -c ''; }
file_name() { printf '%s' "$1" | LC_ALL=C tr -c 'A-Za-z0-9._-' '-'; }
# The first line of a Git or ssh error says what went wrong, except for general warnings.
why() { no_login <"$1/error" | clean | LC_ALL=C grep -vE '^(\*\*|Warning|$)' | head -n 1; }
cut_text() { if [ "${#1}" -gt "$2" ]; then echo "${1:0:$2}..."; else echo "$1"; fi; }
count() { if [ "$1" -eq 1 ]; then echo "1 $2"; else echo "$1 ${3:-$2s}"; fi; }

# Git in the watcher's copy, with time limits so that a lost VPN connection cannot block the job.
g() {
  local repo="$1/repo.git" ssh
  shift
  ssh="$(git -C "$repo" config core.sshCommand)" || ssh=ssh
  GIT_SSH_COMMAND="$ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4" \
    git -C "$repo" -c core.quotepath=off -c http.lowSpeedLimit=100 -c http.lowSpeedTime=60 "$@"
}

watch_list() {
  local w
  for w in "$WATCHES"/*/; do [ -f "${w}branch" ] && echo "${w%/}"; done
}

# Prints the folder of one watch. Without a selector there must be exactly one.
pick() {
  local sel="$1" w found="" n=0
  while IFS= read -r w; do
    if [ -z "$sel" ] || [ "$sel" = "$(basename "$w")" ] || [ "$sel" = "$(rd "$w" branch)" ]; then
      found="$w"
      n=$((n + 1))
    fi
  done < <(watch_list)
  [ "$n" -eq 1 ] && echo "$found" && return 0
  if [ -z "$(watch_list)" ]; then
    echo "ERROR: NO WATCH. No branch is being watched yet." >&2
  else
    [ "$n" -eq 0 ] && echo "ERROR: '$sel' is not being watched. Choose one:" >&2
    [ "$n" -gt 1 ] && echo "ERROR: Several branches are being watched. Choose one:" >&2
    while IFS= read -r w; do
      echo "- $(basename "$w"): $(rd "$w" branch) of $(rd "$w" name)" >&2
    done < <(watch_list)
  fi
  return 1
}

lock() {
  local tries="$1"
  mkdir -p "$ROOT"
  while ! mkdir "$ROOT/lock" 2>/dev/null; do
    # A lock without a living owner is left over from a crash. After a restart of the Mac
    # another program can have the same process number, so an old lock does not count either.
    if ! kill -0 "$(rd "$ROOT/lock" pid)" 2>/dev/null; then
      sleep 1
      kill -0 "$(rd "$ROOT/lock" pid)" 2>/dev/null || rm -rf "$ROOT/lock"
      continue
    elif [ -n "$(find "$ROOT/lock" -maxdepth 0 -mmin +60 2>/dev/null)" ]; then
      rm -rf "$ROOT/lock"
      continue
    fi
    tries=$((tries - 1))
    [ "$tries" -le 0 ] && return 1
    sleep 1
  done
  echo $$ >"$ROOT/lock/pid"
  trap unlock EXIT
}
unlock() {
  rm -rf "$ROOT/lock"
  trap - EXIT
}

# ---------- Finding new code ----------

check_failed() {
  local fails
  fails=$(($(rd "$1" fails || echo 0) + 1))
  wr "$1" fails "$fails"
  log "$(basename "$1"): check failed ($fails): $(why "$1")"
  return 1
}

check_watch() {
  local w="$1" branch out tip seen
  branch="$(rd "$w" branch)"
  out="$(g "$w" ls-remote origin "refs/heads/$branch" 2>"$w/error")" || { check_failed "$w"; return 1; }
  tip="${out%%[[:space:]]*}"
  if [ -z "$tip" ]; then
    echo "The branch $branch no longer exists on the server." >"$w/error"
    check_failed "$w"
    return 1
  fi
  seen="$(rd "$w" seen)"
  if [ "$tip" != "$seen" ]; then
    g "$w" fetch -q --no-tags origin "+refs/heads/$branch:refs/heads/$branch" 2>"$w/error" || { check_failed "$w"; return 1; }
    tip="$(g "$w" rev-parse "refs/heads/$branch")" || return 1
    printf '%s\t%s\t%s\n' "$(date '+%Y-%m-%d %H:%M')" "$seen" "$tip" >>"$w/history"
    wr "$w" seen "$tip"
    log "$(basename "$w"): new code ${seen:0:9}..${tip:0:9}"
  fi
  wr "$w" fails 0
  wr "$w" last_ok "$(date '+%Y-%m-%d %H:%M')"
  rm -f "$w/warned"
}

# Prints the name of the merged branch, if the merge message has one.
source_branch() {
  local text="$1" re
  re="^Merge (remote-tracking )?branch '([^']+)'"
  [[ $text =~ $re ]] && { echo "${BASH_REMATCH[2]#origin/}"; return 0; }
  re='^Merge pull request #[0-9]+ from [^ /]+/([^[:space:]]+)' # GitHub
  [[ $text =~ $re ]] && { echo "${BASH_REMATCH[1]}"; return 0; }
  re='^Merged in ([^ ]+) \(pull request #[0-9]+\)' # Bitbucket Cloud
  [[ $text =~ $re ]] && { echo "${BASH_REMATCH[1]}"; return 0; }
  re='Merge in [^ ]+ from ([^ ]+) to [^ ]+' # Bitbucket Data Center
  [[ $text =~ $re ]] && { echo "${BASH_REMATCH[1]}"; return 0; }
  return 1
}

# Describes old..new. Writes the full facts to $w/facts.md and the short text to $w/box.txt.
describe() {
  local w="$1" old="$2" new="$3" branch name facts="$1/facts.md.tmp" box="$1/box.txt.tmp"
  local list files total nfiles sum c parents who subject src title ncommits n merges=0 entries=0 rewritten="" added removed path shown
  branch="$(rd "$w" branch)"
  name="$(rd "$w" name)"
  # The diff comes first: it can need the network, and everything else depends on it.
  files="$(g "$w" diff --numstat -M "$old" "$new" 2>"$w/error")" || return 1
  list="$(g "$w" log --first-parent --reverse --format="%H$SEP%P$SEP%an$SEP%s" "$old..$new" 2>"$w/error" | clean_fields)"
  total="$(g "$w" rev-list --count --no-merges "$old..$new")" || return 1
  nfiles="$(printf '%s' "$files" | lines)"
  g "$w" merge-base --is-ancestor "$old" "$new" || rewritten=1

  : >"$w/entries.md"
  : >"$w/entries.txt"
  while IFS="$SEP" read -r c parents who subject; do
    [ -n "$c" ] || continue
    # shellcheck disable=SC2206 # hashes only, split on purpose
    local p=($parents)
    # Skip a merge that only brings in code the branch already had.
    if [ "${#p[@]}" -eq 2 ] && g "$w" merge-base --is-ancestor "${p[1]}" "$old"; then continue; fi
    entries=$((entries + 1))
    n="$(g "$w" diff --name-only "${p[0]:-$c}" "$c" 2>"$w/error" | lines)"
    if [ "${#p[@]}" -gt 1 ]; then
      merges=$((merges + 1))
      ncommits="$(g "$w" rev-list --count --no-merges "$c" "^${p[0]}" "^$old")"
      src="$(source_branch "$(g "$w" log -1 --format=%B "$c" | clean)")" || src="$subject"
      title="$(cut_text "$src" 90), merged by $who"
      printf '\n### %s. %s\n- Merge commit: %s "%s"\n- %s, %s\n' "$entries" "$title" "${c:0:9}" "$subject" \
        "$(count "$ncommits" commit)" "$(count "$n" file)" >>"$w/entries.md"
      g "$w" log --no-merges --reverse --format='  - %h %s (%an)' "$c" "^${p[0]}" "^$old" | clean | head -n 100 >>"$w/entries.md"
      if [ "$entries" -le 4 ]; then
        echo "• $title ($(count "$ncommits" commit), $(count "$n" file))" >>"$w/entries.txt"
        shown=0
        while IFS= read -r title; do
          shown=$((shown + 1))
          [ "$shown" -le 3 ] && echo "     - $(cut_text "$title" 80)" >>"$w/entries.txt"
        done < <(g "$w" log --no-merges --reverse --format=%s "$c" "^${p[0]}" "^$old" | clean)
        [ "$ncommits" -gt 3 ] && echo "     - and $((ncommits - 3)) more" >>"$w/entries.txt"
      fi
    else
      printf '\n### %s. %s, by %s\n- Commit %s, not a merge commit (squash, rebase or direct push), %s\n' \
        "$entries" "$subject" "$who" "${c:0:9}" "$(count "$n" file)" >>"$w/entries.md"
      [ "$entries" -le 4 ] && echo "• $(cut_text "$subject" 90), by $who ($(count "$n" file))" >>"$w/entries.txt"
    fi
  done <<<"$list"

  sum="$(count "$total" commit), $(count "$nfiles" file) changed"
  [ "$merges" -gt 0 ] && sum="$(count "$merges" merge), $sum"
  {
    echo "$branch of $name has new code: $sum."
    echo
    cat "$w/entries.txt"
    [ "$entries" -gt 4 ] && echo "• and $((entries - 4)) more, see Open details"
    echo
    if [ -n "$rewritten" ]; then
      echo "The history of this branch was replaced (force push). Ask the developer before you pull."
    else
      echo "To get it:  git switch $branch && git pull"
    fi
  } >"$box"

  {
    echo "# New code in $branch ($name)"
    echo
    echo "- Range: ${old:0:9}..${new:0:9}"
    echo "- Found: $(date '+%Y-%m-%d %H:%M')"
    echo "- Total: $sum"
    if [ -n "$rewritten" ]; then
      echo "- The history was replaced (force push), so a normal \`git pull\` can fail or bring old code back. Ask the developer before you pull."
    else
      echo "- To get it: \`git switch $branch && git pull\`"
    fi
    echo "- For an explanation of the change and what to retest, run \`/summarize-merge\` in Cursor or Claude Code"
    echo
    echo "## What came in"
    cat "$w/entries.md"
    echo
    echo "## Files changed"
    printf '%s\n' "$files" | head -n 300 | while IFS="$TAB" read -r added removed path; do
      [ -n "$path" ] || continue
      if [ "$added" = "-" ]; then echo "- $path (binary)"; else echo "- $path (+$added -$removed)"; fi
    done
    [ "$nfiles" -gt 300 ] && echo "- and $((nfiles - 300)) more"
  } >"$facts"
  mv "$box" "$w/box.txt"
  mv "$facts" "$w/facts.md"
  rm -f "$w/entries.md" "$w/entries.txt"
  wr "$w" notice "$old$TAB$new"
}
# Prepares the text for everything that Huong has not seen yet. Fails if there is nothing new.
pending() {
  local w="$1" acked seen
  acked="$(rd "$w" acked)"
  seen="$(rd "$w" seen)"
  [ "$acked" = "$seen" ] && return 1
  [ "$(rd "$w" notice)" = "$acked$TAB$seen" ] && [ -s "$w/box.txt" ] && return 0
  describe "$w" "$acked" "$seen" || { check_failed "$w"; return 1; }
}

# ---------- The box on the screen ----------

# box <title> <text> <button>...  Prints the button that was pressed, or nothing if the box timed out.
box() {
  osascript - "$BOX_SECONDS" "$@" <<'APPLESCRIPT' 2>>"$ROOT/log.txt"
on run argv
  set waitTime to (item 1 of argv) as integer
  set theButtons to items 4 thru -1 of argv
  try
    tell me to activate
  end try
  set theResult to display dialog (item 3 of argv) with title (item 2 of argv) buttons theButtons with icon note giving up after waitTime
  if gave up of theResult then return ""
  return button returned of theResult
end run
APPLESCRIPT
}

notify() {
  local w="$1" acked seen answer
  acked="$(rd "$w" acked)"
  seen="$(rd "$w" seen)"
  answer="$(box "New code in $(rd "$w" branch)" "$(cat "$w/box.txt")" "Remind me later" "Open details" "OK")"
  case "$answer" in
    "Open details") cp "$w/facts.md" "$w/last-details.md" && open -t "$w/last-details.md" ;;
    OK) ;;
    *) return 0 ;; # shown again at the next check
  esac
  # "now" or another box may have moved it on while this box was open.
  [ "$(rd "$w" acked)" = "$acked" ] && wr "$w" acked "$seen"
}

warn_if_stuck() {
  local w="$1" fails every
  fails="$(rd "$w" fails)"
  every="$(rd "$ROOT" every)"
  [ $((${fails:-0} * ${every:-15})) -ge "$WARN_AFTER_MINUTES" ] || return 0
  [ -f "$w/warned" ] && return 0
  touch "$w/warned"
  box "Cannot check $(rd "$w" branch)" "The watcher could not check $(rd "$w" branch) of $(rd "$w" name) since $(rd "$w" last_ok). Are you connected to the company network (VPN)?

$(why "$w")" OK >/dev/null
}

# ---------- Commands ----------

cmd_check() {
  local w ready=""
  [ -d "$WATCHES" ] || exit 0
  lock 1 || exit 0
  while IFS= read -r w; do
    check_watch "$w" </dev/null
    pending "$w" </dev/null && ready="$ready$w"$'\n'
  done < <(watch_list)
  unlock
  date '+%Y-%m-%d %H:%M' >"$ROOT/last_run"
  tail -n 500 "$ROOT/log.txt" >"$ROOT/log.tmp" 2>/dev/null && cat "$ROOT/log.tmp" >"$ROOT/log.txt"
  rm -f "$ROOT/log.tmp"

  if [ -f "$ROOT/sample" ]; then
    rm -f "$ROOT/sample"
    box "New code in feature/test (sample)" "This is a sample. You will see a box like this when new code arrives.

• feature/devA, merged by Dev A (2 commits, 3 files)
     - Add voucher limit
     - Fix voucher text

To get it:  git switch feature/test && git pull" OK >/dev/null
  fi
  while IFS= read -r w; do
    [ -n "$w" ] && notify "$w"
  done <<<"$ready"
  while IFS= read -r w; do warn_if_stuck "$w"; done < <(watch_list)
}

cmd_now() {
  local w
  [ -n "$(watch_list)" ] || die "NO WATCH. No branch is being watched yet."
  lock 90 || die "Another check is still running. Try again in a minute."
  while IFS= read -r w; do
    if ! check_watch "$w" </dev/null; then
      echo "FAILED: $(rd "$w" branch) of $(rd "$w" name): $(why "$w")"
    elif pending "$w" </dev/null; then
      echo "NEW CODE:"
      cat "$w/box.txt"
      echo "DETAILS: $w/facts.md"
      wr "$w" acked "$(rd "$w" seen)"
    elif [ "$(rd "$w" acked)" = "$(rd "$w" seen)" ]; then
      echo "NO CHANGE: $(rd "$w" branch) of $(rd "$w" name). Last new code: $(tail -n 1 "$w/history" 2>/dev/null | cut -f1 | grep . || echo "none since $(rd "$w" since)")"
    else
      echo "FAILED: $(rd "$w" branch) of $(rd "$w" name): $(why "$w")"
    fi
  done < <(watch_list)
}

xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

start_job() {
  local every="$1" i
  mkdir -p "$(dirname "$PLIST")"
  cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$(xml "$ROOT/watch_branch.sh")</string><string>check</string></array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(xml "$(dirname "$(command -v git)")"):/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>LANG</key><string>en_US.UTF-8</string>
  </dict>
  <key>StartInterval</key><integer>$((every * 60))</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$(xml "$ROOT/log.txt")</string>
  <key>StandardErrorPath</key><string>$(xml "$ROOT/log.txt")</string>
</dict>
</plist>
EOF
  launchctl bootout "gui/$UID/$LABEL" 2>/dev/null
  rm -f "$ROOT/last_run"
  # macOS needs a moment to remove the old job before the new one can start.
  for i in 1 2 3 4 5; do
    launchctl bootstrap "gui/$UID" "$PLIST" 2>"$ROOT/launchctl.txt" && break
    [ "$i" -eq 5 ] && return 1
    sleep 1
  done
  for ((i = 0; i < 90; i++)); do
    [ -f "$ROOT/last_run" ] && return 0
    sleep 1
  done
  echo "The background job did not finish its first check within 90 seconds." >"$ROOT/launchctl.txt"
  return 1
}

# Uses the same login settings as the working folder, also when they come from a
# conditional include in ~/.gitconfig that does not apply to the watcher's copy.
copy_login_settings() {
  local folder="$1" copy="$2" key value a b
  while IFS= read -r key; do
    a="$(git -C "$folder" config --get-all "$key")"
    b="$(git -C "$copy" config --get-all "$key")"
    [ "$a" = "$b" ] && continue
    while IFS= read -r value; do git -C "$copy" config --add "$key" "$value"; done <<<"$a"
  done < <(git -C "$folder" config --name-only --list | grep -iE '^(core\.sshcommand|credential\.|http\.|url\.)' | sort -u)
}

# Gets the history without the file contents, so a big repository stays small here. Git then
# downloads only the files that change. If the server does not support that, get everything.
download() {
  local w="$1" ref="refs/heads/$2" file
  if g "$w" fetch -q --no-tags --filter=blob:none origin "+$ref:$ref"; then
    file="$(g "$w" ls-tree -r "$ref" | awk '$2 == "blob" { print $3; exit }')"
    [ -z "$file" ] || g "$w" cat-file blob "$file" >/dev/null && return 0
  fi
  log "$(basename "$w"): the server cannot send single files, getting the full history"
  g "$w" update-ref -d "$ref"
  rm -rf "$w/repo.git/objects/pack" "$w/repo.git/shallow"
  mkdir -p "$w/repo.git/objects/pack"
  git -C "$w/repo.git" config --unset remote.origin.promisor
  git -C "$w/repo.git" config --unset remote.origin.partialclonefilter
  g "$w" fetch -q --no-tags origin "+$ref:$ref"
}

cmd_on() {
  local repo="$PWD" branch="" every="" folder="" url remote name id w new="" n local_tip
  while [ $# -gt 0 ]; do
    case "$1" in
      --repo) repo="${2:-}" ;;
      --branch) branch="${2:-}" ;;
      --every) every="${2:-}" ;;
      *) die "Unknown option: $1" ;;
    esac
    [ $# -ge 2 ] || die "$1 needs a value."
    shift 2
  done
  [ "$(uname)" = Darwin ] || die "The background job works only on macOS."
  command -v git >/dev/null || die "Git is not installed."
  [ -n "$branch" ] || die "Which branch? Use --branch."
  branch="${branch#origin/}"
  git check-ref-format --branch "$branch" >/dev/null 2>&1 || die "'$branch' is not a valid branch name."
  [ -n "$every" ] || every="$(rd "$ROOT" every || echo 15)"
  case "$every" in '' | *[!0-9]*) die "--every needs a number of minutes." ;; esac
  every=$((10#$every))
  [ "$every" -ge 5 ] && [ "$every" -le 1440 ] || die "--every must be between 5 and 1440 minutes."

  if [ -d "$repo" ]; then
    folder="$(git -C "$repo" rev-parse --show-toplevel 2>/dev/null)" || die "$repo is not a Git repository."
    remote="$(git -C "$folder" config "branch.$branch.remote" || true)"
    [ -n "$remote" ] && [ "$remote" != . ] || remote=origin
    url="$(git -C "$folder" remote get-url "$remote" 2>/dev/null)" ||
      url="$(git -C "$folder" remote get-url "$(git -C "$folder" remote | head -n 1)" 2>/dev/null)" ||
      die "$folder has no Git server (remote)."
  else
    case "$repo" in *://* | *@*:*) url="$repo" ;; *) die "Folder not found: $repo" ;; esac
  fi
  name="${url%/}"
  name="${name##*[/:]}"
  name="${name%.git}"
  id="$(file_name "$name-$branch")-$(printf '%s %s' "$url" "$branch" | cksum | cut -d' ' -f1)"
  w="$WATCHES/$id"

  lock 90 || die "A check is still running. Try again in a minute."
  if [ ! -f "$w/branch" ]; then
    new=1
    rm -rf "$w"
    mkdir -p "$w"
    git init -q --bare "$w/repo.git" || die "Could not create the copy."
    git -C "$w/repo.git" config gc.auto 0 # keeps commits that a force push removed
    git -C "$w/repo.git" config remote.origin.url "$url"
  fi
  [ -n "$folder" ] && copy_login_settings "$folder" "$w/repo.git"
  if [ -n "$new" ]; then
    n="$(g "$w" ls-remote origin "refs/heads/$branch" 2>"$w/error")" || {
      echo "ERROR: LOGIN OR NETWORK. Git could not reach the server without asking for a login:"
      no_login <"$w/error" | tail -n 5
      rm -rf "$w"
      exit 1
    }
    if [ -z "$n" ]; then
      echo "ERROR: NO BRANCH. '$branch' is not on the server. Similar names:"
      g "$w" ls-remote origin 'refs/heads/*' | cut -f2 | sed 's#^refs/heads/##' | grep -iF -- "${branch##*/}" | head -n 10
      rm -rf "$w"
      exit 1
    fi
    if ! download "$w" "$branch" 2>"$w/error"; then
      echo "ERROR: Could not download the history:"
      no_login <"$w/error" | tail -n 5
      rm -rf "$w"
      exit 1
    fi
    n="$(g "$w" rev-parse "refs/heads/$branch")"
    wr "$w" seen "$n"
    wr "$w" acked "$n"
    wr "$w" since "$(date '+%Y-%m-%d %H:%M')"
    wr "$w" name "$name"
    wr "$w" branch "$branch" # last, because it marks the watch as complete
  fi
  [ -n "$folder" ] && wr "$w" folder "$folder"
  wr "$ROOT" every "$every"
  if ! [ "$0" -ef "$ROOT/watch_branch.sh" ]; then
    # Replace the file in one step, because a running job may still be reading the old one.
    { cp "$0" "$ROOT/watch_branch.tmp" && mv "$ROOT/watch_branch.tmp" "$ROOT/watch_branch.sh"; } || die "Cannot write to $ROOT."
  fi
  unlock

  echo "WATCHING: $branch of $name, every $every minutes"
  echo "LATEST: $(g "$w" log -1 --date=format-local:'%Y-%m-%d %H:%M' --format='%h "%s" by %an, %cd' "refs/heads/$branch" | clean)"
  if [ -n "$folder" ] && local_tip="$(git -C "$folder" rev-parse -q --verify "refs/heads/$branch")"; then
    if n="$(g "$w" rev-list --count "$local_tip..refs/heads/$branch" 2>/dev/null)"; then
      if [ "$n" -eq 0 ]; then echo "YOUR FOLDER: up to date"; else echo "YOUR FOLDER: $(count "$n" commit) behind"; fi
    else
      echo "YOUR FOLDER: has commits that are not on the server"
    fi
  fi
  if ! start_job "$every"; then
    echo "BACKGROUND: FAILED. $(tail -n 3 "$ROOT/launchctl.txt")"
    exit 1
  elif [ "$(rd "$w" fails)" != 0 ]; then
    echo "BACKGROUND: FAILED. The job runs, but it cannot reach the server: $(why "$w")"
    exit 1
  fi
  echo "BACKGROUND: OK"
}

cmd_status() {
  local w seen
  [ -n "$(watch_list)" ] || { echo "NO WATCH. No branch is being watched."; exit 0; }
  if launchctl print "gui/$UID/$LABEL" >/dev/null 2>&1; then
    echo "JOB: on, every $(rd "$ROOT" every) minutes, last run $(rd "$ROOT" last_run)"
  else
    echo "JOB: OFF. Run \"on\" again to start it."
  fi
  cmp -s "$0" "$ROOT/watch_branch.sh" || echo "UPDATE: the job uses another version of this script. Run \"on\" again to update it."
  while IFS= read -r w; do
    seen="$(rd "$w" seen)"
    echo "- $(rd "$w" branch) of $(rd "$w" name) ($(g "$w" config remote.origin.url | no_login))"
    echo "  ID: $(basename "$w")"
    echo "  Last good check: $(rd "$w" last_ok || echo never). At commit ${seen:0:9}. Last new code: $(tail -n 1 "$w/history" 2>/dev/null | cut -f1 | grep . || echo "none since $(rd "$w" since)")"
    [ "$seen" = "$(rd "$w" acked)" ] || echo "  Waiting for you: there is new code you have not confirmed yet"
    [ "$(rd "$w" fails || echo 0)" = 0 ] || echo "  PROBLEM: $(rd "$w" fails) failed checks in a row. $(why "$w")"
  done < <(watch_list)
}

cmd_sample() {
  launchctl print "gui/$UID/$LABEL" >/dev/null 2>&1 || die "The background job is off. Run \"on\" first."
  touch "$ROOT/sample"
  launchctl kickstart "gui/$UID/$LABEL" || die "Could not start the background job."
  echo "SAMPLE: a box titled \"New code in feature/test (sample)\" appears within a few seconds."
}

cmd_off() {
  local sel="" all="" w
  while [ $# -gt 0 ]; do
    case "$1" in
      --all) all=1; shift ;;
      --watch) sel="${2:-}"; [ -n "$sel" ] || die "--watch needs a value."; shift 2 ;;
      *) die "Unknown option: $1" ;;
    esac
  done
  if [ -z "$all" ]; then w="$(pick "$sel" 2>&1)" || { echo "$w"; exit 1; }; else w="$(watch_list)"; fi
  # Stops a running check or open box, so nothing writes to a folder that is being deleted.
  launchctl bootout "gui/$UID/$LABEL" 2>/dev/null
  while IFS= read -r sel; do
    case "$sel" in "$WATCHES"/?*) ;; *) continue ;; esac
    echo "STOPPED: $(rd "$sel" branch) of $(rd "$sel" name)"
    rm -rf "$sel"
  done <<<"$w"
  if [ -z "$(watch_list)" ]; then
    rm -f "$PLIST"
    echo "JOB: removed"
  elif start_job "$(rd "$ROOT" every)"; then
    echo "JOB: still on for the other branches"
  else
    die "The job did not start again: $(tail -n 3 "$ROOT/launchctl.txt")"
  fi
}

cmd_export() {
  local out="" sel="" since="" from="" w old="" new branch base d o n folder nhidden p
  local only=()
  while [ $# -gt 0 ]; do
    case "$1" in
      --out) out="${2:-}" ;;
      --watch) sel="${2:-}" ;;
      --since) since="${2:-}" ;;
      --from) from="${2:-}" ;;
      *) die "Unknown option: $1" ;;
    esac
    [ $# -ge 2 ] || die "$1 needs a value."
    shift 2
  done
  [ -n "$out" ] || die "Use --out <folder>."
  w="$(pick "$sel" 2>&1)" || { echo "$w"; exit 1; }
  branch="$(rd "$w" branch)"
  lock 90 || die "A check is still running. Try again in a minute."
  check_watch "$w" || echo "WARNING: could not reach the server, so the newest code may be missing: $(why "$w")"
  new="$(rd "$w" seen)"
  if [ -n "$from" ]; then
    if [ "$from" = local ]; then
      folder="$(rd "$w" folder)"
      from="$(git -C "${folder:-/nonexistent}" rev-parse -q --verify "refs/heads/$branch" 2>/dev/null)" || die "There is no local $branch in ${folder:-a known folder}."
    fi
    old="$(g "$w" rev-parse -q --verify "$from^{commit}" 2>/dev/null)" || die "Commit $from is not in $branch on the server."
  elif [ -n "$since" ]; then
    case "$since" in [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;; *) die "--since needs a date such as 2026-12-31." ;; esac
    while IFS="$TAB" read -r d o n; do
      [ "${d%% *}" \< "$since" ] || { old="$o"; break; }
    done < <(cat "$w/history" 2>/dev/null)
    d="$(rd "$w" since)"
    [ "${d%% *}" \> "$since" ] && echo "NOTE: this branch is only watched since $d."
  elif pending "$w"; then
    old="$(rd "$w" acked)"
  else
    IFS="$TAB" read -r old n < <(rd "$w" notice)
    [ -n "$old" ] && new="$n"
  fi
  [ -n "$old" ] && [ "$old" != "$new" ] || { echo "NOTHING NEW: no new code in $branch for that period."; exit 0; }

  o="$(rd "$w" notice)"
  describe "$w" "$old" "$new" || die "Could not read the change: $(why "$w")"
  mkdir -p "$out" || die "Cannot write to $out."
  base="$out/$(file_name "$(rd "$w" name)-$branch")-${new:0:9}"
  only=(.)
  for p in "${HIDDEN[@]}"; do
    case "$p" in ':(glob)'*) only+=(":(exclude,glob)${p#:(glob)}") ;; *) only+=(":(exclude)$p") ;; esac
  done
  g "$w" diff --no-color --no-ext-diff -M -U6 "$old" "$new" -- "${only[@]}" >"$base-change.diff" 2>"$w/error" ||
    die "Could not write the diff: $(why "$w")"
  grep -v '^- For an explanation' "$w/facts.md" >"$base-facts.md"
  nhidden="$(g "$w" diff --name-only "$old" "$new" -- "${HIDDEN[@]}")"
  [ -n "$nhidden" ] && printf '\n## Left out of the diff (possible secrets, lock and generated files)\n%s\n' "$nhidden" >>"$base-facts.md"
  # A custom period must not replace what the next box shows.
  [ -n "$o" ] && [ "$o" != "$(rd "$w" notice)" ] && { wr "$w" notice "$o"; rm -f "$w/box.txt"; }
  sed -n 's/^- Total: /CHANGE: /p' "$base-facts.md"
  echo "RANGE: $branch ${old:0:9}..${new:0:9}"
  echo "FACTS: $base-facts.md"
  echo "DIFF: $base-change.diff ($(lines <"$base-change.diff") lines)"
  echo "SUMMARY: $base-summary.md"
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  on | off | status | sample | now | check | export) "cmd_$cmd" "$@" ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
