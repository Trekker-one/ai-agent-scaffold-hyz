#!/bin/sh
# Load trusted local environment assignments, then run the supplied command.
set -eu

if [ "$#" -eq 0 ]; then
    echo "Usage: scripts/with-env.sh <command> [arguments...]" >&2
    exit 64
fi

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
env_file=${AI_AGENT_ENV_FILE:-$project_dir/.env.local}
case "$env_file" in
    /*) ;;
    *) env_file="$PWD/$env_file" ;;
esac

if [ -f "$env_file" ]; then
    set -a
    . "$env_file"
    set +a
elif [ -n "${AI_AGENT_ENV_FILE:-}" ]; then
    echo "Environment file does not exist: $env_file" >&2
    exit 1
fi

exec "$@"
