export async function findReferences(topic, limit = 8, fetchImpl = fetch) {
  const url = new URL('https://api.crossref.org/works');
  url.searchParams.set('query.bibliographic', topic);
  url.searchParams.set('rows', String(limit));
  url.searchParams.set('filter', 'type:journal-article');
  url.searchParams.set('select', 'title,author,published,DOI,URL,publisher,container-title,type');

  const response = await fetchImpl(url, {
    headers: { 'User-Agent': 'psy-writer-cli/1.0 (scholarly reference lookup)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`Crossref lookup failed (HTTP ${response.status}).`);
  }

  const data = await response.json();
  const items = data.message?.items;
  if (!Array.isArray(items)) {
    throw new Error('Crossref response did not contain a reference list.');
  }

  return items
    .map((item) => {
      const title = item.title?.[0];
      const doi = item.DOI;
      const dateParts = item.published?.['date-parts']?.[0] ?? [];
      const authors = (item.author ?? [])
        .map((author) => [author.given, author.family].filter(Boolean).join(' '))
        .filter(Boolean)
        .join(', ');
      return {
        title,
        authors: authors || 'Author not listed',
        year: dateParts[0] ?? 'n.d.',
        journal: item['container-title']?.[0] ?? item.publisher ?? 'Publication not listed',
        doi,
        url: doi ? `https://doi.org/${doi}` : item.URL,
      };
    })
    .filter((reference) => reference.title && reference.url)
    .slice(0, limit);
}
