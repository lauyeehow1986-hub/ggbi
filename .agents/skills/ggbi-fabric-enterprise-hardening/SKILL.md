---
name: ggbi-fabric-enterprise-hardening
description: Harden ggBI for enterprise Microsoft Fabric deployment: SemPy hybrid upstream notebooks, Power BI Translytical Task Flows write-back, PBIP+TMDL agentic schemas, WCAG 2.2 AA chart accessibility, ILocalizationManager multi-language resjson packs, drill-down hierarchies, Playwright visual regression CI, and Microsoft Marketplace Public+Private Visual Plans.
---

# ggBI Fabric & Enterprise Hardening Skill (Workstreams C & D)

## Scope
Bridges `ggBI Studio` into Microsoft Fabric's 2026–2027 platform stack while enforcing enterprise accessibility, localization, visual regression stability, and Marketplace transactability.

## Mandatory Reference Manual
Read `references/fabric-sempy-translytical-wcag.md` before modifying Fabric templates, accessibility DOM attributes, or localization bundles.

## Core Checklist
1. **WCAG 2.2 AA**: Every chart includes a synchronized accessible HTML data table toggle (`1.1.1`), zero color-only encodings (`1.4.1`), 4.5:1 label text contrast (`1.4.3`), 3:1 mark contrast (`1.4.11`), Escape-dismissible hover/focus tooltips (`1.4.13`), and full keyboard arrow/Tab navigation (`2.1.1`).
2. **Localization**: Externalize all card/slice display names via `displayNameKey` + `stringResources/<locale>/resources.resjson` loaded through `host.createLocalizationManager()`.
3. **Playwright CI**: Run `expect(page).toHaveScreenshot()` strictly inside a pinned Linux Docker image so font/AA differences across macOS/Windows never cause false visual regression failures.
4. **Marketplace Badge Guard**: Always publish at least one **public** plan alongside any CSV **private** Entra Tenant ID plans (up to 20,000 tenants) so Microsoft preserves the public **PBI Certified** badge and auto-update channel.
