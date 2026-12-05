import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { normalizeBody, BODY_EXCERPT_LENGTH } from '../utils/search';
import type { Article } from '../utils/search';

export const GET: APIRoute = async () => {
  const allDocs = await getCollection('docs');

  const htmlGlob = import.meta.glob<string>('/docs/*.html', {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  const htmlEntries = Object.keys(htmlGlob).map((rawPath) => {
    const fname = rawPath.split('/').pop() || '';
    const dateStr = fname.match(/(\d{8})/)?.[1] || '';
    const y = dateStr.slice(0, 4);
    const m = dateStr.slice(4, 6);
    const d = dateStr.slice(6, 8);
    return {
      id: fname,
      data: { title: '财经早餐 ' + (y && m && d ? `${y}-${m}-${d}` : dateStr) },
      body: '',
    };
  });

  const sortedDocs = [...allDocs, ...htmlEntries].sort((a, b) => {
    const dateA = a.id.match(/(\d{8})/)?.[1] || '';
    const dateB = b.id.match(/(\d{8})/)?.[1] || '';
    return dateB.localeCompare(dateA);
  });

  const searchIndex: Article[] = sortedDocs.map((doc) => {
    const dateMatch = doc.id.match(/(\d{8})/);
    const date = dateMatch ? dateMatch[1] : '';
    const rawBody = 'body' in doc && typeof (doc as any).body === 'string' ? (doc as any).body : '';
    const body = normalizeBody(rawBody).slice(0, BODY_EXCERPT_LENGTH);
    return {
      slug: doc.id.replace(/\.md$/, '').replace(/\.html$/, ''),
      title: (doc.data as any)?.title || doc.id,
      date,
      body,
    };
  });

  return new Response(JSON.stringify(searchIndex), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
