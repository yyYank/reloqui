export const routes = ["inbox", "projects", "schedules", "history", "settings"] as const;

export type Route = (typeof routes)[number];

export function parseRoute(hash: string): Route {
  const name = hash.replace(/^#\//, "");
  return routes.find((route) => route === name) ?? "inbox";
}
