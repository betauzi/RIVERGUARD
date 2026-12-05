# ThaiWater quality adapter

> For the current full integration, shared request budget, migration runner and deployment requirements, see [thaiwater-implementation.md](thaiwater-implementation.md). This note describes the earlier adapter/persistence phase.

RIVERGUARD reads `https://api-v3.thaiwater.net/api/v1/thaiwater30/provinces/waterquality?data_limit=200`, associated with https://www.thaiwater.net/en/map/basic/water-quality/overall/0.

- National request, not `province_code=57`: the Chiang Rai query returned an empty list during verification. The national API returned 82 rows with mapped station coordinates during local runtime verification; counts can change.
- Separate `thaiwater:` IDs and ThaiWater attribution, not replacement/fabricated IWIS IDs. Some station metadata attributes the instrument agency to PCD. ThaiWater and IWIS may therefore overlap; do not sum them as unique instruments.
- Measurements: DO, pH, temperature, salinity, turbidity, conductivity, TDS where numeric values exist. Null values are omitted; numeric zero is preserved as reported, not interpreted as proof of a functioning sensor.
- Preserve upstream measurement time with Thai timezone, distinct from fetch/check time. App freshness policy remains 48 hours; no safety grading is inferred from values or upstream status labels.
- Existing monitoring cache and browser polling remain one minute, on demand. This is not a guarantee of continuous background collection or source publication frequency.
- Map and location/LINE reader use the adapter. Nearby stations never certify a user's water supply or drinking safety.
- Existing IWIS reads remain available if the service recovers; HTTP 403 is not proof the service permanently closed. Failures remain visible.

## Other proposed sources

- ThaiWater medium-dam map describes reservoir storage/hydrology, not laboratory water-quality measurements. Not added to the quality station layer.
- https://www.meanam.com/en exposes `/api/quality`; verification returned 37 telemetry stations and 8 heavy-metal entries. It is a secondary aggregation with derived grades. Not ingested into the production adapter until original reports, sampling dates, and provenance can be verified. Derived grades are not adopted as a water-use certification.
- These frontend endpoints respond without credentials during local checks; a stable API agreement, redistribution license and Vercel-hosted access have not been established. Deployment and permission verification remain separate from local integration tests.

## Verification

`npm test` and `npm run build`. Local production server `/api/monitoring` returned HTTP 200 with 82 ThaiWater stations and 4 HII stations; IWIS station and notification APIs both returned HTTP 403. Unit tests cover malformed responses, missing values, timestamp/attribution, and IWIS failure with ThaiWater present. No database or credentials added; no commit/push performed.
