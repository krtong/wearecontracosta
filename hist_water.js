export function historyURL(path, catalog) {
  const key = path.slice(5).replace(/\.webp$/, '');
  const version = catalog.revisions?.[key] ?? catalog.v;
  return version ? path + '?v=' + version : path;
}
