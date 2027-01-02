// The client rasterizes a square thumbnail. Only bounded inline JPEGs are
// accepted, never remote image URLs or SVG markup shared with other people.
export function avatar(value: unknown): string | undefined {
  if (value === null) return undefined;
  const prefix = "data:image/jpeg;base64,";
  const invalid = () => Error("Choose a smaller JPEG photo.");
  if (
    typeof value !== "string" || value.length > 24000 ||
    !value.startsWith(prefix)
  ) throw invalid();
  let bytes: string;
  try {
    bytes = atob(value.slice(prefix.length));
  } catch {
    throw invalid();
  }
  if (!bytes.startsWith("\xff\xd8\xff") || !bytes.endsWith("\xff\xd9")) {
    throw invalid();
  }
  // Read baseline or progressive frame dimensions before accepting the image.
  const word = (i: number) =>
    bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1);
  for (let i = 2; i + 10 < bytes.length && bytes.charCodeAt(i) === 255;) {
    const marker = bytes.charCodeAt(i + 1), size = word(i + 2);
    if (size < 2 || i + size + 2 > bytes.length || marker === 218) break;
    if (marker === 192 || marker === 194) {
      const height = word(i + 5), width = word(i + 7);
      if (size >= 11 && width === height && width > 0 && width <= 192) {
        return prefix + btoa(bytes);
      }
      break;
    }
    i += size + 2;
  }
  throw invalid();
}
