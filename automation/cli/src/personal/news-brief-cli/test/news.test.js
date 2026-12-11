import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFeed, fetchArticles, summarizeArticles } from '../lib/news.js';

test('parseFeed handles RSS descriptions and Atom links', () => {
  const rss = `<rss><channel><item><title>Politics &amp; policy</title><link>https://example.test/story</link><description><![CDATA[<p>First <b>story</b>.</p>]]></description><pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  const articles = parseFeed(rss, { name: 'Example RSS', category: 'politics' });
  assert.equal(articles[0].title, 'Politics & policy');
  assert.equal(articles[0].description, 'First story .');
  assert.equal(articles[0].link, 'https://example.test/story');

  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Tech update</title><link rel="alternate" href="https://example.test/atom"/><summary>Release notes</summary></entry></feed>`;
  assert.equal(
    parseFeed(atom, { name: 'Example Atom', category: 'tech' })[0].link,
    'https://example.test/atom',
  );
});

test('fetchArticles keeps successful sources and reports failed feeds', async () => {
  const sources = [
    { name: 'Good', category: 'tech', url: 'https://good.test/feed' },
    { name: 'Bad', category: 'politics', url: 'https://bad.test/feed' },
  ];
  const result = await fetchArticles(sources, 10, async (url) => {
    if (url.includes('bad')) {
      throw new Error('offline');
    }
    return {
      ok: true,
      text: async () => '<rss><channel><item><title>Release</title><link>https://good.test/story</link></item></channel></rss>',
    };
  });

  assert.equal(result.articles.length, 1);
  assert.deepEqual(result.errors, [{ source: 'Bad', error: 'offline' }]);
});

test('summarizeArticles sends configured model and surfaces API failures', async () => {
  const article = {
    title: 'Update',
    description: 'Details',
    link: 'https://example.test',
  };
  let requestBody;
  const summary = await summarizeArticles(
    [article],
    { endpoint: 'https://llm.test/chat', model: 'test-model' },
    'vault-key',
    async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'Kurze Zusammenfassung.' } }] }),
      };
    },
  );
  assert.equal(summary, 'Kurze Zusammenfassung.');
  assert.equal(requestBody.model, 'test-model');

  await assert.rejects(
    summarizeArticles([article], { endpoint: 'https://llm.test', model: 'x' }, 'key', async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'rate limited' } }),
    })),
    /HTTP 429/,
  );
});
