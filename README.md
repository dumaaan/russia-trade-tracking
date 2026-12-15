# The Central Asian Detour

How sanctioned battlefield goods reach Russia through Kazakhstan, Kyrgyzstan and Uzbekistan, 2019–2026.

**Live site:** https://dumaaan.github.io/russia-trade-tracking/
([Findings](https://dumaaan.github.io/russia-trade-tracking/) · [Data explorer](https://dumaaan.github.io/russia-trade-tracking/explore.html) · [Tests & evidence](https://dumaaan.github.io/russia-trade-tracking/methods.html))

![Kazakhstan flows](figures/kazakhstan_flows.png)

## Main findings

1. **Supply shifted from Europe to China.** Unit-value checks show the EU-priced share of Kazakhstan's recorded exports of battlefield goods to Russia fell from 67% in 2022 to 27% in 2025, while Chinese and Hong Kong supply expanded.
2. **EU border states pulled back; the rest of the EU held steady.** The five EU states bordering Russia or Belarus (Estonia, Finland, Latvia, Lithuania and Poland) nearly quadrupled shipments to the three countries by 2023 and then cut them in half by 2025. The other 22 member states doubled shipments and stayed flat.
3. **The April 2026 EU ban on Kyrgyzstan cut EU exports, not Russian supply.** After the EU's first use of the Article 12f anti-circumvention tool (banning codes `8457.10` and `8517.62` to Kyrgyzstan), EU exports of those codes to Kyrgyzstan fell 89% (−87% relative to control), while Chinese exports of `8517.62` to Kyrgyzstan rose 46% and Kyrgyz exports of `8517.62` to Russia doubled.
4. **Recorded exports to Russia are only a floor.** Inside the Eurasian Economic Union, exports to Russia come from company reports rather than customs declarations. In 2025, Kazakhstan reported $186M in sales to Russia; adding missing EU and Chinese imports above pre-war mirror ratios sets an upper ceiling of $294M (and $16M–$131M for Kyrgyzstan).

> **Caveat:** Rising exports on both legs, mirror gaps, and unit-value convergence narrow down what happened, but aggregate customs data do not prove that a specific shipment was re-exported.

## What is in this project

* **Interactive site (`docs/`):**
  * `index.html` — The four core findings: EU-to-China shift, EU member-state shippers and court cases, enforcement and the April 2026 ban, and floor/ceiling estimates.
  * `explore.html` — Code-by-code explorer for all 49 tracked Common High Priority List (CHPL) codes (excluding light sensors, which lack pre-2022 data), bilateral legs, CHPL tiers, Kazakhstan 10-digit lines, and CSV downloads.
  * `methods.html` — EU and China mirror checks, share-of-trade and chapter 84/85/90 excess-growth controls, blacklisting-wave and sanctions-event tests, government responses, OpenSanctions listings, and cross-checks against published studies (EBRD, KSE, European Commission, CISES, Kharon).
* **Reproducible pipeline (`src/chpl_trade/`):** Python package fetching and reconciling Eurostat Comext, UN Comtrade, Kazakhstan's Bureau of National Statistics, OpenSanctions, and ECB exchange rates.
* **Open data (`docs/data/`):** Clean CSVs for every chart and table, plus curated records of EU court cases (`data/cases.csv`), government/bank responses (`data/responses.csv`), and weapon components (`data/weapons.csv`).
* **Consistency tests (`tests/test_consistency.py`):** Verifies that totals, member-state sums, mirror checks, HS10-to-HS6 rollups, and `docs/data.js` agree across chapters.

## Reproduce or run locally

```bash
make setup    # create .venv and install dependencies
make test     # run data consistency tests (offline, no API calls)
make serve    # serve docs/ locally on http://localhost:8770
make run      # rebuild processed tables, figures, and docs/data.js from cached raw data
```

## Sources & licence

**Sources:** Eurostat Comext (`DS-045409`), UN Comtrade, Kazakhstan Bureau of National Statistics, OpenSanctions (CC BY-NC 4.0), ECB exchange rates, European Commission CHPL list (Feb 2024).

Code: MIT ([LICENSE](LICENSE)). Data: under the terms of its sources. Cite with [CITATION.cff](CITATION.cff). Method changes are tracked in [CHANGELOG.md](CHANGELOG.md).
