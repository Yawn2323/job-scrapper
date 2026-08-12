import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { recognize } from 'tesseract.js';

interface Job {
  id: string;
  source: 'Remotive' | 'Himalayas' | 'Jobicy' | 'Arbeitnow' | 'Greenhouse' | 'Lever';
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
}

type ApplicationStatus = 'New' | 'Saved' | 'Applied' | 'Interview' | 'Rejected';

const INITIAL_QUERY = '';
const RESUME_STOP_WORDS = new Set([
  'about', 'after', 'also', 'and', 'are', 'been', 'but', 'can', 'for', 'from',
  'have', 'into', 'job', 'more', 'over', 'that', 'the', 'their', 'this', 'through',
  'using', 'was', 'were', 'will', 'with', 'work', 'worked', 'years', 'your'
]);

interface JobResponse {
  jobs: Job[];
  failures: string[];
  fetched: number;
  returned: number;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="ambient ambient-one"></div>
    <div class="ambient ambient-two"></div>

    <main class="shell">
      <header class="topbar">
        <div>
          <div class="eyebrow"> Solving Budo
           Jobs Problem</div>
          <h1>Budo Job Hunt Workspace<span>.</span></h1>
          <p>Find relevant developer roles, rank them against your stack, and track every application.</p>
        </div>
        <button class="button primary" (click)="searchJobs()" [disabled]="loading() || !resumeLoaded()">
          {{ loading() ? 'Searching…' : 'Search jobs' }}
        </button>
      </header>

      <section class="panel resume-panel" [class.ready]="resumeLoaded()">
        <div>
          <div class="eyebrow">RÉSUMÉ PROFILE</div>
          <h2>{{ resumeLoaded() ? resumeName() : 'Add your résumé to begin' }}</h2>
          <p class="muted" *ngIf="!resumeLoaded()">Paste résumé text or upload a text file or image. It is processed only in your browser and is not stored.</p>
          <p class="muted" *ngIf="resumeLoaded()">{{ resumeSummary() }}</p>
        </div>
        <div class="resume-inputs" *ngIf="!resumeLoaded()">
          <textarea [(ngModel)]="resumeText" placeholder="Paste your résumé text here..."></textarea>
          <div class="resume-actions">
            <label class="button file-button" [class.disabled]="ocrProcessing()">Upload résumé pages<input type="file" multiple accept=".txt,.md,.png,.jpg,.jpeg,.webp,text/plain,text/markdown,image/png,image/jpeg,image/webp" (change)="loadResumeFile($event)" [disabled]="ocrProcessing()"></label>
            <button class="button primary" (click)="analyzeResume()" [disabled]="!resumeText.trim() || ocrProcessing()">Analyze résumé</button>
          </div>
          <p class="ocr-progress" *ngIf="ocrProcessing()">Reading page {{ ocrPage() }} of {{ ocrPageCount() }}… {{ ocrProgress() }}%</p>
        </div>
        <button class="button" *ngIf="resumeLoaded()" (click)="replaceResume()">Replace résumé</button>
      </section>

      <div class="notice error" *ngIf="resumeError()">{{ resumeError() }}</div>

      <section class="stats">
        <article><strong>{{ filteredJobs().length }}</strong><span>Matches</span></article>
        <article><strong>{{ countStatus('Saved') }}</strong><span>Saved</span></article>
        <article><strong>{{ countStatus('Applied') }}</strong><span>Applied</span></article>
        <article><strong>{{ countStatus('Interview') }}</strong><span>Interviews</span></article>
      </section>

      <section class="panel filters">
        <div class="field span-2">
          <label>Search</label>
          <input [(ngModel)]="query" placeholder="Angular, Frontend, Ionic…" (keyup.enter)="searchJobs()">
        </div>
        <div class="field">
          <label>Location</label>
          <input [(ngModel)]="location" placeholder="Remote, Philippines…" (keyup.enter)="searchJobs()">
        </div>
        <div class="field">
          <label>Minimum match</label>
          <select [(ngModel)]="minScore">
            <option [ngValue]="0">Any score</option>
            <option [ngValue]="25">25+</option>
            <option [ngValue]="50">50+</option>
            <option [ngValue]="70">70+</option>
          </select>
        </div>
        <label class="check"><input type="checkbox" [(ngModel)]="remoteOnly"> Remote only</label>
        <label class="check"><input type="checkbox" [(ngModel)]="salaryOnly"> Salary listed</label>
        <label class="check"><input type="checkbox" [(ngModel)]="showSettings"> Source settings</label>
      </section>

      <section class="panel settings" *ngIf="showSettings">
        <div>
          <h2>Matching profile</h2>
          <p class="muted">Comma-separated skills. Title matches receive the highest weighting.</p>
          <textarea [(ngModel)]="keywords"></textarea>
        </div>
        <div class="source-grid">
          <label class="check"><input type="checkbox" [(ngModel)]="useRemotive"> Remotive remote feed</label>
          <label class="check"><input type="checkbox" [(ngModel)]="useHimalayas"> Himalayas remote feed</label>
          <label class="check"><input type="checkbox" [(ngModel)]="useJobicy"> Jobicy remote feed</label>
          <label class="check"><input type="checkbox" [(ngModel)]="useArbeitnow"> Arbeitnow Europe / remote feed</label>
          <div class="field">
            <label>Greenhouse board tokens</label>
            <input [(ngModel)]="greenhouse" placeholder="company-one, company-two">
          </div>
          <div class="field">
            <label>Lever site names</label>
            <input [(ngModel)]="lever" placeholder="company-one, company-two">
          </div>
        </div>
      </section>

      <div class="notice error" *ngIf="error()">{{ error() }}</div>
      <div class="notice" *ngIf="failures().length">Some configured sources could not be loaded: {{ failures().join(' · ') }}</div>

      <section class="results-head">
        <div>
          <h2>Best matches</h2>
          <p>{{ fetched() }} jobs checked · ranked by skill match</p>
        </div>
        <select [(ngModel)]="statusFilter">
          <option value="All">All statuses</option>
          <option>New</option><option>Saved</option><option>Applied</option><option>Interview</option><option>Rejected</option>
        </select>
      </section>

      <section class="jobs" *ngIf="!loading(); else loadingTpl">
        <article class="job-card" *ngFor="let job of filteredJobs(); trackBy: trackJob">
          <div class="job-main">
            <div class="job-heading">
              <div>
                <div class="source">{{ job.source }} <span *ngIf="job.remote">REMOTE</span></div>
                <h3>{{ job.title }}</h3>
                <p class="company">{{ job.company }} · {{ job.location }} <span *ngIf="job.salary">· {{ job.salary }}</span></p>
              </div>
              <div class="score" [class.high]="job.score >= 70">{{ job.score }}%</div>
            </div>

            <p class="description">{{ shortDescription(job.description) }}</p>
            <div class="chips">
              <span *ngFor="let keyword of job.matchedKeywords">{{ keyword }}</span>
            </div>
          </div>

          <div class="job-actions">
            <select [ngModel]="getStatus(job.id)" (ngModelChange)="setStatus(job.id, $event)">
              <option>New</option><option>Saved</option><option>Applied</option><option>Interview</option><option>Rejected</option>
            </select>
            <a class="button primary" [href]="job.url" target="_blank" rel="noopener noreferrer" (click)="markOpened(job.id)">Apply ↗</a>
          </div>
        </article>

        <div class="empty" *ngIf="filteredJobs().length === 0">
          <h3>No jobs match these filters.</h3>
          <p>Try lowering the match score, turning off Remote only, or broadening your search.</p>
        </div>
      </section>

      <ng-template #loadingTpl>
        <div class="loading-grid">
          <div class="skeleton" *ngFor="let _ of [1,2,3,4]"></div>
        </div>
      </ng-template>

      <footer>
        Public-feed aggregator · Applications are completed on the employer's official job page.
      </footer>
    </main>
  `
})
export class AppComponent {
  private readonly http = inject(HttpClient);

  jobs = signal<Job[]>([]);
  loading = signal(false);
  error = signal('');
  failures = signal<string[]>([]);
  fetched = signal(0);
  resumeLoaded = signal(false);
  resumeName = signal('');
  resumeSummary = signal('');
  resumeError = signal('');
  ocrProcessing = signal(false);
  ocrProgress = signal(0);
  ocrPage = signal(0);
  ocrPageCount = signal(0);
  resumeText = '';

  query = INITIAL_QUERY;
  location = '';
  minScore = 25;
  remoteOnly = true;
  salaryOnly = false;
  statusFilter = 'All';
  showSettings = false;
  useRemotive = true;
  useHimalayas = true;
  useJobicy = true;
  useArbeitnow = true;
  greenhouse = '';
  lever = '';
  keywords = '';

  statuses = signal<Record<string, ApplicationStatus>>(this.loadStatuses());

  filteredJobs = computed(() => this.jobs().filter(job => {
    const status = this.statuses()[job.id] ?? 'New';
    return job.score >= this.minScore
      && (!this.remoteOnly || job.remote)
      && (!this.salaryOnly || !!job.salary)
      && (this.statusFilter === 'All' || status === this.statusFilter);
  }));

  constructor() {}

  searchJobs() {
    if (!this.resumeLoaded()) {
      this.resumeError.set('Add and analyze your résumé before searching for jobs.');
      return;
    }
    this.loading.set(true);
    this.error.set('');

    let params = new HttpParams()
      .set('query', this.query.trim() || INITIAL_QUERY)
      .set('location', this.location)
      .set('keywords', this.keywords)
      .set('remotive', String(this.useRemotive))
      .set('himalayas', String(this.useHimalayas))
      .set('jobicy', String(this.useJobicy))
      .set('arbeitnow', String(this.useArbeitnow));
    if (this.greenhouse.trim()) params = params.set('greenhouse', this.greenhouse.trim());
    if (this.lever.trim()) params = params.set('lever', this.lever.trim());

    this.http.get<JobResponse>('/api/jobs', { params }).subscribe({
      next: result => {
        this.jobs.set(result.jobs);
        this.failures.set(result.failures);
        this.fetched.set(result.fetched);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(err?.error?.message ?? 'Could not load jobs. Confirm the API server is running.');
        this.loading.set(false);
      }
    });
  }

  countStatus(status: ApplicationStatus) {
    return Object.values(this.statuses()).filter(x => x === status).length;
  }

  getStatus(id: string): ApplicationStatus {
    return this.statuses()[id] ?? 'New';
  }

  setStatus(id: string, status: ApplicationStatus) {
    const next = { ...this.statuses(), [id]: status };
    this.statuses.set(next);
    localStorage.setItem('job-hunter-statuses', JSON.stringify(next));
  }

  markOpened(id: string) {
    if (this.getStatus(id) === 'New') this.setStatus(id, 'Saved');
  }

  shortDescription(value: string) {
    if (!value) return 'No description supplied by this source.';
    return value.length > 310 ? value.slice(0, 310).trim() + '…' : value;
  }

  trackJob(_index: number, job: Job) { return job.id; }

  async loadResumeFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    if (files.some(file => !/\.(txt|md|png|jpe?g|webp)$/i.test(file.name))) {
      this.resumeError.set('Upload a .txt, .md, .png, .jpg, .jpeg, or .webp résumé.');
      input.value = '';
      return;
    }
    const imageFiles = files.filter(file => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name));
    if (files.length > 1 && imageFiles.length !== files.length) {
      this.resumeError.set('For a multi-page résumé, select image pages only. Text résumés must be uploaded one at a time.');
      input.value = '';
      return;
    }
    this.resumeName.set(files.length === 1 ? files[0].name : `${files.length}-page image résumé`);
    this.resumeError.set('');

    if (imageFiles.length) {
      this.ocrProcessing.set(true);
      this.ocrProgress.set(0);
      this.ocrPageCount.set(imageFiles.length);
      try {
        const pages: string[] = [];
        for (let index = 0; index < imageFiles.length; index++) {
          this.ocrPage.set(index + 1);
          const result = await recognize(imageFiles[index], 'eng', {
            logger: message => {
              if (message.status === 'recognizing text') {
                this.ocrProgress.set(Math.round(((index + (message.progress ?? 0)) / imageFiles.length) * 100));
              }
            }
          });
          pages.push(result.data.text);
        }
        this.ocrProgress.set(100);
        this.resumeText = pages.join('\n\n');
        this.analyzeResume();
      } catch {
        this.resumeError.set(`Page ${this.ocrPage()} could not be read. Try a sharper, higher-resolution image.`);
      } finally {
        this.ocrProcessing.set(false);
      }
      return;
    }

    this.resumeText = await files[0].text();
    this.analyzeResume();
  }

  analyzeResume() {
    const text = this.resumeText.trim();
    if (!text) {
      this.resumeError.set('Paste résumé text or upload a résumé first.');
      return;
    }

    const profile = this.extractResumeTerms(text);

    if (!profile.length) {
      this.resumeError.set('No recognizable technical skills were found. Add skills to the résumé text and try again.');
      return;
    }

    this.keywords = profile.join(', ');
    this.resumeName.set(this.resumeName() || 'Pasted résumé');
    this.resumeSummary.set(`${profile.length} matching terms found: ${profile.slice(0, 8).join(', ')}${profile.length > 8 ? '…' : ''}`);
    this.resumeLoaded.set(true);
    this.resumeError.set('');
    this.searchJobs();
  }

  replaceResume() {
    this.resumeLoaded.set(false);
    this.resumeName.set('');
    this.resumeSummary.set('');
    this.resumeText = '';
    this.ocrProgress.set(0);
    this.ocrPage.set(0);
    this.ocrPageCount.set(0);
    this.jobs.set([]);
    this.fetched.set(0);
  }

  private extractResumeTerms(text: string): string[] {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const sectionHeading = /^(technical\s+)?(skills?|technologies|tech stack|competencies|expertise|tools)(\s*&\s*(tools|technologies))?\s*:?$/i;
    const likelyHeading = /^[A-Z][A-Z &/\-]{2,35}$/;
    const sectionTerms: string[] = [];

    for (let index = 0; index < lines.length; index++) {
      if (!sectionHeading.test(lines[index])) continue;
      const inline = lines[index].replace(sectionHeading, '').replace(/^\s*:\s*/, '');
      if (inline) sectionTerms.push(inline);
      for (let next = index + 1; next < Math.min(lines.length, index + 10); next++) {
        if (likelyHeading.test(lines[next]) && !/[,+|]/.test(lines[next])) break;
        sectionTerms.push(lines[next]);
      }
    }

    const cleanedSectionTerms = sectionTerms
      .flatMap(line => line.split(/[,|•·;]|\s{2,}/))
      .map(term => term.replace(/^[-–—]\s*/, '').replace(/\s+/g, ' ').trim())
      .filter(term => term.length >= 2 && term.length <= 45 && !/^\d+$/.test(term));

    if (cleanedSectionTerms.length) {
      return [...new Map(cleanedSectionTerms.map(term => [term.toLowerCase(), term])).values()].slice(0, 40);
    }

    const frequencies = new Map<string, { label: string; count: number }>();
    for (const match of text.matchAll(/\b[A-Za-z][A-Za-z0-9+#.\/-]{2,}(?:\s+[A-Za-z][A-Za-z0-9+#.\/-]{2,})?\b/g)) {
      const label = match[0].trim();
      const key = label.toLowerCase();
      if (RESUME_STOP_WORDS.has(key) || [...RESUME_STOP_WORDS].some(word => key.split(' ').includes(word))) continue;
      const current = frequencies.get(key);
      frequencies.set(key, { label, count: (current?.count ?? 0) + 1 });
    }

    return [...frequencies.values()]
      .filter(term => term.count >= 2)
      .sort((a, b) => b.count - a.count || a.label.length - b.label.length)
      .slice(0, 30)
      .map(term => term.label);
  }

  private loadStatuses(): Record<string, ApplicationStatus> {
    try { return JSON.parse(localStorage.getItem('job-hunter-statuses') ?? '{}'); }
    catch { return {}; }
  }
}
