import { getParameterSpec, schemaPathToSchemaLocation, type SchemaPath } from "@audiotool/nexus/document";

// Nexus can give a knob and its automation lane different scales. Resolve
// these from the pinned SDK, including for offline construction and previews.
export function numericControl(type: string, path: string) {
  return getParameterSpec<number>(schemaPathToSchemaLocation(("/" + type + "/" + path.replaceAll(".", "/")) as SchemaPath));
}

export const sendGain = numericControl("mixerAuxRoute", "gain");
export const channelGain = numericControl("mixerChannel", "preGain");
export const channelPan = numericControl("mixerChannel", "faderParameters.panning");
export const keysFilter = numericControl("heisenberg", "filter.cutoffFrequencyHz");
