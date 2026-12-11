export function getShowcase(portfolio) {
  if (portfolio.projects.length) return portfolio.projects;
  return [{
    title: 'Pavithra’s digital home',
    description: 'A little corner of the internet for me, with a private Sanctuary for my photos, notes, and favorite memories.',
    approach: 'The public portfolio and the private journal share a visual language. The portraits bring the public side to life, while the journal is organized around dates, highlights, and collections.',
    takeaways: 'A personal site can make room for both a public learning journey and private memories. The two sides can feel connected while giving the owner control of what gets shared.',
    url: '',
    type: 'Website case study',
    image: '/art/quiet-afternoon.webp',
  }];
}
