# SYNDERAI to NDJSON

Takes [SYNDERAI][1] synthetic patient data and produces NDJSON files for
[FHIR bulk import][2].

## Setup

1. Copy the SYNDERAI `LAB` and `EPS` directories with JSON files to `./input`.
2. Run the `deno task process`.
3. Fetch the NDJSON files from `./output`.

## Processing steps

1. Filters a set of target resource types.
2. Extracts these resources from the top-level document / composition.
3. Unifies the `id`s of the "same" resource (e.g. `Patient`) across instances.
4. Points references at the above, using the `ResourceType/id` format.
5. Replaces some seemingly malformed input.
6. Produces a NDJSON file per target resouce type.

[1]: https://github.com/hl7-eu/SYNDERAI
[2]: https://www.health-samurai.io/docs/aidbox/api/bulk-api/import-and-fhir-import
