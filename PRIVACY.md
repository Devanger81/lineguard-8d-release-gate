# Privacy Policy — LineGuard 8D Release Gate

**Last Updated:** December 14, 2026  
**Developer:** Terry Taylor  
**Source Repository:** https://github.com/Devanger81/lineguard-8d-release-gate

## 1. Runs on Atlassian (Zero External Servers)
LineGuard 8D Release Gate runs exclusively on Atlassian Forge serverless infrastructure (**Runs on Atlassian**). The app transmits zero data to external servers, third-party APIs, analytics services, or telemetry endpoints.

## 2. Data Stored & Accessed
- **Forge Storage (`storage:app`):** Stores per-issue 8D quality discipline records (lot containment tags, lab verification references, Engineering Change Order IDs, sample run counts, Quality Lead sign-off metadata) and append-only SHA-256 audit ledger entries inside tenant-isolated Atlassian Forge Storage.
- **Atlassian Scopes (`read:jira-work`, `write:jira-work`, `read:confluence-content.summary`, `read:page:confluence`):** Used solely within the customer's Atlassian Cloud site to evaluate release readiness on Jira issues, block premature `Done` transitions, trace 90-day station/part repeat defects across Jira history, and verify linked Confluence Control Plan revisions and timestamps.

## 3. Data Retention & Deletion
All app data resides inside the installing site's Atlassian Forge Storage container and is removed automatically upon uninstallation or via the ticket **Reset Ticket** action inside Jira.

## 4. Contact
Questions or issues may be reported at: https://github.com/Devanger81/lineguard-8d-release-gate/issues
