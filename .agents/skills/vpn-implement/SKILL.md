---
name: vpn-implement
description: Use when changing product code or configuration in the VPN monorepo, especially behavior that depends on Nuxt, Vue, Tailwind, Supabase, or another stack API. For routine build, install, launch, or runtime diagnosis of existing local software without source changes, use vpn-environment.
---

# VPN implement

Implement the requested change using the documented behavior of the stack version this app actually installs. The developer's stack knowledge is context, not a reason to skip documentation.

## Scope boundary

Do not use this workflow merely to run a repository-documented build, install, launch, or debug session for existing software. Those are local environment operations covered by `vpn-environment`; follow the component's README and scripts without expanding the task into product planning or unrelated documentation review. If runtime diagnosis identifies a source or product-configuration change, use this skill for that specific change. Consult PRDs/ADRs when the change affects product behavior or architecture, and consult official stack documentation when relying on or changing a public API or configuration; do not require those steps just to invoke a documented build script.

## Delivery defaults for VPN

- For web code that runs on Vercel, keep the change in a PR and use CI as the review/build signal; do not make a local production build the default delivery step. In this repository, PR preview builds are intentionally skipped and merges to `main` trigger production deployments. Use `vpn-release` for the deployment workflow; do not create a duplicate manual Vercel deployment. Merge only within the authorization for the current task.
- For a feature that also needs Supabase, treat the hosted project as the delivery target, not a local Supabase stack. Check for a dedicated remote-migration CI job and use it if present; otherwise, use the Supabase skill to apply and verify the migration remotely when the task authorizes that database change. The current CI starts an isolated Supabase instance for SQL tests and does not deploy migrations. Report the database result separately from CI and Vercel; a merge or a successful deploy does not apply a migration. Setting up automatic remote migration deployment is a separate change because it makes GitHub Actions mutate the hosted database.
- Reserve local builds for a requested local runtime, a platform-specific artifact that the hosted pipeline does not produce, or a concrete failure that requires local reproduction. The Windows OBS plugin is such an artifact; Vercel deploys the Nuxt applications, not the OBS DLL.

## Before changing code

- Recover the authorized scope and acceptance criteria from the user, approved plan, PR, or relevant product docs. Read repository instructions and `docs/workflows/entrega.md`; consult the affected app PRD, ADRs, and `DESIGN.md` when relevant.
- Identify the affected app/package and exact versions from its `package.json` and `pnpm-lock.yaml`.
- Consult the official framework/library documentation for the installed version before relying on its APIs, configuration, or integration behavior. Prefer the vendor's documentation and release notes. Include the relevant official links when reporting the implementation.

Use repository code to locate the change and preserve local conventions. Do not use source inspection, package internals, memory, or unofficial examples as a substitute for documented public behavior.

## Implement and handle failures

Follow the documented integration path and the accepted product architecture. Keep the change within the user's scope and authorization. Do not add aliases, undocumented APIs, dependency overrides, hidden fallbacks, or alternate architectures merely to get past a typecheck, build, or runtime failure.

When something fails, reproduce it and capture the exact error, affected version, and relevant configuration. Check the official documentation for that API and version, then correct the root cause using the documented behavior. Do not cycle through speculative patches.

If the official documentation does not establish a supported fix, or the documented path cannot satisfy the request, stop the dependent change. Report what failed, what the docs establish, and what remains unknown. Ask the user before implementing a workaround or changing architecture; continue independent authorized work meanwhile.

## Verify and report

Run the repository-required checks for the affected scope and any environment prerequisites specified by its workflow. Report the files/behavior changed, official docs used, commands and results, and any remaining blocker. Do not describe a failed or skipped check as passing.
