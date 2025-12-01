/**
 * A mapping from a logical id to a value that determines identity,
 * i.e. determines the "same" resource across contexts
 */
const identities = new Map<string, string>();
/** The canonical logical id for a resource matching a given identity */
const canonicals = new Map<string, { id: string; type: string }>();
/** The backup name mapping for when a logial id is omitted */
const name_mappings = new Map<string, { id: string; type: string }>();

/** The FHIR resource types for which an export is created */
const allowed_types = [
  "AllergyIntolerance",
  // "CarePlan",
  // "Composition",
  "Condition",
  // "Device",
  // "DeviceUseStatement",
  // "DiagnosticReport",
  // "Immunization",
  // "ImmunizationRecommendation",
  "Medication",
  "MedicationStatement",
  "Observation",
  "Organization",
  "Patient",
  // "Practitioner",
  // "PractitionerRole",
  "Procedure",
  // "Provenance",
  // "ServiceRequest",
  "Specimen",
] as const;

/** Messy bare-bones representation of the processed FHIR data */
type AnyResource =
  & {
    id: string;
    // Reference fields...
    asserter?: { reference: string; display?: string };
    medicationReference?: { reference: string; display?: string };
    patient?: { reference: string; display?: string };
    specimen?: { reference: string; display?: string };
    subject?: { reference: string; display?: string };
  }
  & (
    | {
      resourceType: "Medication";
      code: { coding: Array<{ system: string; code: string }> };
    }
    | { resourceType: "Organization"; name: string }
    | {
      resourceType: "Patient";
      identifier: Array<{ system: string; value: string }>;
      name: Array<{ family?: string; given?: string[]; text?: string }>;
    }
    | { resourceType: "Specimen" } // just to mark this non-exhaustive
  );

const get_identity = (r: AnyResource) => {
  switch (r.resourceType) {
    case "Medication":
      return `${r.code.coding.at(0)?.system}#${r.code.coding.at(0)?.code}`;
    case "Organization":
      return r.name;
    case "Patient":
      return r.identifier
        .find((i) => i.system === "http://ec.europa.eu/identifier/eci")!
        .value;
    default:
      return r.id;
  }
};

const get_name = (r: AnyResource) => {
  switch (r.resourceType) {
    case "Organization":
      return r.name;
    case "Patient":
      return r.name.find((i) => i.text)?.text;
  }
};

/** These fields need to be considered when rewriting references */
const reference_fields = [
  "asserter",
  "medicationReference",
  "patient",
  "specimen",
  "subject",
] as const;

type AnyReferenceField = typeof reference_fields[number];

/** Rewrites references to point to the proper canonical identity */
const rewrite_reference = (r: AnyResource, field: AnyReferenceField) => {
  if (r[field] !== undefined) {
    if (r[field].reference === "urn:uuid:") {
      const canonical = name_mappings.get(r[field]?.display ?? "");
      if (canonical) {
        r[field].reference = `${canonical.type}/${canonical.id}`;
      } else {
        throw new Error(
          `${r.resourceType} ${field} display mapping failed for "${
            r[field].display
          }"`,
        );
      }
    } else {
      const target_id = r[field].reference.startsWith("urn:uuid:")
        ? r[field].reference.substr(9) // urn:uuid:${id}
        : r[field].reference.includes("/")
        ? r[field].reference.split("/")[1] // ResourceType/${id}
        : r[field].reference; // ${id}
      const target_identity = identities.get(target_id);
      const canonical = canonicals.get(target_identity ?? "");
      if (canonical) {
        r[field].reference = `${canonical.type}/${canonical.id}`;
      } else {
        throw new Error(
          `${r.resourceType} ${field} reference mapping failed for "${
            r[field].reference
          }"`,
        );
      }
    }
  }
};

/** Produce the FHIR NDJSON bulk import for a set of source entries */
const prepare_resources = async (
  source: string,
  entries: AsyncIterable<Deno.DirEntry>,
) => {
  for await (const entry of entries) {
    if (entry.isDirectory) continue;
    const raw = await Deno.readTextFile(`${source}/${entry.name}`);
    const json: { entry: { resource: AnyResource }[] } = JSON.parse(raw);

    json.entry
      .filter((e) => allowed_types.includes(e.resource.resourceType))
      .forEach((e) => {
        const r = e.resource;
        const identity = get_identity(r);
        const name = get_name(r);

        identities.set(r.id, identity); // map this id to the identity

        if (canonicals.has(identity)) {
          // Skip this instance if a canonical one already exists
          return;
        } else {
          // Set this as the canonical instance for this identity
          canonicals.set(identity, { id: r.id, type: r.resourceType });
          if (name) {
            name_mappings.set(name, { id: r.id, type: r.resourceType });
          }
        }

        // Rewrite references
        reference_fields.forEach((f) => rewrite_reference(r, f));

        Deno.writeTextFileSync(
          `./output/${r.resourceType}.ndjson`,
          JSON.stringify(r)
            // replace some of the malformed input
            .replaceAll(`system":"$ucum`, `system":"http://unitsofmeasure.org`)
            .replaceAll(`code":"$`, `code":"`) + "\n",
          { append: true },
        );
      });
  }
};

const summary_source = "./input/EPS";
const summaries = await Deno.readDir(summary_source);
await prepare_resources(summary_source, summaries);

const lab_source = "./input/LAB";
const labs = await Deno.readDir(lab_source);
await prepare_resources(lab_source, labs);
