// These are individual Perigon asset buckets, never a storage provider wildcard.
const journalistPhotos = "https://journalists-api-assets.s3.amazonaws.com";
const monitorImages = "https://images.perigon.io";
export const researchImages = [journalistPhotos, monitorImages] as const;
export const resultImages = [
  journalistPhotos,
  "https://people-api-assets.s3.amazonaws.com",
  "https://company-api-assets.s3.us-east-2.amazonaws.com",
] as const;

export function widgetMetadata(
  resourceDomains: readonly string[],
  prefersBorder = false,
) {
  return {
    ui: {
      domain: "https://mcp.perigon.io",
      csp: { connectDomains: [], resourceDomains: [...resourceDomains] },
      prefersBorder,
    },
  };
}

// Use the same exact origins as the host policy even in a standalone preview.
// Only static configuration goes into the template. Tool data stays in JSON-RPC.
export function withImagePolicy(html: string, origins: readonly string[]) {
  return html.replace(
    "[/* approved-image-origins */]",
    JSON.stringify(origins),
  );
}
