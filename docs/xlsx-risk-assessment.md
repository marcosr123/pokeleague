# XLSX dependency assessment

## Advisories and exposure

The previous `xlsx@0.18.5` was used only to generate participant workbooks, not to read uploaded spreadsheets. Participant values are not all trusted.

- [CVE-2023-30533 / GHSA-4r6h-8v6p-xvw6](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) affects versions before 0.19.3 when reading crafted files; the advisory explicitly excludes export-only workflows.
- [CVE-2024-22363 / GHSA-5pgg-2g8v-p4x9](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9) affects versions before 0.20.2. The advisory does not establish whether the application's generation-only calls could trigger the ReDoS. Exploitability of the old export path was neither proven nor excluded.

## Decision

Use the [official SheetJS 0.20.3 tarball](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) pinned by URL and lockfile integrity. This exceeds the fixed version thresholds in both advisories and retains the existing generator and format. The npm registry's `xlsx` package has no patched release. SheetJS identifies its CDN as the authoritative source. CI must be able to reach it; lockfile integrity detects changed tarball bytes but is not independent proof of publisher provenance.

Alternatives evaluated: ExcelJS 4.4.0 supports XLSX generation and has TypeScript definitions, but its [latest default-branch commit](https://api.github.com/repos/exceljs/exceljs/commits?per_page=1) is from January 2024. The latest commits of [excel4node](https://api.github.com/repos/advisr-io/excel4node/commits?per_page=1) and [xlsx-populate](https://api.github.com/repos/dtjohnson/xlsx-populate/commits?per_page=1) are from 2023 and 2020 respectively. Package metadata modification dates alone do not prove active maintenance. Replacing SheetJS with one of these would introduce migration and dependency risk without demonstrating a better-maintained alternative.

Regression tests cover CSV and XLSX columns, Unicode, formula-like names, numeric birth years, text Player IDs and format-specific audit context. The existing workbook exports only birth year, not full dates or monetary values; no date or currency columns were added or changed. Test coverage does not establish compatibility with every spreadsheet client or very large exports.

## Residual risk

The two specified advisories do not list version 0.20.3 as affected. `npm audit --omit=dev` reported no production findings after the update, but registry-based audit results do not prove that a vendor-hosted tarball is free of vulnerabilities. Continue monitoring vendor and independent advisories, verify future releases and integrity, and do not add arbitrary spreadsheet imports without a separate security review. Workbook generation remains synchronous and can consume API resources for large exports; authorization and rate limiting remain enabled. Validate large workloads and client compatibility before production.
