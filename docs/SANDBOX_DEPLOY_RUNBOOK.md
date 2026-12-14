# LineGuard — Atlassian Developer Sandbox Deploy Runbook

All commands run from `<repo-root>` using Node.js 22/24 LTS + Forge CLI `16.1.0` (wrapper `./scripts/forge.sh` prepends `${NODE_FORGE_BIN:-$HOME/.local/node-forge/bin}` if present).

---

## 0. Try Locally First (Zero Login Required)
```bash
cd <repo-root>
PATH="$HOME/.local/node-forge/bin:$PATH" npm test
PATH="$HOME/.local/node-forge/bin:$PATH" npm run preview
```
Open `http://127.0.0.1:4173` in Chrome to walk through the complete 3-state release gate, `SOP-402` drift, automatic post-approval revocation, SHA-256 ledger, Rovo/MCP tools, and Closure Certificate locally.

---

## 1. Prerequisites (One-Time Setup in Browser)
1. Provision a free **Atlassian Cloud Developer site** (Jira + Confluence) at `https://developer.atlassian.com/platform/forge/getting-started/`.
2. Create an **Atlassian API token** at `https://id.atlassian.com/manage-profile/security/api-tokens`.

---

## 2. Authenticate Forge CLI (Stay Local on Machine)
```bash
cd <repo-root>
./scripts/forge.sh login
# Or non-interactive with exported env vars:
# export FORGE_EMAIL="your-atlassian-email@example.com"
# export FORGE_API_TOKEN="your-api-token"
./scripts/forge.sh whoami
```

---

## 3. Lint, Register, Deploy & Install to Sandbox Site
```bash
cd <repo-root>

# 1. Verify Forge static lint (requires login)
./scripts/forge.sh lint --non-interactive

# 2. Register your unique Atlassian App ID into manifest.yml
./scripts/forge.sh register "LineGuard 8D Release Gate"

# 3. Deploy to development environment
./scripts/forge.sh deploy -e development

# 4. Install onto BOTH Jira and Confluence on your developer site
./scripts/forge.sh install -e development --site <your-site>.atlassian.net --product jira
./scripts/forge.sh install -e development --site <your-site>.atlassian.net --product confluence
```

---

## 4. Bind the Jira Workflow Hard Gate (2 Minutes in Jira Admin)
1. Open your Jira Developer Project -> **Project Settings** -> **Workflows** -> Edit workflow.
2. Select the transition into **Done / Released** -> **Validators** -> **Add Validator**.
3. Choose **LineGuard 8D Lot Release Gate** (`lineguard-lot-release-validator`) -> **Publish Draft**.
4. Test blocking an incomplete ticket, fixing `SOP-402` in Confluence, signing off as Quality Lead, and observing the transition unlock cleanly.
