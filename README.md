# Coop Chicken | Production Planner (V2)

A local, dependency-free web app for Coop Chicken's two kitchens. No account, server, network access, or third-party libraries are required. It reads the provided CSV export in the browser, forecasts demand, makes a location/day-specific production schedule, and prints instructions for the fry station. No customer data or session credentials are included in this repository.

## Run it

1. Unzip the project. Double-click **index.html** (Chrome, Edge, Safari, etc.).
2. Select the supplied `coop_chicken/toast_hourly_sales.csv`. Optionally select `waste_log.csv`.
3. Choose location and service date; the schedule updates automatically. Advanced production settings are optional. Click Print fry station sheet. The top summary combines modeled outcomes across loaded locations with adequate history; the lower comparison is specific to the selected location. Recorded waste is displayed separately from simulations.
4. For next week's data, upload the newest export; ideally append new historical rows to retain enough same-weekday history. One week alone generates a plan but cannot support robust backtesting; incomplete location-days are excluded and reported.

Alternatively serve locally: `python3 -m http.server 8000` from this folder, then open http://localhost:8000. 

## Customer-validated requirements

- maximum 24 pieces per fryer load; 12-minute cook; 90-minute holding limit.
- variable-size batches; flexible timing; printed sheet for kitchen staff.
- separate plans by location and weekday, especially busier Fridays and Saturdays.
- minimal run-out log (time and checkmark). Actual walkaways are **not** captured in sales exports.
- food cost $1.10 per piece.

## Forecast and production logic

- The default target is the 70th percentile of historical completed unit sales for the same location, weekday and hour. This is an explicit pilot policy, not a statistically optimal estimate.
- Configurable lunch buffers of 5% on other weekdays and 10% on Fridays/Saturdays (noon and 1 PM) are illustrative adjustments, not observed lost demand.
- Round up to whole pieces; split the hourly target into balanced batches of at most 24 and distribute readiness evenly across the hour. Schedule drops 12 minutes ahead. Never schedule overlapping fryer runs. Flag demand beyond 120 pieces/hour. Assume 11 AM–10 PM trading hours based on the sales export; pre-opening batches require kitchen confirmation.
- Print discard deadlines, capped by the assumed close. Real inventory and individual order times are not available; the schedule is a baseline, not a live replenishment instruction. Kitchen lead can adjust based on actual service; never exceed holding limits.

## Evaluation

Chronological holdout: last 14 complete location-days per store, trained only on earlier days. Both schedules are simulated against the same recorded sales, spreading the units evenly within each hour; FIFO use, expiry after 90 minutes, end-of-day discard and no overnight carryover. Legacy baseline drops 24 at the top of every hour from 11 AM to 8 PM, with 12-minute lead time. Actual recorded waste is a separate comparison. Unserved observed demand in the simulation is NOT measured lost sales; waiting/backorders and unobserved walkaways are not modeled. Food cost saved is an estimate, not realized profit.

Default policy, supplied eight-week export (holdout Oct 5–18):

| Location | Legacy modeled waste | Proposed modeled waste | Legacy immediate coverage | Proposed immediate coverage | Modeled weekly waste-cost reduction |
|---|---:|---:|---:|---:|---:|
| Fishtown | 558 | 239 | 97.6% | 99.6% | $175.45 |
| Northern Liberties | 896 | 221 | 97.9% | 99.4% | $371.25 |

Combined modeled waste-cost reduction: $546.70/week vs modeled legacy. Recorded holdout waste was 488 + 842 = 1,330 pieces, whereas the legacy simulation predicts 1,454; this discrepancy demonstrates the simulation is not actual kitchen behavior. Pilot before treating modeled savings as realized. Observed eight-week waste: 5,331 pieces, $5,864.10, $733.01/week; the pilot should measure discarded pieces and stockout frequency. No precision claim about hidden demand.

## Test

`node test.js` runs model invariants. With supplied data:
```
node test.js "/path/to/coop_chicken/toast_hourly_sales.csv" "/path/to/coop_chicken/waste_log.csv"
```
Tests validate max capacity, 12-min cook, 90-min expiry, nonoverlap, mass balance, erroneous data, locations/weekdays, and a one-week export.

## Pilot recommendation

Start at next confirmed service, review printout with Keisha before the shift. Validate pre-opening preparation and case-specific holding practices; record daily waste and the times chicken runs out. Review after one week, adjusting percentile and buffers with the operator. Validate closing time and any other location-specific constraints before deployment.

## Files

- index.html: operator-first manager overview, production controls and print-ready fry station sheet
- engine.js: CSV parser, forecasts, schedule generator, FIFO simulator and holdout
- app.js: user interface wiring
- test.js: automated tests
