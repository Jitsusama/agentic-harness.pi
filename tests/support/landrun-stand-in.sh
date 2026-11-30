#!/usr/bin/env bash
# A stand-in for landrun: keeps only the variables named with --env, as
# landrun does, and runs what follows `--`. Words that never reach a
# `--` fail it, as a bad call should, rather than looping.
kept=()
while [ "$1" != -- ]; do
  [ $# -gt 0 ] || { echo "landrun stand-in: no -- before the command" >&2; exit 2; }
  case $1 in
    --env) case $2 in *=*) kept+=("$2");; *) [ -n "${!2+set}" ] && kept+=("$2=${!2}");; esac; shift 2 || shift;;
    --unrestricted-network|--ignore-missing) shift;;
    *) shift 2 || shift;;
  esac
done
shift
exec env -i "${kept[@]}" "$@"
