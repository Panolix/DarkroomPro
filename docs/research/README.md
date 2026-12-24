# Research and audit archive

Supporting research documents for DarkroomPro's film/developer database and calculation engine. These are reference records, not runtime inputs: the app database is `complete_database.json` at the repository root.

| Document | Contents |
| --- | --- |
| [Film Processing Technical Data Audit (2026-12-24)](./Film%20Processing%20Technical%20Data%20Audit.md) · [PDF](./Film%20Processing%20Technical%20Data%20Audit.pdf) | Primary-source audit of manufacturer B&W schedules, Rodinal/Ilford conflicts, withheld/community combinations, temperature and push/pull coverage. The data extracted from it was subsequently applied and extended with the directly retrieved Ilford Powder Film Developers (Jun 2010 / Aug 2024) and Ilfosol 3 / DD-X sheets. |
| [Cross-Brand Black-and-White Film Development Schedules](./B%26W%20Film%20Development%20Schedules.md) · [PDF](./B%26W%20Film%20Development%20Schedules.pdf) | Earlier cross-brand schedule compilation used as the starting point for the 2026 audit. |
| [Repository audit](./darkroompro_audit.md) | File-by-file review of the calculation engine, data pipeline, tests and UI warnings. |

Raw working extracts used while applying data live in [`scripts/research/`](../../scripts/research/). Release notes are in [`docs/releases/`](../releases/).
