import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

// The browser-observed IMDb chart is tracked so installs never need scraping or API keys.
const snapshot = process.argv[2] || 'data/imdb-chart-2026-10-27.json';
const metadataUrl = 'https://quantavil.github.io/imdb-dataset/titles.json.gz';
const [chart, previous, response] = await Promise.all([
  readFile(snapshot, 'utf8').then(JSON.parse),
  readFile('data/movies.json', 'utf8')
    .then(JSON.parse)
    .catch(() => []),
  fetch(metadataUrl, { signal: AbortSignal.timeout(60000) }),
]);
if (!response.ok) throw new Error(`Metadata source returned ${response.status}`);
const metadata = JSON.parse(gunzipSync(Buffer.from(await response.arrayBuffer())));
const records = new Map(
  metadata.data.map((row) => {
    const item = Object.fromEntries(metadata.fields.map((field, i) => [field, row[i]]));
    return [item.id, item];
  }),
);
const oldById = new Map(previous.map((m) => [m.id, m]));
let nextSlot = Math.max(-1, ...previous.map((m) => m.programmeIndex ?? m.rank - 1)) + 1;
const movies = chart.map((m) => {
  const old = oldById.get(m.id);
  const extra = records.get(m.id);
  const genres = old?.genres || extra?.genres?.split(',').map((s) => s.trim());
  if (!genres?.length || !m.runtime || !m.description)
    throw new Error(`Incomplete film metadata: ${m.id}`);
  return {
    ...m,
    genres,
    programmeIndex: old ? (old.programmeIndex ?? old.rank - 1) : nextSlot++,
    poster: m.poster.replace(/\._V1_.*$/, '._V1_QL80_UY600_.jpg'),
  };
});
if (
  movies.length !== 100 ||
  new Set(movies.map((m) => m.id)).size !== 100 ||
  movies.some((m, i) => m.rank !== i + 1)
)
  throw new Error('Expected ranks 1 through 100 exactly once.');
if (movies.some((m) => m.programmeIndex >= 128))
  throw new Error('Programme capacity exceeded. Expand the cinema configuration before importing.');
await writeFile('data/movies.json', JSON.stringify(movies, null, 2) + '\n');
await writeFile(
  'data/catalog-source.json',
  JSON.stringify(
    {
      chart: 'IMDb Top 250, first 100 entries',
      chartSnapshot: '2026-10-27',
      chartSource: 'https://www.imdb.com/chart/top/?view=detailed',
      snapshotFile: snapshot,
      method: 'Read from the rendered official IMDb chart in a browser, sorted by ranking.',
      metadataSource: metadataUrl,
      metadataUpdated: metadata.stats?.last_updated,
      importedAt: new Date().toISOString(),
      count: movies.length,
      notice:
        'Official IMDb chart snapshot observed 27 October 2026, not a continuously live ranking. Vote totals are displayed rounded by IMDb. Genres supplemented from the attributed IMDb metadata dataset. Educational, non-commercial demo. Screening inventory is fictional.',
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `Imported ${movies.length} films from the official IMDb chart observed 27 October 2026.`,
);
