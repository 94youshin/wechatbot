#!/usr/bin/env bash
set -euo pipefail

APP_NAME="wechat-hermes-bot"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="${ROOT_DIR}/run"
LOG_DIR="${ROOT_DIR}/logs"
PID_FILE="${RUN_DIR}/${APP_NAME}.pid"
LOG_FILE="${LOG_DIR}/${APP_NAME}.log"
MEMORY_CARD_FILE="${ROOT_DIR}/${APP_NAME}.memory-card.json"
LOGIN_RETRY_FILE="${ROOT_DIR}/${APP_NAME}.login-retry-state.json"
RESTART_ON_WECHAT_HEALTH_EXIT="${RESTART_ON_WECHAT_HEALTH_EXIT:-true}"

mkdir -p "${RUN_DIR}" "${LOG_DIR}"

required_packages=(
  file-box
  wechaty
)

is_running() {
  [[ -f "${PID_FILE}" ]] || return 1
  local pid
  pid="$(cat "${PID_FILE}")"
  [[ -n "${pid}" ]] || return 1
  kill -0 "${pid}" 2>/dev/null
}

print_status() {
  if is_running; then
    local pid
    pid="$(cat "${PID_FILE}")"
    echo "[OK] ${APP_NAME} is running"
    echo "PID: ${pid}"
    echo "Log: ${LOG_FILE}"
    return 0
  fi

  echo "[WARN] ${APP_NAME} is not running"
  if [[ -f "${PID_FILE}" ]]; then
    echo "Stale PID file: ${PID_FILE}"
  fi
  return 1
}

has_required_dependencies() {
  local package
  for package in "${required_packages[@]}"; do
    if [[ ! -d "node_modules/${package}" ]]; then
      return 1
    fi
  done
  return 0
}

ensure_dependencies() {
  if has_required_dependencies; then
    return 0
  fi

  echo "[INFO] node_modules incomplete on this machine, running npm install..."
  npm install
}

start() {
  if is_running; then
    print_status
    return 0
  fi

  if [[ -f "${PID_FILE}" ]]; then
    rm -f "${PID_FILE}"
  fi

  cd "${ROOT_DIR}"

  ensure_dependencies

  echo "[INFO] Starting ${APP_NAME}..."
  nohup bash "${BASH_SOURCE[0]}" run-service >> "${LOG_FILE}" 2>&1 &
  echo "$!" > "${PID_FILE}"
  sleep 1

  print_status
}

run_service() {
  cd "${ROOT_DIR}"

  while true; do
    set +e
    npm start
    local exit_code="$?"
    set -e

    case "${exit_code}" in
      20)
        if [[ "${RESTART_ON_WECHAT_HEALTH_EXIT}" != "true" ]]; then
          exit "${exit_code}"
        fi
        echo "[WARN] WeChat login state check failed. Restarting in 5 seconds to reuse existing login state..."
        ;;
      21)
        if [[ "${RESTART_ON_WECHAT_HEALTH_EXIT}" != "true" ]]; then
          exit "${exit_code}"
        fi
        echo "[WARN] WeChat heartbeat is stale. Restarting in 5 seconds..."
        ;;
      22)
        if [[ "${RESTART_ON_WECHAT_HEALTH_EXIT}" != "true" ]]; then
          exit "${exit_code}"
        fi
        echo "[WARN] WeChat logout detected. Restarting in 5 seconds..."
        ;;
      *)
        exit "${exit_code}"
        ;;
    esac

    sleep 5
  done
}

stop() {
  if ! is_running; then
    echo "[WARN] ${APP_NAME} is not running"
    rm -f "${PID_FILE}"
    return 0
  fi

  local pid
  pid="$(cat "${PID_FILE}")"
  echo "[INFO] Stopping ${APP_NAME}, PID: ${pid}"
  pkill -TERM -P "${pid}" 2>/dev/null || true
  kill "${pid}" 2>/dev/null || true

  for _ in {1..10}; do
    if ! kill -0 "${pid}" 2>/dev/null; then
      rm -f "${PID_FILE}"
      echo "[OK] ${APP_NAME} stopped"
      return 0
    fi
    sleep 1
  done

  echo "[WARN] Force stopping ${APP_NAME}, PID: ${pid}"
  pkill -KILL -P "${pid}" 2>/dev/null || true
  kill -9 "${pid}" 2>/dev/null || true
  rm -f "${PID_FILE}"
  echo "[OK] ${APP_NAME} stopped"
}

restart() {
  stop
  start
}

reset_login() {
  stop

  if [[ -f "${MEMORY_CARD_FILE}" ]]; then
    local backup_file="${MEMORY_CARD_FILE}.invalid-$(date +%Y%m%d%H%M%S)"
    mv "${MEMORY_CARD_FILE}" "${backup_file}"
    echo "[OK] Moved WeChat login state to: ${backup_file}"
  else
    echo "[INFO] WeChat login state not found: ${MEMORY_CARD_FILE}"
  fi

  rm -f "${LOGIN_RETRY_FILE}"

  start
}

logs() {
  local lines="${1:-120}"
  if [[ ! -f "${LOG_FILE}" ]]; then
    echo "[WARN] Log file not found: ${LOG_FILE}"
    return 1
  fi
  tail -n "${lines}" -f "${LOG_FILE}"
}

usage() {
  cat <<EOF
Usage: ./scripts/botctl.sh <command>

Commands:
  start            Start ${APP_NAME}
  stop             Stop ${APP_NAME}
  restart          Restart ${APP_NAME}
  status           Show service status
  logs [lines]     Tail logs, default 120 lines
  reset-login      Clear WeChat login state and restart for QR login

Files:
  PID: ${PID_FILE}
  Log: ${LOG_FILE}
  Login state: ${MEMORY_CARD_FILE}
  Login retry state: ${LOGIN_RETRY_FILE}
EOF
}

command="${1:-}"
case "${command}" in
  start)
    start
    ;;
  stop)
    stop
    ;;
  restart)
    restart
    ;;
  reset-login)
    reset_login
    ;;
  status)
    print_status
    ;;
  logs)
    logs "${2:-120}"
    ;;
  run-service)
    run_service
    ;;
  *)
    usage
    exit 1
    ;;
esac
