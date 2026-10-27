import { writeFile, mkdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const chartUrl =
  'https://raw.githubusercontent.com/sharmadhiraj/free-json-datasets/master/docs/sports-entertainment/imdb_top_movies.json';
const metadataUrl = 'https://quantavil.github.io/imdb-dataset/titles.json.gz';
async function get(url, binary = false) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`Catalog source returned ${r.status}`);
  return binary ? Buffer.from(await r.arrayBuffer()) : r.json();
}
const [chart, metadata] = await Promise.all([
  get(chartUrl),
  get(metadataUrl, true).then((b) => JSON.parse(gunzipSync(b))),
]);
const records = new Map(
  metadata.data.map((row) => {
    const m = Object.fromEntries(metadata.fields.map((f, i) => [f, row[i]]));
    return [m.id, m];
  }),
);
const decode = (s) =>
  s
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
const movies = chart.data.slice(0, 100).map((m) => {
  const id = m.url.match(/tt\d+/)[0];
  const extra = records.get(id);
  if (!extra?.year) throw new Error(`Missing year for ${id}`);
  const duration = m.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  return {
    id,
    rank: m.rank,
    title: decode(m.title),
    year: extra.year,
    rating: m.rating,
    votes: m.rating_count,
    runtime: Number(duration?.[1] || 0) * 60 + Number(duration?.[2] || 0),
    genres: m.genres,
    certificate: m.content_rating || 'NR',
    poster: m.image.replace('._V1_', '._V1_QL80_UY600_'),
    description: decode(m.description),
    cast: extra.cast || '',
    imdbUrl: m.url,
  };
});
if (movies.length !== 100 || new Set(movies.map((m) => m.id)).size !== 100)
  throw new Error('Expected 100 unique movies');
await mkdir('data', { recursive: true });
await writeFile('data/movies.json', JSON.stringify(movies, null, 2) + '\n');
await writeFile(
  'data/catalog-source.json',
  JSON.stringify(
    {
      chart: 'IMDb Top 250, first 100 entries',
      chartSnapshot: chart.updated_at,
      chartSource: chartUrl,
      metadataSource: metadataUrl,
      metadataUpdated: metadata.stats?.last_updated,
      importedAt: new Date().toISOString(),
      count: movies.length,
      notice:
        'Archived chart snapshot, not a verified live ranking. Metadata courtesy of IMDb. Educational, non-commercial demo. Screening inventory is fictional.',
    },
    null,
    2,
  ) + '\n',
);
console.log(`Imported ${movies.length} films. Chart snapshot: ${chart.updated_at}`);
