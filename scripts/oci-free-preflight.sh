#!/usr/bin/env bash
# Read-only OCI A1/Ollama safety check. No resources are provisioned or installed.
set -euo pipefail
say() { printf '%s\n' "$*"; }
fail() { say "FAIL: $*" >&2; exit 1; }
[[ "$(uname -s)" == Linux ]] || fail "Linux required"
[[ "$(uname -m)" == aarch64 ]] || fail "ARM64/aarch64 expected for OCI VM.Standard.A1.Flex"
mem_kib="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
say "Architecture: $(uname -m)"
say "CPUs: $(nproc)"
say "Memory: $((mem_kib / 1024)) MiB"
say "Free disk: $(df -h / | awk 'NR == 2 {print $4}')"
((mem_kib >= 8500000)) || fail "Less than ~8 GiB; verify intended 12 GB Always Free VM"
command -v ollama >/dev/null || fail "Ollama missing (see documentation)"
command -v curl >/dev/null || fail "curl missing"
command -v ss >/dev/null || fail "ss missing; install iproute2"
if ss -lntH | grep -Eq '(^|[[:space:]])(0\.0\.0\.0:11434|\*:11434|\[::\]:11434)([[:space:]]|$)'; then
 fail "Ollama is exposed on wildcard interface; bind to loopback and block OCI inbound 11434"
fi
curl -fsS --max-time 5 http://127.0.0.1:11434/api/version >/dev/null || fail "Ollama not responding locally"
say "PASS: ARM64 and loopback Ollama checks. Eligibility/billing must be confirmed in Oracle Console."
