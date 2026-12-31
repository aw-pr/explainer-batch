#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

# Contract-test freeze gate for the dispatch contract.
#
# A contract test carries a frozen assertion block between two markers:
#
#   AUTOMETTA-CONTRACT-BEGIN card=<path-to-stage-card>
#   ... assertions ...
#   AUTOMETTA-CONTRACT-END
#
# A regression smoke that no stage card freezes instead declares:
#
#   AUTOMETTA-CONTRACT-NONE reason=<short reason>
#
# The matching stage card records the block digest on an "Assertions digest:"
# line. The block and the card cannot move independently: a changed assertion
# changes the digest, and a changed digest must be re-recorded in the card, or
# this gate rejects the change. See docs/dispatch-contract.md (Contract tests).
#
# Usage:
#   check-contract-test-gate.sh print <test-file>
#       Print sha256:<hex> of the test's frozen block, to paste into the
#       card's "Assertions digest" line.
#   check-contract-test-gate.sh
#       Compare the staged index with HEAD and gate that change set.
#       Exit non-zero on the first violation.
#   check-contract-test-gate.sh --worktree
#       Compare the working tree and index with HEAD, plus untracked candidates.
#   check-contract-test-gate.sh --verify-card <card>
#       Verify the named oracle even when unchanged, then gate worktree changes.
#   check-contract-test-gate.sh --check-claims <card>
#       Report opt-out contradictions on the card's claimed files at admission.
#
# The change gates also refuse new negated commands and bare [[ ]] tests
# that bash errexit ignores, including tests directly in a case arm. A test
# ending its arm is accepted when the case supplies the function or script
# status. Lines already dead on the comparison base are accepted.
# If ShellCheck is unavailable or fails, the gate notes this once and applies
# only the freeze checks. Use if cmd; then fail ...; fi,
# ! cmd || fail ... or [[ ... ]] || fail ... for assertions that must fail.

MARKER_BEGIN='AUTOMETTA-CONTRACT-BEGIN'
MARKER_END='AUTOMETTA-CONTRACT-END'
MARKER_NONE='AUTOMETTA-CONTRACT-NONE'
violation_suffix=

warn() { printf 'contract-gate: %s%s\n' "$*" "${violation_suffix:-}" >&2; }
die()  { warn "$*"; exit 1; }

# Frozen block = lines strictly between the two markers, read from stdin.
# Exit 3 if no BEGIN marker is present, exit 4 if more than one block.
# Exit 5 if the block is still open at the end of the input.
extract_block() {
  awk -v b="$MARKER_BEGIN" -v e="$MARKER_END" '
    index($0, b) { if (seen++) found_extra=1; inblk=1; next }
    index($0, e) { inblk=0; next }
    inblk        { print }
    END          {
      if (!seen) exit 3
      if (found_extra) exit 4
      if (inblk) exit 5
    }
  '
}

# Drain the writer even after a match so pipefail preserves its real status.
has_matching_line() {
  awk -v pattern="$1" '$0 ~ pattern { found=1 } END { exit !found }'
}

# Card path declared on the BEGIN marker line (card=<path>), read from stdin.
card_path_from_marker() {
  awk -v b="$MARKER_BEGIN" '
    !found && index($0, b) {
      for (i = 1; i <= NF; i++)
        if ($i ~ /^card=/) { sub(/^card=/, "", $i); print $i; found=1; break }
    }'
}

index_content() {
  git show ":$1"
}

# To-be-committed content of a path: the staged index entry if present,
# otherwise the working-tree file.
staged_content() {
  index_content "$1" 2>/dev/null || cat -- "$1"
}

working_content() {
  cat -- "$1"
}

card_paths_on_disk() {
  local card
  for card in stage-cards/*.md docs/stages/*.md examples/self-host/*.md; do
    if [ -f "$card" ]; then
      printf '%s\0' "$card"
    fi
  done
}

# Pair each "Test file:" path with the card that names it, as "<path>\t<card>".
test_file_declarations() {
  local reader="$1" card
  while IFS= read -r -d '' card; do
    "$reader" "$card" \
      | awk '
          /^[[:space:]]*-[[:space:]]+\*\*Test file:\*\*/ {
            line = $0
            gsub(/[*`]/, "", line)
            sub(/^.*Test file:[[:space:]]*/, "", line)
            print line
          }' \
      | tr ',' '\n' \
      | while IFS= read -r path; do
          path="$(printf '%s' "$path" \
            | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' \
                  -e 's/[[:space:]]*([^)]*)[[:space:]]*$//')"
          [ -n "$path" ] || continue
          case "$path" in
            None|'<<fill at dispatch>>'|'<<contract-test-path-or-None>>') continue ;;
          esac
          printf '%s\t%s\n' "$path" "$card"
        done
  done
}

naming_cards_for_test() {
  awk -F'\t' -v f="$1" '$1 == f && !seen[$2]++ { print $2 }'
}

opt_out_conflict() {
  local reader="$1" test="$2" card="$3" declared
  declared="$("$reader" "$card" | card_metadata opt-out)" || declared="${declared:-unreadable Assertions digest declaration}"
  [ -n "$declared" ] || return 1
  printf '%s: %s contradicts %s, which declares %s\n' "$test" "$MARKER_NONE" "$card" "$declared"
}

claims_card() {
  local card="$1" claim
  while IFS= read -r claim; do
    [[ "$card" == "$claim" ]] && return 0
    [ -d "$claim" ] || continue
    [[ "$claim" == . || "$card" == "$claim/"* ]] && return 0
  done
  return 1
}

cmd_check_claims() {
  [ "$#" -eq 1 ] || die "usage: check-contract-test-gate.sh --check-claims <card>"
  local claims test card conflict declarations declarations_loaded=0 status=0
  claims="$(card_metadata claims "$1")" || return $?
  while IFS= read -r test; do
    [ -f "$test" ] || continue
    has_matching_line "$MARKER_NONE" < "$test" || continue
    if [ "$declarations_loaded" -eq 0 ]; then
      declarations="$(card_paths_on_disk | test_file_declarations working_content)" || return $?
      declarations_loaded=1
    fi
    while IFS= read -r card; do
      [ -n "$card" ] || continue
      claims_card "$card" <<<"$claims" && continue
      if conflict="$(opt_out_conflict working_content "$test" "$card")"; then
        printf '%s. To amend, claim %s\n' "$conflict" "$card"
        status=1
      fi
    done < <(naming_cards_for_test "$test" <<<"$declarations")
  done <<<"$claims"
  return "$status"
}

# Digest the frozen block arriving on stdin. Uniform across print and gate so
# the two always agree on the same bytes.
digest_block() {
  local path="${1:-}" block rc=0
  block="$(extract_block)" || rc=$?
  case "$rc" in
    3) die "no $MARKER_BEGIN marker found" ;;
    4) die "${2:+$2: }more than one frozen block in file; one block per test" ;;
    5) die "${path:+$path: }no $MARKER_END marker found after $MARKER_BEGIN" ;;
  esac
  printf '%s' "$block" | shasum -a 256 | awk '{print "sha256:" $1}'
}

cmd_print() {
  [ -n "${1:-}" ] || die "usage: check-contract-test-gate.sh print <test-file>"
  [ -f "$1" ]     || die "no such file: $1"
  digest_block < "$1"
}

card_metadata() {
  python3 -I - "$@" 3<&0 <<'PYTHON'
import json
from os.path import normpath
from pathlib import Path
import re
import subprocess
import sys

none = re.compile(r"None(?:\s*\([^\n]*\)|\s*[:\-].*)?\.?", re.IGNORECASE)

def fail(message):
    print(f"contract-gate: {message}", file=sys.stderr)
    raise SystemExit(1)

def contract_section(text):
    sections = re.findall(r"^## Contract tests?[ \t]*\r?$(.*?)(?=^## |\Z)", text,
                          re.MULTILINE | re.DOTALL | re.IGNORECASE)
    if len(sections) > 1:
        raise ValueError("more than one Contract test section")
    return sections[0] if sections else None


def metadata_field(text, key, space=r"[^\S\n]*"):
    values = re.findall(rf"^{space}-?{space}{key}:{space}(.*?){space}$",
                        text.replace("*", "").replace("`", ""), re.MULTILINE)
    if len(values) > 1:
        raise ValueError(f"duplicate {key} declaration")
    return values[0] if values else ""


def parse_test_path(test):
    if not test or "," in test or "<<" in test:
        raise ValueError("missing or malformed Test file declaration")
    return re.sub(r"\s+\([^)]*\)\s*$", "", test)


def contract_declaration(text):
    section = contract_section(text)
    if section is None:
        return False, None, None

    # Preserve the named-oracle reader's handling of wrapped fields.
    test = metadata_field(section, "Test file", r"\s*")
    declared = metadata_field(section, "Assertions digest", r"\s*")
    if none.fullmatch(test or section.strip().replace("`", "")):
        if declared and not none.fullmatch(declared):
            raise ValueError("no-oracle card declares an assertions digest")
        return True, None, declared
    return True, parse_test_path(test), declared


mode = sys.argv[1]
if mode in ("digest", "opt-out", "test-path"):
    try:
        with open(3, encoding="utf-8") as card_input:
            text = card_input.read()
        section = contract_section(text)
        metadata = text if section is None else section
        if mode == "test-path":
            test = metadata_field(metadata, "Test file", r"\s*")
            if not none.fullmatch(test or metadata.strip().replace("`", "")):
                print(parse_test_path(test))
            raise SystemExit(0)
        declared = metadata_field(metadata, "Assertions digest")
    except ValueError as exc:
        if mode == "opt-out":
            print(exc)
        raise SystemExit(1)
    if mode == "digest" or not none.fullmatch(declared):
        print(declared)
    raise SystemExit(0)

card = Path(sys.argv[2]).resolve()
root = Path.cwd().resolve()
if not card.is_file():
    fail(f"stage card does not exist: {card}")
text = card.read_text(encoding="utf-8")

if mode == "claims":
    fields = re.findall(r"^[ \t]*(?:-[ \t]+)?(?:\*\*)?(?:Path claims|Scope):(?:\*\*)?[ \t]*(.*)$",
                        text, re.MULTILINE)
    entries = (entry.strip().strip("`") for field in fields for entry in field.split(","))
    claims = dict.fromkeys(normpath(entry) for entry in entries if entry)
    for claim in claims:
        path = root / claim
        if not Path(claim).is_absolute() and (path.is_file() or path.is_dir()) and path.resolve().is_relative_to(root):
            print(claim)
    raise SystemExit(0)

try:
    section, test, declared = contract_declaration(text)
except ValueError as exc:
    fail(str(exc))
if mode == "declaration":
    print(json.dumps([test, declared]))
    raise SystemExit(0)
if test is None:
    reason = "explicit no-oracle card" if section else "no Contract test section"
    print(f"contract-gate: named oracle NONE ({reason})")
    raise SystemExit(2)
else:
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", declared):
        fail("missing or malformed Assertions digest declaration")
    path = (root / test).resolve()
    if Path(test).is_absolute() or not path.is_relative_to(root):
        fail(f"test must be relative to the subscriber root: {test}")
    if not path.is_file():
        fail(f"named oracle does not exist: {test}")
    lines = path.read_text(encoding="utf-8").splitlines()
    begins = [i for i, line in enumerate(lines) if "AUTOMETTA-CONTRACT-BEGIN" in line]
    ends = [i for i, line in enumerate(lines) if "AUTOMETTA-CONTRACT-END" in line]
    if len(begins) != 1 or len(ends) != 1 or begins[0] >= ends[0]:
        fail(f"{test}: expected one complete frozen assertion block")
    if any("AUTOMETTA-CONTRACT-NONE" in line for line in lines):
        fail(f"{test}: named oracle cannot opt out of its frozen block")
    owners = re.findall(r"\bcard=(\S+)", lines[begins[0]])
    if len(owners) != 1:
        fail(f"{test}: marker needs one card=<path>")
    expected = card
    if not card.is_relative_to(root):
        # A dispatch may read its card from the subscriber's main checkout.
        result = subprocess.run(["git", "-C", str(card.parent), "rev-parse", "--show-toplevel"],
                                text=True, capture_output=True)
        if result.returncode:
            fail("external stage card is not in a subscriber checkout")
        expected = root / card.relative_to(Path(result.stdout.strip()).resolve())
    if (root / owners[0]).resolve() != expected.resolve():
        fail(f"{test}: marker belongs to {owners[0]}, not the supplied card")
    result = subprocess.run(["bash", sys.argv[3], "print", str(path)],
                            text=True, capture_output=True)
    actual = result.stdout.strip()
    print(f"contract-gate: named oracle {test}; declared={declared}; actual={actual}")
    if result.returncode or actual != declared:
        fail(f"{test}: named oracle digest mismatch")
    with open(4, "w", encoding="utf-8") as verified_path:
        print(normpath(test), file=verified_path)
PYTHON
}

cmd_verify_card() {
  local base=HEAD
  if [[ $# -eq 3 && "$2" == --base && "$3" =~ ^[a-f0-9]{40}$ ]]; then
    base="$3"
  elif [[ $# -ne 1 ]]; then
    die "usage: check-contract-test-gate.sh --verify-card <card> [--base <full-dispatch-sha>]"
  fi
  local rc=0 named_rc=0 named_test
  # Keep the checker's stdout visible while capturing the verified path.
  { named_test="$(card_metadata verify "$1" "$0" 4>&1 >&3)" || named_rc=$?; } 3>&1
  case "$named_rc" in
    0|2) ;;
    *) return "$named_rc" ;;
  esac
  if [ "$named_rc" -eq 2 ] && {
    [ "$(git rev-parse --is-inside-work-tree 2>/dev/null)" != true ] ||
      ! git rev-parse --verify HEAD >/dev/null 2>&1
  }; then
    printf 'contract-gate: no oracle and no worktree revision; change gate not applicable\n'
    return 0
  fi
  (cmd_gate worktree "$base" "$named_test") || rc=$?
  case "$rc" in
    0|2) printf 'contract-gate: combined card and worktree check PASS\n' ;;
    *)
      if [ -n "$named_test" ]; then
        printf 'contract-gate: named oracle %s PASS\n' "$named_test"
      fi
      return "$rc"
      ;;
  esac
}

read_gate_diff() {
  local status=0
  git diff --raw -z --no-abbrev -M --diff-filter=ACMR "$@" || status=$?
  # An empty record ends the stream and carries Git's exit status.
  printf '\0%s\0' "$status"
}

path_in_changes() {
  local path="$1" changed_path
  shift
  for changed_path in "$@"; do
    [[ "$path" != "$changed_path" ]] || return 0
  done
  return 1
}

new_ignored_assertions() {
  python3 -I - "$@" 3<&0 <<'PYTHON'
import json
import os
import re
import subprocess
import sys

bare_test = re.compile(rb"^([ \t]*)\[\[ .* \]\][ \t]*;?[ \t]*(?:#.*)?$")
directive = re.compile(rb"(#[ \t]*)shellcheck\b")
arm_test = re.compile(rb"^(?:[ \t]*|[ \t]*(?![ \t#]).*?\)[ \t]*)(![ \t]+|\[\[ )")
arm_terminator = re.compile(rb";;[ \t]*(?:#.*)?$")
bare_tail = re.compile(rb" \]\][ \t]*;?[ \t]*(?:#.*)?$")
case_word = re.compile(rb"\bcase\b")
esac_word = re.compile(rb"\besac\b")
arm_end = re.compile(rb"[ \t]*;?(?:[ \t]*(?:#[^\n]*)?\n)*[ \t]*(?:;;|esac\b)")
continuation = re.compile(rb"(?:[ \t]*\\\n)*")
separator = re.compile(rb";|(?<![<>&])&(?![>&])")
env = os.environ.copy()
env.pop("SHELLCHECK_OPTS", None)
bash_env = {key: value for key, value in env.items() if key not in ("BASH_ENV", "ENV")}


def ignored_lines(content):
    try:
        result = subprocess.run(
            ["shellcheck", "--shell=bash", "--norc", "--include=SC2251",
             "--format=json", "-"],
            input=directive.sub(rb"\1shell-check", content), capture_output=True, env=env)
        if result.returncode not in (0, 1):
            raise SystemExit(2)
        diagnostics = json.loads(result.stdout)
    except (OSError, ValueError):
        raise SystemExit(2)
    return {item["line"] for item in diagnostics if item["code"] == 2251}


def parses(content):
    result = subprocess.run(["bash", "--noprofile", "--norc", "-O", "extglob", "-n"],
                            input=content, capture_output=True, env=bash_env)
    return result.returncode == 0 and not result.stderr


def arm_boundary(before, after):
    # A fresh arm parses only at an arm boundary. The invalid variant
    # distinguishes shell syntax from text Bash does not parse as commands.
    return (parses(before + b";; (autometta_probe) " + after)
            and not parses(before + b";; ;; " + after))


def in_arm(content, start):
    before, after = content[:start], content[start:]
    # A reserved word in command position must be rejected. As an argument
    # on a continued line it would parse, even if inserting an arm did too.
    return arm_boundary(before, after) and not parses(before + b"then " + after)


def has_extra_command(command):
    for match in separator.finditer(command):
        prefix = command[:match.start()]
        if (len(prefix) - len(prefix.rstrip(b"\\"))) % 2:
            continue
        tail = command[match.end():]
        if match.group() == b";" and re.fullmatch(rb"[ \t]*(?:#.*)?", tail):
            continue
        if arm_boundary(b"case x in\n(x) " + prefix, tail + b"\n;;\nesac\n"):
            return True
    return False


def arm_line_end(content, start, line_end):
    match = arm_terminator.search(content, start, line_end)
    if match:
        delimiter = match.start()
        before, after = content[:delimiter], content[delimiter + 2:]
        if (parses(before + b";; (autometta_probe) : ;;" + after)
                and not parses(before + b";; ;;" + after)):
            return delimiter, True
    return line_end, bool(arm_end.match(content, line_end))


def bare_arm_test(command):
    # A bracket in a trailing comment or a guard's arguments cannot close
    # the conditional. Removing it leaves the shell syntax valid.
    for closing in re.finditer(rb" \]\]", command):
        if (bare_tail.fullmatch(command, closing.start())
                and not parses(command[:closing.start()] + b" autometta_probe"
                               + command[closing.end():] + b"\n")):
            return True
    return False


def case_span(content, start, end):
    # Close the arm at the probe and look for the esac that balances it.
    # Replacing just a keyword must break the syntax before it can be used
    # as an endpoint: occurrences in words, comments and strings still parse.
    for closer in esac_word.finditer(content, end):
        if not parses(content[:start] + b": ;; " + content[closer.start():]):
            continue
        if parses(content[:closer.start()] + b"autometta_probe" + content[closer.end():]):
            continue
        for opener in reversed(list(case_word.finditer(content, 0, start))):
            before = content[:opener.start()]
            if not parses(before + b"! :" + content[closer.end():]):
                continue
            if not parses(before + b"autometta_probe" + content[opener.end():]):
                return opener.start(), closer.end()
    return None


def ignored_arm_status(content, start, end, ends_arm, probe):
    while ends_arm:
        span = case_span(content, start, end)
        if span is None:
            return False
        start, end = span
        before, after = content[:start], content[end:]
        if not in_arm(content, start):
            # The projection may have removed a set -e inside the case.
            # Ask about the position here and check the original script below.
            line = before.count(b"\n") + 2
            if line not in ignored_lines(b"set -e\n" + before + b"! :" + after):
                return False
            break
        suffix = continuation.match(content, end).end()
        if content[suffix:].lstrip(b" \t").startswith((b"||", b"&&")):
            return False
        line_end = content.find(b"\n", suffix)
        if line_end == -1:
            line_end = len(content)
        command_end, ends_arm = arm_line_end(content, suffix, line_end)
        ends_arm = ends_arm and not has_extra_command(b"! :" + content[suffix:command_end])

    # In a dead position the assertion still needs to be an unhandled test
    # in a script using errexit. Keep the original script for that check.
    line = content.count(b"\n") + 2
    return line in ignored_lines(content + b"\n" + probe + b"\n:\n")


def arm_findings(content, original):
    if not case_word.search(content) or not esac_word.search(content):
        return {}
    found = {}
    offset = 0
    for number, line in enumerate(original, 1):
        line_start = offset
        offset += len(line) + 1
        match = arm_test.match(line)
        if not match:
            continue
        start = line_start + match.start(1)
        if not in_arm(content, start):
            continue
        end, ends_arm = arm_line_end(content, start, offset - 1)
        command = content[start:end]
        # A continued command can swallow the reserved word, for example
        # after an escaped newline or in a here-document body.
        if not parses(command + b"\n") or parses(command + b"\nthen\n"):
            continue
        if has_extra_command(command):
            continue
        bare = match.group(1) == b"[[ "
        if bare and not bare_arm_test(command):
            continue
        probe = b"! :" if bare else command
        if ignored_arm_status(content, start, end, ends_arm, probe):
            found[number] = "bare [[ ]] test" if bare else "negated command"
    return found


def findings(content):
    original = content.split(b"\n")
    transformed = original.copy()
    bare_lines = set()
    for index, line in enumerate(original):
        match = bare_test.fullmatch(line)
        if match:
            transformed[index] = match[1] + b"! :"
            bare_lines.add(index + 1)
    found = {number: "bare [[ ]] test" if number in bare_lines else "negated command"
             for number in ignored_lines(b"\n".join(transformed))}
    found.update(arm_findings(content, original))
    return [(number, original[number - 1], found[number]) for number in sorted(found)]


base, base_path = sys.argv[1:]
with open(3, "rb") as candidate:
    current = findings(candidate.read())
if current and base_path:
    result = subprocess.run(["git", "show", f"{base}:{base_path}"],
                            capture_output=True)
    if result.returncode:
        raise SystemExit(f"contract-gate: cannot read {base}:{base_path}")
    legacy = {line for _, line, _ in findings(result.stdout)}
else:
    legacy = set()

for number, line, kind in current:
    if line not in legacy:
        print(f"{number}: {kind} ignored by errexit")
PYTHON
}

cmd_gate() {
  local mode="$1" base="${2:-HEAD}" untracked f card recomputed declared violations=0
  local declarations naming_card naming_cards content reader source original_card original_digest owner_path
  local selected_declarations index_declarations conflict
  local raw status=1 i count=0
  local diff_args=() entry=() paths=() sources=() base_paths=()
  local named_test="${3:-}" violation_suffix=
  local assertion_findings=() assertion_count=0 findings finding shellcheck_failed=0

  case "$mode" in
    staged)
      diff_args=(--cached)
      content=staged_content
      ;;
    worktree)
      diff_args=("$base")
      content=working_content
      ;;
    *) die "internal error: unknown gate mode $mode" ;;
  esac

  while IFS= read -r -d '' raw; do
    if [ -z "$raw" ]; then
      IFS= read -r -d '' status || return 1
      break
    fi
    IFS=' ' read -r -a entry <<<"${raw#:}"
    IFS= read -r -d '' f || return 1
    source=
    if [[ "${entry[4]}" == R* ]]; then
      source="$f"
      IFS= read -r -d '' f || return 1
    elif [[ "$mode" == staged && "${entry[0]}" != "${entry[1]}" && "${entry[2]}" == "${entry[3]}" ]]; then
      continue
    fi
    paths[count]="$f"
    sources[count]="$source"
    if [[ "${entry[4]}" == A* ]]; then
      base_paths[count]=
    else
      base_paths[count]="${source:-$f}"
    fi
    count=$((count + 1))
  done < <(read_gate_diff "${diff_args[@]}")
  [ "$status" -eq 0 ] || return "$status"

  declarations="$(card_paths_on_disk | test_file_declarations "$content")" || return $?

  if [ "$mode" = worktree ]; then
    untracked="$(git ls-files --others --exclude-standard)" || return $?
    while IFS= read -r f; do
      [ -n "$f" ] || continue
      naming_card="$(awk -F'\t' -v f="$f" '$1 == f { print $2; exit }' <<<"$declarations")"
      case "$f" in
        scripts/*-smoke.sh) ;;
        *) [ -n "$naming_card" ] || continue ;;
      esac
      if [ "$count" -gt 0 ] && path_in_changes "$f" "${paths[@]}"; then
        continue
      fi
      paths[count]="$f"
      sources[count]=
      base_paths[count]=
      count=$((count + 1))
    done <<EOF
$untracked
EOF
  fi

  if [ "$count" -eq 0 ]; then
    if [ "$mode" = staged ]; then
      warn "no staged files to inspect; use --worktree for unstaged dispatch changes"
    else
      warn "no relevant changed files to inspect in the working tree"
    fi
    exit 2
  fi

  for ((i=0; i<count; i++)); do
    f="${paths[i]}"
    source="${sources[i]}"
    reader="$content"
    selected_declarations="$declarations"
    original_card=
    original_digest=
    if [ -n "$source" ]; then
      original_card="$(git show "$base:$source" | card_path_from_marker)" || return $?
      if [ "$mode" = staged ]; then
        reader=index_content
        if [ -z "${index_declarations+x}" ]; then
          index_declarations="$(git ls-files -z -- ':(glob)stage-cards/*.md' \
            ':(glob)docs/stages/*.md' ':(glob)examples/self-host/*.md' \
            | test_file_declarations "$reader")" || return $?
        fi
        selected_declarations="$index_declarations"
      fi
    fi

    naming_cards="$(naming_cards_for_test "$f" <<<"$selected_declarations")"
    naming_card="$(awk 'NF { print; exit }' <<<"$naming_cards")"
    case "$f" in
      scripts/*-smoke.sh) ;;
      *)
        if [[ -z "$naming_card" && "$source" != scripts/*-smoke.sh ]]; then
          [ -n "$original_card" ] || continue
          owner_path="$(git show "$base:$original_card" 2>/dev/null | card_metadata test-path)" || continue
          [ "$owner_path" = "$source" ] || continue
        fi
        ;;
    esac
    violation_suffix=
    if [[ -n "$named_test" && "$f" != "$named_test" ]]; then
      violation_suffix=' (not the named oracle)'
    fi

    if [[ "$f" == *.sh && "$shellcheck_failed" -eq 0 ]]; then
      if findings="$("$reader" "$f" | new_ignored_assertions "$base" "${base_paths[i]}")"; then
        while IFS= read -r finding; do
          [ -n "$finding" ] || continue
          assertion_findings[assertion_count]="$f:$finding$violation_suffix"
          assertion_count=$((assertion_count + 1))
        done <<<"$findings"
      elif [ "$?" -eq 2 ]; then
        shellcheck_failed=1
      else
        return 1
      fi
    fi

    if [ -n "$source" ]; then
      original_digest="$(git show "$base:$source" | digest_block "$source" 2>/dev/null)" || original_digest=
    fi

    if "$reader" "$f" | has_matching_line "$MARKER_NONE"; then
      if "$reader" "$f" | has_matching_line "$MARKER_BEGIN"; then
        warn "$f: cannot carry both $MARKER_NONE and $MARKER_BEGIN markers"
        violations=$((violations + 1)); continue
      fi

      if ! "$reader" "$f" | has_matching_line "^[[:space:]]*#[[:space:]]*${MARKER_NONE}[[:space:]]+reason=[^[:space:]]"; then
        warn "$f: $MARKER_NONE marker needs a reason=<text>"
        violations=$((violations + 1)); continue
      fi

      if [ -n "$original_digest" ]; then
        warn "$f: $MARKER_NONE cannot replace the frozen block from $source"
        violations=$((violations + 1)); continue
      fi

      while IFS= read -r card; do
        [ -n "$card" ] || continue
        if conflict="$(opt_out_conflict "$reader" "$f" "$card")"; then
          warn "$conflict"
          violations=$((violations + 1)); break
        fi
      done <<EOF
$naming_cards
EOF
      continue
    fi

    if "$reader" "$f" | has_matching_line "$MARKER_BEGIN"; then
      card="$("$reader" "$f" | card_path_from_marker)"
      if [ -z "$card" ]; then
        warn "$f: $MARKER_BEGIN marker has no card=<path>"
        violations=$((violations + 1)); continue
      fi

      recomputed="$("$reader" "$f" | digest_block "$f" "${source:+$f}")" || { violations=$((violations + 1)); continue; }
      if ! "$reader" "$card" >/dev/null 2>&1; then
        warn "$f: card $card does not exist"
        violations=$((violations + 1)); continue
      fi
      if [[ -n "$original_digest" && "$original_card" != "$card" ]]; then
        warn "$f: cannot change the frozen block's owner from ${original_card:-an undeclared card} to $card"
        violations=$((violations + 1)); continue
      fi
      declared="$("$reader" "$card" | card_metadata digest)" || declared=

      if [ -z "$declared" ]; then
        warn "$f: card $card has no 'Assertions digest' line"
        violations=$((violations + 1)); continue
      fi

      if [ "$recomputed" != "$declared" ]; then
        if path_in_changes "$card" "${paths[@]}"; then
          warn "$f: assertions changed but card $card still declares $declared (recomputed $recomputed); update the card's 'Assertions digest' line in this commit"
        else
          warn "$f: frozen assertions changed but their card $card is not in this commit (declared $declared, recomputed $recomputed)"
        fi
        violations=$((violations + 1)); continue
      fi
      if [ -n "$original_digest" ]; then
        if [[ "$recomputed" != "$original_digest" ]] && ! path_in_changes "$card" "${paths[@]}"; then
          warn "$f: frozen assertions changed but their card $card is not in this commit"
          violations=$((violations + 1)); continue
        fi
        owner_path="$("$reader" "$card" | card_metadata test-path)" || owner_path=
        if [ "$owner_path" != "$f" ]; then
          warn "$f: card $card must name the rename destination as its Test file"
          violations=$((violations + 1)); continue
        fi
      fi
      continue
    fi

    # No marker in this file. A file no card names as its contract test is
    # genuinely not this gate's business and is skipped, as before. A file a
    # card DOES name as its contract test is supposed to carry a frozen
    # block; its absence is a violation, not a skip -- that gap is the
    # fail-open defect this rewrite closes.
    if [ -n "$naming_card" ]; then
      warn "$f: no $MARKER_BEGIN marker found, but $naming_card names it as this stage's contract test"
    elif [ -n "$source" ]; then
      warn "$f: no $MARKER_BEGIN marker found after rename from $source"
    else
      warn "$f: no $MARKER_BEGIN marker found, but scripts/*-smoke.sh files are contract-test candidates"
    fi
    violations=$((violations + 1))
  done

  violation_suffix=
  if [ "$shellcheck_failed" -eq 1 ]; then
    warn "shellcheck unavailable or failed; skipped ignored-assertion checks"
  else
    for ((i=0; i<assertion_count; i++)); do
      warn "${assertion_findings[i]}"
    done
    violations=$((violations + assertion_count))
  fi
  [ "$violations" -eq 0 ] || die "$violations contract-test freeze violation(s); see messages above"
}

main() {
  case "${1:-}" in
    print)        shift; cmd_print "$@" ;;
    ""|--staged)  cmd_gate staged ;;
    --worktree)    cmd_gate worktree ;;
    --read-declaration) card_metadata declaration "$2" ;;
    --verify-card) shift; cmd_verify_card "$@" ;;
    --check-claims) shift; cmd_check_claims "$@" ;;
    *)             die "unknown argument: $1 (use 'print <file>', --staged, --worktree, --verify-card <card>, or --check-claims <card>)" ;;
  esac
}

main "$@"
