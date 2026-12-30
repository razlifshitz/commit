// Keep the browser's deployed origins for the iOS handoff, while loading this
// checkout's built assets. No test authorization codes reach a hosted app.
import { resolve, sep } from "node:path";
export function localAssets(route) {
  const root = resolve("dist");
  const path = resolve(root, "." + new URL(route.request().url()).pathname);
  if (path === root)
    return route.fulfill({ path: resolve(root, "index.html") });
  if (!path.startsWith(root + sep)) return route.abort();
  return route.fulfill({ path });
}
