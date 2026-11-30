#!/bin/sh
# Explicit deployment maintenance; never remove images, volumes, saves or releases.
set -eu
case "${1:---check}" in
  --check) clean=false ;;
  --clean-build-cache) clean=true ;;
  *) printf 'Usage: %s [--check|--clean-build-cache]\n' "$0" >&2; exit 2 ;;
esac
printf 'Filesystem before maintenance:\n'
df -h /
docker system df
if "$clean"; then
  before_containers=$(docker ps --format '{{.ID}} {{.Names}}' | sort)
  before_images=$(docker image ls --filter dangling=false --format '{{.Repository}}:{{.Tag}} {{.ID}}' | sort)
  before_volumes=$(docker volume ls --format '{{.Name}}' | sort)
  docker builder prune --all --keep-storage 1GB --force
  test "$before_containers" = "$(docker ps --format '{{.ID}} {{.Names}}' | sort)"
  test "$before_images" = "$(docker image ls --filter dangling=false --format '{{.Repository}}:{{.Tag}} {{.ID}}' | sort)"
  test "$before_volumes" = "$(docker volume ls --format '{{.Name}}' | sort)"
fi
printf 'Filesystem after maintenance:\n'
df -h /
used=$(df -P / | awk 'NR==2 {gsub(/%/,"",$5);print $5}')
free_kib=$(df -Pk / | awk 'NR==2 {print $4}')
if [ "$used" -ge 85 ] || [ "$free_kib" -lt 4194304 ]; then
  printf 'Storage needs review: %s%% used, %s KiB available. Preserve backups and rollback images.\n' "$used" "$free_kib" >&2
  exit 1
fi
