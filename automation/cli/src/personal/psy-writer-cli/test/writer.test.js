import assert from 'node:assert/strict';
import test from 'node:test';
import { findReferences } from '../lib/research.js';
import { writeArticle } from '../lib/writer.js';

test('findReferences converts Crossref records into explicit citations', async () => {
  const references = await findReferences('stress and sleep', 2, async (url) => {
    assert.equal(new URL(url).searchParams.get('rows'), '2');
    return {
      ok: true,
      json: async () => ({
        message: {
          items: [{
            title: ['Sleep and stress'],
            DOI: '10.1234/example',
            author: [{ given: 'Ada', family: 'Researcher' }],
            published: { 'date-parts': [[2024, 3]] },
            'container-title': ['Journal of Psychology'],
          }],
        },
      }),
    };
  });

  assert.equal(references[0].authors, 'Ada Researcher');
  assert.equal(references[0].year, 2024);
  assert.equal(references[0].url, 'https://doi.org/10.1234/example');
});

test('writeArticle validates JSON structure and source citation IDs', async () => {
  const sources = [{
    title: 'Evidence',
    authors: 'A Author',
    year: 2024,
    journal: 'Journal',
    url: 'https://doi.org/10.1234/test',
  }];
  const article = await writeArticle(
    'Sleep',
    sources,
    { endpoint: 'https://llm.test/chat', model: 'test' },
    'vault-key',
    async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.response_format.type, 'json_object');
      return {
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                title: 'Schlaf und Stress',
                outline: ['Einführung', 'Forschungsstand'],
                article: 'Die Studie berichtet einen Zusammenhang [S1].',
              }),
            },
          }],
        }),
      };
    },
  );
  assert.equal(article.outline.length, 2);

  await assert.rejects(
    writeArticle(
      'Sleep',
      sources,
      { endpoint: 'https://llm.test/chat', model: 'test' },
      'vault-key',
      async () => ({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '{"title":"x","outline":["y"],"article":"[S2]"}' } }],
        }),
      }),
    ),
    /not provided/,
  );
});
