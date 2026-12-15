const draftHost = /^draft-([a-f0-9]{48})\.([a-z0-9][a-z0-9-]{0,31})$/;
const previewHost = /^pr-([a-f0-9]{48})\.([a-z0-9][a-z0-9-]{0,31})$/;

export function parseDraftHostname(
  hostname: string,
  suffix: string,
  preview = false,
) {
  const normalized = hostname.toLowerCase();
  const ending = `.${suffix}`;
  if (!normalized.endsWith(ending)) return undefined;
  const match = (preview ? previewHost : draftHost).exec(
    normalized.slice(0, -ending.length),
  );
  if (!match?.[1] || !match[2]) return undefined;
  return { token: match[1], siteLabel: match[2] };
}

export function draftUrl(token: string, siteLabel: string, suffix: string) {
  return `http://draft-${token}.${siteLabel}.${suffix}`;
}

export function draftPathCandidates(requestPath: string) {
  if (!requestPath.startsWith("/") || requestPath.includes("\\")) return [];
  const raw = requestPath.slice(1);
  const isDirectory = !raw || raw.endsWith("/");
  const segments = (isDirectory ? raw.slice(0, -1) : raw).split("/");
  if (!raw) return ["index.html"];
  const decoded: string[] = [];
  try {
    for (const segment of segments) {
      const name = decodeURIComponent(segment);
      if (
        !name ||
        name === "." ||
        name === ".." ||
        name.includes("/") ||
        name.includes("\\") ||
        [...name].some((character) => {
          const code = character.charCodeAt(0);
          return code < 32 || code === 127;
        })
      )
        return [];
      decoded.push(name);
    }
  } catch (error) {
    if (error instanceof URIError) return [];
    throw error;
  }
  const path = decoded.join("/");
  const index = `${path}/index.html`;
  return isDirectory ? [index] : [path, index];
}
