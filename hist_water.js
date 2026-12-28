// Where a History file is fetched from, with its version. Files whose name matches a rule in the catalog's `elsewhere` come from
// that rule's own address, so the closest pictures of an old map can live outside the site (GitHub Pages holds 1 GB at most):
//   "elsewhere": [{ "files": "^(a_[78]_\\d+_\\d+_0|h_)", "base": "https://<maps project>.pages.dev/" }]
// The files keep their hist/ path there. That address has to send Access-Control-Allow-Origin (publish_maps.sh writes it).
export function historyURL(path, catalog) {
  const key = path.slice(5).replace(/\.(webp|avif)$/, '');
  const version = catalog.revisions?.[key] ?? catalog.v;
  const away = catalog.elsewhere?.find(r => new RegExp(r.files).test(key));
  return (away ? away.base : '') + (version ? path + '?v=' + version : path);
}
