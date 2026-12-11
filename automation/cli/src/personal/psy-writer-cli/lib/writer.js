export async function writeArticle(topic, sources, config, apiKey, fetchImpl = fetch) {
  if (!apiKey) {
    throw new Error('No API key was returned by the configured vault entry.');
  }
  if (sources.length === 0) {
    throw new Error('At least one scholarly source is required.');
  }

  const sourceContext = sources.map((source, index) => (
    `[S${index + 1}] ${source.title} — ${source.authors} (${source.year}), ${source.journal}. DOI/URL: ${source.url}`
  )).join('\n');
  const response = await fetchImpl(config.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are an evidence-based psychology science writer. Write in German. Return only valid JSON with string fields "title", "article" and an array of strings "outline". Use only the supplied sources, cite them inline as [S1], [S2], etc., and never invent studies, quotations, authors, or results. Distinguish evidence from interpretation, note material limitations, avoid diagnosis or individualized treatment advice, and keep the article educational rather than clinical.',
        },
        {
          role: 'user',
          content: `Write a complete, well-structured psychology article about: ${topic}\n\nUse these scholarly references:\n${sourceContext}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`LLM request failed (HTTP ${response.status}): ${data.error?.message ?? 'unknown error'}`);
  }
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('LLM response did not contain an article.');
  }

  let draft;
  try {
    draft = JSON.parse(content);
  } catch (error) {
    throw new Error(`LLM returned invalid article JSON: ${error.message}`);
  }
  if (
    typeof draft.title !== 'string'
    || !draft.title.trim()
    || typeof draft.article !== 'string'
    || !draft.article.trim()
    || !Array.isArray(draft.outline)
    || draft.outline.length === 0
    || !draft.outline.every((item) => typeof item === 'string' && item.trim())
  ) {
    throw new Error('LLM response must include a title, article, and non-empty outline.');
  }

  const allowedCitations = new Set(sources.map((_, index) => `S${index + 1}`));
  for (const [, citation] of draft.article.matchAll(/\[(S\d+)\]/g)) {
    if (!allowedCitations.has(citation)) {
      throw new Error(`LLM cited a source that was not provided: [${citation}].`);
    }
  }
  return {
    title: draft.title.trim(),
    article: draft.article.trim(),
    outline: draft.outline.map((item) => item.trim()),
  };
}
