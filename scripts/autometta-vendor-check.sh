#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

# Autometta vendor freshness check.
#
# Compares the Autometta templates and scripts vendored into this repo against
# the canonical Autometta checkout on this machine, and reports any that have
# drifted. Run it after a `git pull` of the Autometta source, or as a
# pre-flight before an orchestrator session, to confirm the vendored contract
# is still current. It reads the provenance stamp (.autometta-vendor) to learn
# which sha this copy came from, takes the file set from upstream's single
# definition (scripts/vendor-set.sh), then content-hashes each file.
#
# The set comes from upstream rather than from the stamp on purpose. A stamp
# records the set as it stood when the copy was made, so a file added upstream
# since then would never be looked at, and this check would call a repo current
# that was in fact missing part of the contract. A file in the stamp that
# upstream has since retired is reported as RETIRED and is not drift.
#
# Canonical source resolution, first hit wins: $AUTOMETTA_ROOT, then
# ~/repos/autometta.
#
# A template's `<<placeholder>>` slots are meant to be filled downstream, so a
# file differing from upstream only in filled placeholders is reported as
# FILLED rather than DRIFT. `autometta refresh-repo` preserves such a file
# rather than overwriting the fill.
#
# A fill can still introduce a field the tick's single verifier refuses, which
# file comparison alone would accept. So the local verifier template is also
# handed, once, to the upstream renderer's own guard
# (`spawn-verifier.sh --check-template=...`). A refusal makes the template
# DRIFT; a renderer that cannot answer leaves the check unable to vouch for it.
# The probe also runs in an unstamped copy, which still exits on the missing
# stamp.
#
# Exit 0 if every vendored file matches upstream (or differs only in filled
# placeholders), 1 if any drifted or went missing, 2 on a setup problem (no
# stamp, no source checkout, single verifier validation unavailable).

stamp=".autometta-vendor"
verifier_template="templates/verifier-prompt.md"
warn() { printf 'vendor-check: %s\n' "$*" >&2; }

stamp_missing=0
[ -f "$stamp" ] || { warn "no $stamp in this repo; was Autometta vendored here?"; stamp_missing=1; }

src="${AUTOMETTA_ROOT:-$HOME/repos/autometta}"
if [ ! -d "$src" ]; then
  [ "$stamp_missing" -eq 1 ] || warn "canonical Autometta checkout not found at $src; set AUTOMETTA_ROOT"
  exit 2
fi

# Sets template_probe to ok, skew, unavailable or skipped (no local template,
# which the file comparison reports as GONE). Calls the selected checkout's
# renderer exactly once, from this repo's root, with the single argument it
# accepts; never a local renderer, never a second attempt.
template_probe=skipped
probe_verifier_template() {
  [ -f "$verifier_template" ] || return 0
  local renderer="$src/scripts/spawn-verifier.sh" out rc=0 diagnostic
  if [ ! -f "$renderer" ]; then
    template_probe=unavailable
    warn "single verifier validation unavailable: no scripts/spawn-verifier.sh in $src"
    return 0
  fi
  out="$(bash "$renderer" "--check-template=$verifier_template" 2>&1 </dev/null)" || rc=$?
  diagnostic="$(printf '%s\n' "$out" | grep -F 'unsupported verifier template field' | head -n 1 || true)"
  if [ "$rc" -eq 0 ]; then
    template_probe=ok
  elif [ "$rc" -eq 1 ] && [ -n "$diagnostic" ]; then
    template_probe=skew
    warn "$diagnostic"
    warn "the single verifier in $src would refuse this template. Refresh preserves filled placeholders, so edit $verifier_template to remove or replace that field with one the upstream template uses."
  else
    template_probe=unavailable
    warn "single verifier validation unavailable: $renderer --check-template exited $rc without a field verdict; it may predate the template check. Set AUTOMETTA_ROOT to the tick's Autometta checkout or update it."
  fi
}
probe_verifier_template

[ "$stamp_missing" -eq 0 ] || exit 2

vendor_set="$src/scripts/vendor-set.sh"
[ -f "$vendor_set" ] || {
  warn "no scripts/vendor-set.sh in $src; that checkout predates the single vendored-set definition, so this check has no list to read. Update the Autometta checkout at $src."
  exit 2
}
# shellcheck source=./vendor-set.sh
. "$vendor_set"

vendored_from="$(autometta_vendor_stamp_field "$stamp" vendored_from)"
upstream_head="$(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo unknown)"

printf 'Autometta source: %s (HEAD %s)\n' "$src" "$upstream_head"
printf 'Vendored from:    %s\n\n' "${vendored_from:-unknown}"

canonical="$(autometta_vendored_files)"
drifted_files="$(autometta_vendor_drifted_files . "$src")"

drift=0 missing=0 ok=0 filled=0 refresh_preserved=0
while IFS= read -r f; do
  [ -n "$f" ] || continue
  if [ "$f" = "$verifier_template" ] && [ "$template_probe" = skew ]; then
    printf '  DRIFT  %s (the single verifier would refuse it)\n' "$f"; drift=$((drift + 1))
    case $'\n'"$drifted_files"$'\n' in
      *$'\n'"$f"$'\n'*) ;;
      *) refresh_preserved=1 ;;
    esac
    continue
  fi
  case $'\n'"$drifted_files"$'\n' in
    *$'\n'"$f"$'\n'*)
      if [ ! -f "$src/$f" ]; then
        printf '  ORPHAN %s (in the upstream set but not in the upstream tree)\n' "$f"; drift=$((drift + 1))
      elif [ ! -f "$f" ]; then
        printf '  GONE   %s (vendored file missing locally)\n' "$f"; missing=$((missing + 1))
      else
        printf '  DRIFT  %s\n' "$f"; drift=$((drift + 1))
      fi
      continue ;;
  esac
  # The classifier already accepted this file. The digest only distinguishes
  # the existing up-to-date and FILLED reporting categories.
  if [ "$(autometta_file_digest "$f")" = "$(autometta_file_digest "$src/$f")" ]; then
    ok=$((ok + 1))
  else
    printf '  FILLED %s (placeholders completed downstream, not drift)\n' "$f"
    filled=$((filled + 1))
  fi
done <<< "$canonical"

# A file this copy was given that upstream has since dropped from the set. Not
# drift: nothing upstream governs it any more, so it is the operator's to keep
# or delete.
while IFS= read -r f; do
  [ -n "$f" ] || continue
  case $'\n'"$canonical"$'\n' in
    *$'\n'"$f"$'\n'*) continue ;;
  esac
  printf '  RETIRED %s (no longer in the upstream vendored set)\n' "$f"
done < <(autometta_vendor_stamp_files "$stamp")

printf '\n%d up to date, %d filled, %d drifted, %d missing locally.\n' "$ok" "$filled" "$drift" "$missing"

if [ "$drift" -gt 0 ] || [ "$missing" -gt 0 ]; then
  if [ $((drift + missing)) -gt "$refresh_preserved" ]; then
    printf 'Refresh this repo from %s with: autometta refresh-repo .\n' "$src"
  else
    printf 'Refresh would keep this fill; edit %s, then re-run this check.\n' "$verifier_template"
  fi
  [ "$template_probe" != unavailable ] || exit 2
  exit 1
fi
if [ "$template_probe" = unavailable ]; then
  printf 'Vendored files compared; single verifier validation unavailable, so the contract is not confirmed.\n'
  exit 2
fi
if [ -n "$vendored_from" ] && [ "$upstream_head" != unknown ] && [ "$vendored_from" != "$upstream_head" ]; then
  printf 'vendor stamp behind: %s vendored files current; dispatch continues; run: autometta refresh-repo .\n' "$((ok + filled))"
fi
printf 'Vendored Autometta contract is current.\n'
