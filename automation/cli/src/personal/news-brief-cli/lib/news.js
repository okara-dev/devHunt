import { XMLParser } from 'fast-xml-parser';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== '');
}

function textValue(value) {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  if (value && typeof value === 'object') {
    const text = firstValue(value['#text'], value.__cdata);
    return text === undefined ? '' : String(text);
  }
  return '';
}

function stripMarkup(value) {
  return textValue(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function atomLink(links) {
  const entries = Array.isArray(links) ? links : [links];
  const alternate = entries.find((entry) => entry?.['@_rel'] === 'alternate') ?? entries[0];
  return typeof alternate === 'string' ? alternate : alternate?.['@_href'] ?? '';
}

export function parseFeed(xml, source) {
  const data = xmlParser.parse(xml);
  const entries = data.rss?.channel?.item ?? data.feed?.entry;
  if (!entries) {
    throw new Error('Feed contains no RSS items or Atom entries.');
  }

  return (Array.isArray(entries) ? entries : [entries]).map((entry) => {
    const link = firstValue(
      textValue(entry.link),
      atomLink(entry.link),
      textValue(entry.guid),
    );
    const publishedAt = textValue(firstValue(entry.pubDate, entry.published, entry.updated));
    const description = stripMarkup(
      firstValue(entry['content:encoded'], entry.description, entry.summary, entry.content),
    );
    return {
      title: stripMarkup(entry.title) || 'Untitled',
      link,
      description: description.slice(0, 1000),
      publishedAt,
      source: source.name,
      category: source.category,
    };
  }).filter((article) => article.link);
}

export async function fetchArticles(sources, limit, fetchImpl = fetch) {
  const settled = await Promise.all(sources.map(async (source) => {
    try {
      const response = await fetchImpl(source.url, {
        headers: { 'User-Agent': 'news-brief-cli/1.0' },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return { source, articles: parseFeed(await response.text(), source) };
    } catch (error) {
      return { source, error: error.message };
    }
  }));

  const articles = settled
    .flatMap((result) => result.articles ?? [])
    .sort((left, right) => {
      const leftDate = Date.parse(left.publishedAt);
      const rightDate = Date.parse(right.publishedAt);
      return (Number.isFinite(rightDate) ? rightDate : 0) - (Number.isFinite(leftDate) ? leftDate : 0);
    })
    .slice(0, limit);
  const errors = settled
    .filter((result) => result.error)
    .map((result) => ({ source: result.source.name, error: result.error }));
  return { articles, errors };
}

export async function summarizeArticles(articles, config, apiKey, fetchImpl = fetch) {
  if (!apiKey) {
    throw new Error('No API key was returned by the configured vault entry.');
  }
  if (articles.length === 0) {
    throw new Error('Cannot summarize an empty news result.');
  }

  const response = await fetchImpl(config.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: 'system',
          content: 'Summarize current news neutrally in German. Separate reported facts from interpretation and cite article titles and links. Do not invent details.',
        },
        {
          role: 'user',
          content: articles.map((article) => (
            `${article.title}\n${article.description}\nQuelle: ${article.link}`
          )).join('\n\n'),
        },
      ],
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(30000),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`LLM request failed (HTTP ${response.status}): ${data.error?.message ?? 'unknown error'}`);
  }
  const summary = data.choices?.[0]?.message?.content;
  if (typeof summary !== 'string' || !summary.trim()) {
    throw new Error('LLM response did not contain a summary.');
  }
  return summary.trim();
}
