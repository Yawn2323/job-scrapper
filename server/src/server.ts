import cors from 'cors';
import express from 'express';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(cors());
app.use(express.json());

type Source = 'Remotive' | 'Himalayas' | 'Jobicy' | 'Arbeitnow' | 'Greenhouse' | 'Lever';

type Job = {
  id: string;
  source: Source;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  url: string;
  description: string;
  publishedAt?: string;
  tags: string[];
  salary?: string;
  score: number;
  matchedKeywords: string[];
};

const stripHtml = (value = '') =>
  value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const splitCsv = (value: unknown): string[] =>
  typeof value === 'string'
    ? value.split(',').map(x => x.trim()).filter(Boolean)
    : [];

function scoreJob(job: Omit<Job, 'score' | 'matchedKeywords'>, keywords: string[]) {
  const title = job.title.toLowerCase();
  const description = job.description.toLowerCase();
  const tags = job.tags.join(' ').toLowerCase();
  let score = job.remote ? 8 : 0;
  const matched = new Set<string>();

  for (const keyword of keywords) {
    const k = keyword.toLowerCase().trim();
    if (!k) continue;
    if (title.includes(k)) {
      score += 18;
      matched.add(keyword);
    } else if (tags.includes(k)) {
      score += 9;
      matched.add(keyword);
    } else if (description.includes(k)) {
      score += 5;
      matched.add(keyword);
    }
  }

  if (/front[- ]?end|frontend|ui developer/i.test(job.title)) score += 16;
  if (/angular/i.test(job.title)) score += 24;
  if (/senior|lead/i.test(job.title)) score += 5;

  return { score: Math.min(score, 100), matchedKeywords: [...matched].slice(0, 8) };
}

async function getRemotive(): Promise<Omit<Job, 'score' | 'matchedKeywords'>[]> {
  const url = 'https://remotive.com/api/remote-jobs?category=software-dev&limit=100';
  const response = await fetch(url, { headers: { 'User-Agent': 'AngularJobHunter/1.0' } });
  if (!response.ok) throw new Error(`Remotive ${response.status}`);
  const data = await response.json() as any;

  return (data.jobs ?? []).map((job: any) => ({
    id: `remotive:${job.id}`,
    source: 'Remotive' as const,
    title: job.title ?? 'Untitled role',
    company: job.company_name ?? 'Unknown company',
    location: job.candidate_required_location ?? 'Remote',
    remote: true,
    url: job.url,
    description: stripHtml(job.description ?? ''),
    publishedAt: job.publication_date,
    tags: [job.category, job.job_type, ...(job.tags ?? [])].filter(Boolean),
    salary: job.salary || undefined
  }));
}

async function getHimalayas(query: string, location: string): Promise<Omit<Job, 'score' | 'matchedKeywords'>[]> {
  const params = new URLSearchParams({ limit: '20' });
  if (query) params.set('q', query);
  if (location) params.set('country', location);
  const response = await fetch(`https://himalayas.app/jobs/api/search?${params}`, {
    headers: { 'User-Agent': 'AngularJobHunter/1.0' }
  });
  if (!response.ok) throw new Error(`Himalayas ${response.status}`);
  const data = await response.json() as any;

  return (data.jobs ?? []).map((job: any) => ({
    id: `himalayas:${job.id ?? job.slug}`,
    source: 'Himalayas' as const,
    title: job.title ?? 'Untitled role',
    company: job.companyName ?? job.company?.name ?? 'Unknown company',
    location: job.locationRestrictions?.join(', ') || job.location || 'Remote',
    remote: true,
    url: job.applicationLink ?? job.url ?? `https://himalayas.app/jobs/${job.slug}`,
    description: stripHtml(job.description ?? job.excerpt ?? ''),
    publishedAt: job.pubDate ?? job.publishedAt,
    tags: [job.seniority, job.employmentType, ...(job.categories ?? [])].filter(Boolean),
    salary: job.salaryCurrency && (job.minSalary || job.maxSalary)
      ? [job.salaryCurrency, job.minSalary, job.maxSalary].filter(Boolean).join(' ')
      : undefined
  }));
}

async function getJobicy(query: string, location: string): Promise<Omit<Job, 'score' | 'matchedKeywords'>[]> {
  const params = new URLSearchParams({ count: '50' });
  if (query) params.set('tag', query);
  if (location) params.set('geo', location);
  const response = await fetch(`https://jobicy.com/api/v2/remote-jobs?${params}`, {
    headers: { 'User-Agent': 'AngularJobHunter/1.0' }
  });
  if (!response.ok) throw new Error(`Jobicy ${response.status}`);
  const data = await response.json() as any;

  return (data.jobs ?? []).map((job: any) => ({
    id: `jobicy:${job.id}`,
    source: 'Jobicy' as const,
    title: job.jobTitle ?? 'Untitled role',
    company: job.companyName ?? 'Unknown company',
    location: job.jobGeo ?? 'Remote',
    remote: true,
    url: job.url,
    description: stripHtml(job.jobDescription ?? job.jobExcerpt ?? ''),
    publishedAt: job.pubDate,
    tags: [job.jobIndustry, job.jobType, job.jobLevel].flat().filter(Boolean),
    salary: job.annualSalaryMin || job.annualSalaryMax
      ? [job.salaryCurrency, job.annualSalaryMin, job.annualSalaryMax].filter(Boolean).join(' ')
      : undefined
  }));
}

async function getArbeitnow(): Promise<Omit<Job, 'score' | 'matchedKeywords'>[]> {
  const response = await fetch('https://www.arbeitnow.com/api/job-board-api', {
    headers: { 'User-Agent': 'AngularJobHunter/1.0' }
  });
  if (!response.ok) throw new Error(`Arbeitnow ${response.status}`);
  const payload = await response.json() as any;

  return (payload.data ?? []).map((job: any) => ({
    id: `arbeitnow:${job.slug}`,
    source: 'Arbeitnow' as const,
    title: job.title ?? 'Untitled role',
    company: job.company_name ?? 'Unknown company',
    location: job.location ?? (job.remote ? 'Remote' : 'Not specified'),
    remote: Boolean(job.remote),
    url: job.url,
    description: stripHtml(job.description ?? ''),
    publishedAt: job.created_at ? new Date(job.created_at * 1000).toISOString() : undefined,
    tags: (job.tags ?? []).filter(Boolean),
    salary: undefined
  }));
}

async function getGreenhouse(boardToken: string): Promise<Omit<Job, 'score' | 'matchedKeywords'>[]> {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Greenhouse ${boardToken} ${response.status}`);
  const data = await response.json() as any;

  return (data.jobs ?? []).map((job: any) => {
    const location = job.location?.name ?? job.offices?.map((x: any) => x.location ?? x.name).filter(Boolean).join(', ') ?? 'Not specified';
    return {
      id: `greenhouse:${boardToken}:${job.id}`,
      source: 'Greenhouse' as const,
      title: job.title ?? 'Untitled role',
      company: boardToken,
      location,
      remote: /remote|anywhere|distributed/i.test(location + ' ' + (job.content ?? '')),
      url: job.absolute_url,
      description: stripHtml(job.content ?? ''),
      publishedAt: job.updated_at,
      tags: [job.departments?.map((x: any) => x.name).join(', '), job.offices?.map((x: any) => x.name).join(', ')].filter(Boolean),
      salary: undefined
    };
  });
}

async function getLever(site: string): Promise<Omit<Job, 'score' | 'matchedKeywords'>[]> {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(site)}?mode=json`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Lever ${site} ${response.status}`);
  const data = await response.json() as any[];

  return (data ?? []).map((job: any) => {
    const location = job.categories?.location ?? 'Not specified';
    return {
      id: `lever:${site}:${job.id}`,
      source: 'Lever' as const,
      title: job.text ?? 'Untitled role',
      company: site,
      location,
      remote: /remote|anywhere|distributed/i.test(location + ' ' + (job.workplaceType ?? '')),
      url: job.hostedUrl ?? job.applyUrl,
      description: stripHtml([job.description, job.descriptionPlain, ...(job.lists ?? []).map((x: any) => `${x.text} ${x.content}`)].filter(Boolean).join(' ')),
      publishedAt: undefined,
      tags: [job.categories?.team, job.categories?.department, job.categories?.commitment, job.workplaceType].filter(Boolean),
      salary: job.salaryRange ? [job.salaryRange.currency, job.salaryRange.min, job.salaryRange.max].filter(Boolean).join(' ') : undefined
    };
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Angular Job Hunter API' });
});

export async function searchJobs(params: URLSearchParams) {
  const query = String(params.get('query') ?? '').trim().toLowerCase();
  const locationQuery = String(params.get('location') ?? '').trim().toLowerCase();
  const profileKeywords = splitCsv(params.get('keywords'));
  const greenhouse = splitCsv(params.get('greenhouse')).slice(0, 12);
  const lever = splitCsv(params.get('lever')).slice(0, 12);
  const includeRemotive = String(params.get('remotive') ?? 'true') !== 'false';
  const includeHimalayas = String(params.get('himalayas') ?? 'true') !== 'false';
  const includeJobicy = String(params.get('jobicy') ?? 'true') !== 'false';
  const includeArbeitnow = String(params.get('arbeitnow') ?? 'true') !== 'false';

  const tasks: Promise<Omit<Job, 'score' | 'matchedKeywords'>[]>[] = [];
  if (includeRemotive) tasks.push(getRemotive());
  if (includeHimalayas) tasks.push(getHimalayas(query, locationQuery));
  if (includeJobicy) tasks.push(getJobicy(query, locationQuery));
  if (includeArbeitnow) tasks.push(getArbeitnow());
  greenhouse.forEach(token => tasks.push(getGreenhouse(token)));
  lever.forEach(site => tasks.push(getLever(site)));

  const settled = await Promise.allSettled(tasks);
  const failures = settled
    .filter((x): x is PromiseRejectedResult => x.status === 'rejected')
    .map(x => String(x.reason?.message ?? x.reason));

  const raw = settled.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  const unique = new Map<string, Omit<Job, 'score' | 'matchedKeywords'>>();
  for (const job of raw) {
    const key = `${job.title}|${job.company}|${job.location}`.toLowerCase();
    if (!unique.has(key)) unique.set(key, job);
  }

  const jobs = [...unique.values()]
    .filter(job => {
      const haystack = `${job.title} ${job.company} ${job.description} ${job.tags.join(' ')}`.toLowerCase();
      const locationHaystack = `${job.location} ${job.remote ? 'remote' : ''}`.toLowerCase();
      return (!query || haystack.includes(query)) && (!locationQuery || locationHaystack.includes(locationQuery));
    })
    .map(job => ({ ...job, ...scoreJob(job, profileKeywords) }))
    .sort((a, b) => b.score - a.score || String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? '')))
    .slice(0, 200);

  return { jobs, failures, fetched: raw.length, returned: jobs.length };
}

app.get('/api/jobs', async (req, res) => {
  try {
    const params = new URL(req.originalUrl, `http://${req.headers.host ?? 'localhost'}`).searchParams;
    res.json(await searchJobs(params));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not search jobs.' });
  }
});

if (process.env.NETLIFY !== 'true') {
  app.listen(PORT, () => {
    console.log(`Job Hunter API listening on http://localhost:${PORT}`);
  });
}
