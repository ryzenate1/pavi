import { clean, safeLink } from './domain.mjs';

export const initialPortfolio = {
  name: 'Pavithra',
  heroMiddle: 'Taking my',
  heroEnd: 'time',
  age: '18',
  role: 'Computer Science student',
  introduction: 'I’m 18 and studying Computer Science in Padur. This is my little corner for the things I love.',
  about: 'I like sleeping in, cats, and spending time with my boyfriend, Riyaz. Give me an easy afternoon and I’m happy.',
  degree: 'B.Sc. Computer Science',
  college: 'Jeppiaar Arts and Science College',
  place: 'Padur',
  skills: [],
  projects: [],
  achievements: [],
  contact: 'Come say a little hello.',
  email: '',
  links: [],
};

export async function getPortfolio(db) {
  if (!db) return initialPortfolio;
  const row = await db.prepare('SELECT content FROM portfolio WHERE id = 1').first();
  if (!row) return initialPortfolio;
  const data = normalizePortfolio({ ...initialPortfolio, ...JSON.parse(row.content) });
  if (!validEmail(data.email)) data.email = '';
  return data;
}

function rows(input, caseStudy = false) {
  return Array.isArray(input) ? input.slice(0, 30).filter(row => row?.title).map(row => ({
    title: clean(row.title, 120),
    description: clean(row.description, 1000),
    url: safeLink(row.url),
    ...(caseStudy ? { approach: clean(row.approach, 1800), takeaways: clean(row.takeaways, 1800) } : {}),
  })).filter(row => row.title) : [];
}

function normalizePortfolio(input) {
  const data = Object.fromEntries(Object.keys(initialPortfolio)
    .filter(key => typeof initialPortfolio[key] === 'string')
    .map(key => [key, clean(input[key], ['about', 'contact', 'introduction'].includes(key) ? 2500 : 180)]));
  for (const key of ['heroMiddle', 'heroEnd']) data[key] = clean(input[key], 32) || initialPortfolio[key];
  data.skills = Array.isArray(input.skills) ? input.skills.slice(0, 50).map(skill => clean(skill, 80)).filter(Boolean) : [];
  for (const key of ['projects', 'achievements', 'links']) data[key] = rows(input[key], key === 'projects');
  data.links = data.links.filter(link => link.url);
  return data;
}

function validEmail(email) {
  return !email || /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email);
}

export async function savePortfolio(db, input) {
  const data = normalizePortfolio(input);
  if (!data.name || !data.role || !data.degree || !data.college) return 'Add a name, role, degree and college.';
  if (!validEmail(data.email)) return 'Enter a valid contact email.';
  await db.prepare('INSERT INTO portfolio(id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content').bind(JSON.stringify(data)).run();
  return null;
}
