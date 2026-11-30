#!/usr/bin/env bash
# A stand-in for landrun: keeps only the variables named with --env, as
# landrun does, and runs what follows `--`.
kept=()
while [ "$1" != -- ]; do
  case $1 in
    --env) case $2 in *=*) kept+=("$2");; *) [ -n "${!2+set}" ] && kept+=("$2=${!2}");; esac; shift 2;;
    --unrestricted-network|--ignore-missing) shift;;
    *) shift 2;;
  esac
done
shift
exec env -i "${kept[@]}" "$@"
