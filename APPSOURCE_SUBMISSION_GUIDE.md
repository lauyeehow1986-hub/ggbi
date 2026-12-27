# Microsoft AppSource & Power BI Certification Submission Guide (`ggBI Studio v4.1.0`)

All engineering, security, legal, and visual-asset prerequisites are prepared in this repository. Complete the **6 manual steps below** to publish and certify **`ggBI Studio`** publicly on Microsoft AppSource.

---

## Pre-Prepared Assets (Ready to Upload)

| Item | Path / URL | Spec Check |
|---|---|---|
| Custom Visual (`.pbiviz`) | GitHub Release `v4.1.0` → `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.4.1.0.0.pbiviz` | Version `4.1.0.0`, `apiVersion: 5.11.0`, `privileges: []`, **0 external requests** |
| Offline Sample Report (`.pbix`) | GitHub Release `v4.1.0` → `ggBI_StressTest.pbix` | Works 100% offline, 29 pages / 26 presets / 27 non-PHI tables |
| Store Logo (`300×300` PNG) | `appsource-assets/logo-300x300.png` | Exact `300×300` px PNG |
| Store Screenshots (`1366×768` PNG) | `appsource-assets/01-*.png` … `05-*.png` | 5 PNGs, exact `1366×768` px, each `< 1 MB` |
| Privacy Policy (HTTPS) | `https://lauyeehow1986-hub.github.io/ggbi/privacy.html` | Public HTTPS, zero data collection declaration |
| EULA / License (HTTPS) | `https://lauyeehow1986-hub.github.io/ggbi/eula.html` | Public HTTPS, MIT License |
| Support URL (HTTPS) | `https://github.com/lauyeehow1986-hub/ggbi/issues` | Public HTTPS |
| GxP / CSA Manifest | `gxp-csa-dossier/TRACEABILITY_MANIFEST.json` | SHA-256 source integrity manifest |

---

## Step 1 — Enroll in Microsoft Partner Center
1. Sign in to [https://partner.microsoft.com/dashboard](https://partner.microsoft.com/dashboard).
2. Enable **Microsoft Marketplace / Office Store → Power BI visuals**.
3. **Account Verification Note:** Microsoft strongly favors a **Company Account** with:
   - Registered legal entity + **DUNS number** (fastest automated verification)
   - Corporate domain email (avoid `@gmail.com` / `@gmail.com.sg` for company listings)
4. *Optional:* Before creating the final offer, update `author.name`, `author.email`, and `supportUrl` in `visuals/ggbi-studio/pbiviz.json` to match your Partner Center publisher profile (then re-run `scripts/export-certification-branch.mjs` + `pbiviz package --certification-audit` so the uploaded binary matches source byte-for-byte).

---

## Step 2 — Run Power BI Service & Export QA (Required Before Submitting)
Upload `ggBI_StressTest.pbix` to **Power BI Service** (any Pro/Fabric workspace) and verify:
1. Open in **Edge**, **Chrome**, and **Firefox** — zero browser console errors.
2. Test **Export → PDF** and **Export → PowerPoint** — confirm SVG/Canvas2D charts render crisply with no timeouts.
3. Test **View → Mobile layout** (`320px` width) and **High Contrast** mode.
4. Test **Edit interactions** / **Allow Interactions = false** (e.g., Reading View / embedded static preview) — visual stays non-interactive with zero console errors.
5. Verify **Empty state** shows the preset-specific Quick-Start field guidance cleanly.

---

## Step 3 — Push Standalone Lowercase `certification` Branch
Microsoft reviewers require read access to a single-visual repository/branch containing **only** the visual (no monorepo clutter, no `node_modules/`, `.tmp/`, or `dist/`).

Run locally:
```bash
node scripts/export-certification-branch.mjs --git-branch
```
Follow the printed commands to push `.tmp/certification-export` contents to a dedicated lowercase **`certification`** branch (or a separate private GitHub repository invited with Microsoft's reviewer account, as requested in Partner Center). Confirm inside that branch:
```bash
npm ci
npm run lint
npm audit --audit-level=moderate
npx pbiviz package --certification-audit
```

---

## Step 4 — Create the Free Power BI Visual Offer in Partner Center
`ggBI Studio v4.1.0` ships with `COMMUNITY_FREE_EDITION = true` (all **26 presets unlocked, zero IAP banners**), which avoids commercial billing review friction and maximizes speed to certification.

1. In Partner Center → **Marketplace offers** → **+ New offer** → **Power BI visual**.
2. Enter Offer ID (e.g. `ggbi-studio`) and Alias (`ggBI Studio`).
3. **Offer setup:** Leave *"My product requires the purchase of a service"* **unchecked** (100% Free).
4. **Properties:** Select category **Data Visualizations** / **Scientific & Statistical**; paste Privacy Policy, EULA, and Support URLs from the table above.
5. **Marketplace listings:**
   - Upload `appsource-assets/logo-300x300.png`
   - Upload `appsource-assets/01-*.png` through `05-*.png`
   - Highlight: *May 2027 R & Python visuals replacement, 26 presets, zero external requests (`privileges: []`), WCAG 2.2 AA accessible table, 6 locales, CRAN R verified*.
6. **Package upload:** Upload `ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF.4.1.0.0.pbiviz` and `ggBI_StressTest.pbix`.

---

## Step 5 — Request Power BI Certification
1. On the **Review and publish** step, opt in to **Request Power BI Certification** (`Yes`).
2. Provide the HTTPS URL of your single-visual **`certification`** branch/repo and ensure Microsoft's certification team has read access.
3. Add a concise **Notes for certification** message:
   - *"100% pure TypeScript, zero network calls (`privileges: []`), zero eval/new Function/innerHTML/Math.random(). Respects `hostCapabilities.allowInteractions`, `VisualUpdateType.Data` caching, `IVisualEventService`, and WCAG 2.2 AA. Built with `powerbi-visuals-tools 7.2.2` and `eslint-plugin-powerbi-visuals` (0 errors/warnings). Sample `.pbix` works 100% offline."*

---

## Step 6 — Expected Review Timeline
- **Initial AppSource listing + Certification:** typically **up to 4 weeks**
- **Subsequent updates (e.g., `v5.0` Domain Expansion):** typically **up to 3 weeks** per release
- Keep the **GUID** (`ggBIStudioA1B2C3D4E5F64789ABCD1234567890EF`) unchanged forever on all future updates, incrementing only the 4-part version (`x.y.z.w`).
