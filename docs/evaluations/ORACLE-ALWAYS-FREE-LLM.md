# Oracle Always Free — Kairo five-skill offline inference pilot

**Status: documentation/runner prepared, not provisioned or executed on Oracle.**
This is an isolated development experiment. No production service, Instagram account or real participant content may be connected.

## Verified Oracle limits in December 2026

[Official Always Free resource limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) now provide **2 Ampere A1 OCPUs and 12 GB memory total**, not the previous 4/24GB (1,500 OCPU-hours / 9,000 GB-hours monthly). The home region includes **200 GB total combined free boot/block volumes**; a 50 GB boot disk is usual. A1 is **CPU-only (no free GPU)**. Free capacity may be unavailable, and Oracle can reclaim idle instances; do not generate fake load to evade reclamation. Eligible Always Free resources continue after promotional trial expiry. [Oracle Free Tier terms](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm).

## Create the instance in Oracle Console (account-owner action)

1. Log in to [OCI Console](https://cloud.oracle.com/). Oracle sign-up can require identity/card verification; don't share credentials, SSH private keys or card data in GitHub or chat.
2. Select your account's **home region**. Verify unused quota and provision **one Always Free Eligible VM.Standard.A1.Flex, 2 OCPUs, 12 GB RAM**, with an Always Free-eligible **Ubuntu ARM64** image and **50 GB** boot volume.
3. Check cost estimate, account status, all existing resource use, paid trial resources and ancillary networking/storage before creating. Do **not** upgrade to Pay As You Go merely to evade capacity shortages. Budget notifications are alerts, not hard spending caps.
4. Use SSH key login; restrict inbound **port 22 to your public IP**. Do not expose port 11434, 3000 or any Ollama/Kairo API endpoint publicly. Only outbound HTTPS is needed for pulling a model.
5. If the home region has no A1 capacity, stop and report the blocker; do not provision a paid instance.

## Install official ARM64 Ollama manually

[Ollama ARM64 Linux guide](https://docs.ollama.com/linux). On the created VM:

```bash
uname -m               # must say aarch64
free -h
nproc                  # 2 expected
curl -fsSL https://ollama.com/install.sh -o /tmp/ollama-install.sh
less /tmp/ollama-install.sh        # review origin/script before executing
sudo sh /tmp/ollama-install.sh
sudo mkdir -p /etc/systemd/system/ollama.service.d
printf '[Service]\nEnvironment="OLLAMA_HOST=127.0.0.1:11434"\nEnvironment="OLLAMA_NUM_PARALLEL=1"\nEnvironment="OLLAMA_MAX_LOADED_MODELS=1"\nEnvironment="OLLAMA_CONTEXT_LENGTH=2048"\n' | sudo tee /etc/systemd/system/ollama.service.d/kairo-local.conf
sudo systemctl daemon-reload
sudo systemctl enable --now ollama
sudo systemctl restart ollama
ollama pull qwen3.5:2b
```

Start with [Qwen3.5 2B](https://ollama.com/library/qwen3.5), 2.7–3.1 GB download. After performance testing, optional `ollama pull qwen3.5:4b` (3.3–4.0 GB). Don't start at 9B on 2 CPUs. No throughput guarantee exists until real measurements are collected.

## Run the synthetic experiment on the Oracle VM

Use Node.js >=24, clone the Kairo review branch `eval/wondel-five-skills-controlled-benchmark` (not production main), then run:

```bash
bash scripts/oci-free-preflight.sh
npm run skills:validate
npm run oracle:benchmark                           # DRY_RUN; no requests
npm run oracle:benchmark -- --run --limit 1 --model qwen3.5:2b   # 4 sequential calls
# Only after inspecting results, opt in to all 9 scenarios × 4 arms:
# npm run oracle:benchmark -- --run --all --model qwen3.5:2b
```

**No API token fees:** Ollama runs self-hosted on A1, not Ollama Cloud or another provider. This does **not** independently verify Oracle billing. The account owner must confirm only free-eligible resources were used.

Runner safeguards: model allowlist, fixed 2,048-token context and 256 maximum generated tokens, one request at a time, loopback-only Ollama, default dry-run, fictional-only inputs, deterministic evaluation shape, no external model APIs or Instagram integration. Output JSON stays under ignored `evaluations/wondel-five-skills/private/oracle/`; it is **unreviewed** and cannot authorize skill adoption. It records token counts and duration but no fabricated paid provider cost or human truth scores.

**The baseline here is a baseline-style prompt**, not a direct execution of Kairo's current production SimpleCreationService. Genuine skill value needs a separately approved matched-control pilot with participant consent, real source-backed signals, independent blind review and the existing Innovation Hub IVF decision.

### Secure access from your own machine (optional)

Tunnel Ollama over SSH rather than opening its HTTP port:

```bash
ssh -i ~/.ssh/<private-key-file> -N -L 11434:127.0.0.1:11434 ubuntu@<OCI-VM-PUBLIC-IP>
```

Then a local client can reach `http://127.0.0.1:11434`. Keep any model connection separate from Render/Vercel production until an authenticated and approved private connectivity design exists.

## Current status and blocking actions

- Prepared the code, docs and offline tests; **no Oracle instance has been created**.
- No OCI connector is available to this chat. The account owner must create the eligible instance in OCI Console and retain SSH access.
- No actual Qwen inference run, no paid GPU fallback, no production deployment, no Instagram posting and no real customer data processing.
- If the account cannot get capacity, report unavailable rather than allocating chargeable resources.

**Next execution route:** Oracle Console (owner) → SSH install and preflight → local four-output smoke test → record true measured results → private pilot review. Further production integration requires independent approval.
