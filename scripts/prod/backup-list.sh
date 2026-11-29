# Sourced by auto-backup.sh, auto-backup-status.sh and verify.sh: which files in a backup folder COUNT as backups of a database.
# One definition, so "the newest backup" means the same thing to the 22-hour rule, to the status page and to
# `make prod-backup-verify` without FILE.
#
# backup_candidates <dir> <db>: prints the file names, newest first (names carry a UTC time stamp), of the files that
#   - are named ezh-<db>-<YYYYMMDD>-<HHMMSS>[-label].dump (so never a .partial, .unverified or .verify-failed leftover,
#     and never a backup of another database),
#   - are at least 1 KB (an empty or junk file is not a backup),
#   - are not dated in the future (the clock was wrong when they were made).
# backup_epoch <file name> <db>: the UTC time stamp of the name as seconds since 1970; fails when it is not a real date.
backup_epoch() {
  _t=$(printf '%s' "$1" | sed -n "s/^ezh-$2-\([0-9]\{8\}\)-\([0-9]\{2\}\)\([0-9]\{2\}\)\([0-9]\{2\}\).*/\1 \2:\3:\4/p")
  [ -n "$_t" ] || return 1
  date -u -d "$_t" +%s 2> /dev/null
}
backup_candidates() {
  _now=$(date -u +%s)
  for _f in $(ls -1 "$1" 2> /dev/null | grep -E "^ezh-$2-[0-9]{8}-[0-9]{6}(-[a-z-]+)?\.dump\$" | sort -r); do
    _size=$(wc -c < "$1/$_f" 2> /dev/null | tr -d ' ' || echo 0)
    [ "${_size:-0}" -ge 1024 ] || continue
    _e=$(backup_epoch "$_f" "$2") || continue
    [ "$_e" -le $((_now + 300)) ] || continue
    printf '%s\n' "$_f"
  done
}
