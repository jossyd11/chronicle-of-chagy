/** schema.org JSON-LD for articles, FAQs and the game itself (SEO and AI-search output). */
import type { Brand, FactsFile } from './types';

export function videoGameSchema(brand: Brand, facts: FactsFile): Record<string, unknown> {
  const platforms = facts.facts.filter((f) => f.kind === 'platform' && f.status === 'available').map((f) => f.name);
  const genres = facts.facts.filter((f) => f.kind === 'feature' && f.id.startsWith('genre-')).map((f) => f.name);
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: brand.name,
    url: brand.links.website,
    description: brand.tagline,
    gamePlatform: platforms,
    genre: genres,
    applicationCategory: 'Game',
    operatingSystem: platforms.some((p) => /android/i.test(p)) ? 'Android, Web browser' : 'Web browser',
    character: brand.cast.filter((c) => c.status !== 'planned').map((c) => ({ '@type': 'Person', name: c.name })),
  };
}

export function articleSchema(a: { title: string; description: string; url?: string; datePublished: string; author: string; image?: string }, brand: Brand): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title.slice(0, 110),
    description: a.description,
    datePublished: a.datePublished,
    author: { '@type': 'Organization', name: a.author },
    publisher: { '@type': 'Organization', name: a.author },
    about: { '@type': 'VideoGame', name: brand.name, url: brand.links.website },
    ...(a.url ? { mainEntityOfPage: a.url } : {}),
    ...(a.image ? { image: [a.image] } : {}),
  };
}

export function faqSchema(items: { q: string; a: string }[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })),
  };
}
