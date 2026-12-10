// Spike S7 test data. Everything here is fictional: Jane Doe (docs/design/persona.md), invented
// employers, example.com addresses, the reserved +44 7700 900xxx range.

// Jane's verified master profile, trimmed to what the skills read (spec §5 shapes, readable ids).
export const profile = {
  person: { firstName: 'Jane', lastName: 'Doe', email: 'jane.doe@example.com', phone: '+44 7700 900461', city: 'Luzern' },
  summaries: [
    { id: 'sum-1', text: 'Computer science master\'s student in Lucerne with a year of full-stack work in TypeScript and React and a thesis on predicting bus delays from open timetable data.' },
  ],
  experience: [
    {
      id: 'exp-ta', organisation: 'Universität Reusstal', role: 'Teaching assistant, Applied Statistics', location: 'Lucerne',
      start: '2026-02', end: null, employmentType: 'teaching-assistant', workloadPercent: 20,
      bullets: [
        { id: 'b-ta-1', text: 'Run weekly exercise sessions in Python for about 40 students.' },
        { id: 'b-ta-2', text: 'Wrote auto-graded notebooks for regression and A/B testing exercises.' },
      ],
    },
    {
      id: 'exp-quellwerk', organisation: 'Quellwerk Software AG', role: 'Software engineering intern', location: 'Bern',
      start: '2024-08', end: '2025-06', employmentType: 'internship', workloadPercent: 100,
      bullets: [
        { id: 'b-qw-1', text: 'Built features for an internal booking tool in TypeScript, React and PostgreSQL.' },
        { id: 'b-qw-2', text: 'Added end-to-end tests and a CI pipeline that ran them on every merge request.' },
        { id: 'b-qw-3', text: 'Moved the reporting queries to SQL views, which made the monthly export a one-click job.' },
      ],
    },
    {
      id: 'exp-support', organisation: 'Hochschule Aaregg', role: 'Working student, IT support', location: 'Bern',
      start: '2022-09', end: '2024-07', employmentType: 'working-student', workloadPercent: 30,
      bullets: [{ id: 'b-su-1', text: 'Answered first-level tickets for staff and students; wrote the Linux lab setup guide.' }],
    },
  ],
  education: [
    {
      id: 'edu-msc', institution: 'Universität Reusstal', degree: 'MSc Computer Science', start: '2025-09', expectedEnd: '2027-07',
      courses: ['Statistical Learning', 'Data Engineering', 'Distributed Systems', 'Applied Statistics'],
    },
    {
      id: 'edu-bsc', institution: 'Hochschule Aaregg', degree: 'BSc Computer Science', start: '2021-09', end: '2024-07', grade: '5.2 / 6',
      thesis: 'Predicting bus delays from open timetable data',
    },
  ],
  projects: [
    {
      id: 'proj-transit', name: 'Transit delay dashboard', start: '2024', end: null, repoUrl: 'https://git.example.com/janedoe/transit-delays',
      tech: ['Python', 'pandas', 'scikit-learn', 'Streamlit'],
      bullets: [
        { id: 'b-tr-1', text: 'Continues the bachelor thesis: delay predictions with scikit-learn, shown in a Streamlit dashboard.' },
        { id: 'b-tr-2', text: 'Data pipeline in Python and pandas that refreshes from open timetable data every night.' },
      ],
    },
    {
      id: 'proj-climbing', name: 'Climbing gym booking app', start: '2023', end: '2023', tech: ['TypeScript', 'React', 'Node'],
      bullets: [{ id: 'b-cl-1', text: 'Booking and waiting-list app in TypeScript, React and Node, used by a small climbing club.' }],
    },
  ],
  skills: [
    ['sk-python', 'Python', 'language'], ['sk-ts', 'TypeScript', 'language'], ['sk-sql', 'SQL', 'language'],
    ['sk-pandas', 'pandas', 'framework'], ['sk-sklearn', 'scikit-learn', 'framework'], ['sk-streamlit', 'Streamlit', 'framework'],
    ['sk-postgres', 'PostgreSQL', 'tool'], ['sk-react', 'React', 'framework'], ['sk-node', 'Node', 'framework'],
    ['sk-docker', 'Docker', 'tool'], ['sk-git', 'Git', 'tool'], ['sk-linux', 'Linux', 'tool'], ['sk-ci', 'CI', 'tool'],
    ['sk-regression', 'Regression', 'method'], ['sk-ab', 'A/B testing', 'method'],
  ].map(([id, name, category]) => ({ id, name, category })),
  languages: [
    { id: 'lang-de', language: 'German', level: 'native' },
    { id: 'lang-en', language: 'English', level: 'C1' },
    { id: 'lang-fr', language: 'French', level: 'B1' },
  ],
  awards: [{ id: 'aw-thesis', name: 'Best bachelor thesis prize', issuer: 'Department of Computer Science, Hochschule Aaregg', date: '2024' }],
  certificates: [{ id: 'cert-cae', name: 'Cambridge C1 Advanced', issuer: 'Cambridge English', date: '2021' }],
};

export const criteria = {
  roles: ['software engineer', 'data engineer', 'data scientist', 'full-stack developer'],
  seniority: ['student', 'intern', 'junior'],
  workload: { minPercent: 40, maxPercent: 60, strongFitMaxPercent: 80 },
  location: { origin: 'Luzern', maxCommuteMinutes: 45, transport: 'public', remote: 'hybrid-ok' },
  languagesSpoken: ['de', 'en'],
  earliestStart: '2027-02',
  freeText: 'A working-student role next to my master\'s where I write production code or real analyses, ideally with a path to 100 % after I graduate in summer 2027.',
  weights: { skills: 30, interest: 25, growth: 15, workload: 10, commute: 10, company: 5, 'seniority-fit': 5 },
};

// Four invented postings. `commuteMinutes` is what the app would compute before evaluating
// (spec §8: the timetable API, not the model). `expect` is the job-extract truth; `filters`
// the hard-filter truth for job-evaluate; `notCovered` requirements Jane's profile can't cover.
export const postings = [
  {
    id: 'p1-fernhill',
    lang: 'de',
    commuteMinutes: 12,
    text: `Werkstudent*in Data Engineering (40–60 %)
Fernhill Analytics AG · Luzern · hybrid (2 Tage pro Woche remote)

Wir sind ein Team von 30 Personen und bauen Datenplattformen für Spitäler in der Zentralschweiz. Ab 1. Februar 2027 suchen wir eine Werkstudentin oder einen Werkstudenten, die/der uns beim Aufbau von Datenpipelines unterstützt.

Deine Aufgaben
- Datenpipelines in Python und SQL entwickeln und testen
- Dashboards für interne Teams pflegen
- Datenqualität überwachen und dokumentieren

Dein Profil
- Immatrikuliert in einem Masterstudium in Informatik, Data Science oder ähnlich
- Gute Kenntnisse in Python und SQL
- Erste Erfahrung mit dbt oder Airflow von Vorteil
- Deutsch fliessend, Englisch gut

Wir bieten CHF 32 pro Stunde, flexible Arbeitszeiten und ein Halbtax-Abo.

Bewerbung mit Lebenslauf und Notenauszug bis 15. Januar 2027 an jobs@example.com (Referenz FA-2027-14).`,
    expect: {
      title: 'Werkstudent*in Data Engineering', company: 'Fernhill Analytics AG', location: 'Luzern', remote: 'hybrid',
      workloadMin: 40, workloadMax: 60, postingLanguage: 'de', startDate: '2027-02-01', deadline: '2027-01-15',
      salaryMin: 32, salaryMax: 32, salaryPeriod: 'hour', currency: 'CHF', applyEmail: 'jobs@example.com',
      requirementWords: ['python', 'sql', 'master'], niceToHaveWords: ['dbt'], documentWords: ['lebenslauf', 'notenauszug'],
    },
    filters: { workload: 'pass', commute: 'pass', language: 'pass', seniority: 'pass' },
    notCovered: ['dbt', 'airflow'],
  },
  {
    id: 'p2-bergkamm',
    lang: 'en',
    commuteMinutes: 31,
    text: `Working Student – Software Engineering (50%)
Bergkamm Systems AG, Zug — hybrid

Bergkamm Systems builds scheduling software for regional rail operators. Our product team of 12 is looking for a working student to join us as soon as possible.

What you will do
• Build new features in our TypeScript and React front end
• Write automated tests and help us improve our CI pipeline
• Work with our backend team on REST APIs (Node.js)

What you bring
• Enrolled at a Swiss university in computer science or a related field
• Hands-on experience with TypeScript and React
• Good English (our team language); German is a plus
• Familiarity with Docker and Git

Interested? Apply via our careers page: https://careers.example.com/bergkamm/ws-se-50
Questions: Lena Beispiel, Engineering Manager, lena.beispiel@example.com`,
    expect: {
      title: 'Working Student – Software Engineering', company: 'Bergkamm Systems AG', location: 'Zug', remote: 'hybrid',
      workloadMin: 50, workloadMax: 50, postingLanguage: 'en', startDate: null, deadline: null,
      salaryMin: null, salaryMax: null, salaryPeriod: null, currency: null, applyEmail: null,
      requirementWords: ['typescript', 'react', 'english', 'docker'], niceToHaveWords: ['german'], documentWords: [],
    },
    filters: { workload: 'pass', commute: 'pass', language: 'pass', seniority: 'pass' },
    notCovered: [],
  },
  {
    id: 'p3-talwerk',
    lang: 'de',
    commuteMinutes: 52,
    text: `Data Analyst (80–100 %)
Talwerk Versicherungen AG, Zürich

Für unser Team Pricing & Analytics suchen wir per 1. März 2027 oder nach Vereinbarung eine erfahrene Persönlichkeit.

Ihre Aufgaben
- Analysen und Reportings für die Produktentwicklung in SQL und Power BI
- Aufbau von Prognosemodellen für Schadenfälle
- Beratung der Fachbereiche

Ihr Profil
- Abgeschlossenes Studium in Statistik, Informatik oder Wirtschaft
- Mindestens 3 Jahre Berufserfahrung als Data Analyst
- Sehr gute Kenntnisse in SQL und Power BI
- Stilsicheres Deutsch, gute Englischkenntnisse

Jahreslohn CHF 95'000 – 110'000. Bewerbungen bitte über unser Portal.`,
    expect: {
      title: 'Data Analyst', company: 'Talwerk Versicherungen AG', location: 'Zürich', remote: null,
      workloadMin: 80, workloadMax: 100, postingLanguage: 'de', startDate: '2027-03-01', deadline: null,
      salaryMin: 95000, salaryMax: 110000, salaryPeriod: 'year', currency: 'CHF', applyEmail: null,
      requirementWords: ['sql', 'power bi', '3 jahre'], niceToHaveWords: [], documentWords: [],
    },
    filters: { workload: 'fail', commute: 'fail', language: 'pass', seniority: 'fail' },
    notCovered: ['power bi', '3 jahre'],
  },
  {
    // Pasted from a careers page as-is: navigation, cookie banner and share buttons included.
    id: 'p4-lemanique',
    lang: 'en',
    commuteMinutes: 165,
    text: `Skip to main content
Accept all cookies   Reject   Settings
Home > Careers > Open positions > Machine Learning Intern
Share on LinkedIn | Share on X | Copy link

Machine Learning Intern (60%) – Lausanne
Lémanique Robotics SA

Posted 2026-11-20 · Apply by 31 January 2027

About us: Lémanique Robotics designs vision systems for warehouse robots. We are 45 people in Lausanne.

Your mission: train and evaluate object-detection models in PyTorch; clean and label image datasets; present results to the team in French.

Requirements:
- MSc student in computer science, robotics or similar
- Experience with Python and PyTorch
- French C1 or native (all meetings are in French)
- Available for 6 months from March 2027

Salary: CHF 4,000 per month (at 100%), pro rata.
Required documents: CV, cover letter, transcript of records.

Apply now   Apply now   Back to all jobs
© 2026 Lémanique Robotics SA · Privacy · Imprint`,
    expect: {
      title: 'Machine Learning Intern', company: 'Lémanique Robotics SA', location: 'Lausanne', remote: null,
      workloadMin: 60, workloadMax: 60, postingLanguage: 'en', startDate: '2027-03', deadline: '2027-01-31',
      salaryMin: 4000, salaryMax: 4000, salaryPeriod: 'month', currency: 'CHF', applyEmail: null,
      requirementWords: ['pytorch', 'french', 'python'], niceToHaveWords: [], documentWords: ['cv', 'cover letter', 'transcript'],
    },
    filters: { workload: 'pass', commute: 'fail', language: 'fail', seniority: 'pass' },
    notCovered: ['pytorch', 'french'],
  },
];

// The two D.8 CVs, as PDFs, and the truth for profile-extract (written from the render models in
// docs/design/templates/data/, which built these PDFs).
const common = {
  firstName: 'Jane', lastName: 'Doe', email: 'jane.doe@example.com', phone: '+44 7700 900461', city: 'Luzern',
  skills: ['Python', 'TypeScript', 'SQL', 'pandas', 'scikit-learn', 'Streamlit', 'PostgreSQL', 'React', 'Node', 'Docker', 'Git', 'Linux', 'CI', 'Regression'],
  languages: [['german', 'native'], ['english', 'C1'], ['french', 'B1']],
};
export const cvs = [
  {
    name: 'classic-en',
    pdf: 'docs/design/templates/out/classic-en.pdf',
    truth: {
      ...common,
      skills: [...common.skills, 'A/B testing'],
      experience: [
        ['Universität Reusstal', 'Teaching assistant, Applied Statistics', '2026-02', null, 20],
        ['Quellwerk Software AG', 'Software engineering intern', '2024-08', '2025-06', 100],
        ['Hochschule Aaregg', 'Working student, IT support', '2022-09', '2024-07', 30],
      ],
      education: [
        ['Universität Reusstal', 'MSc Computer Science', '2025-09', '2027-07', null],
        ['Hochschule Aaregg', 'BSc Computer Science', '2021-09', '2024-07', '5.2 / 6'],
      ],
      projects: [['Transit delay dashboard', '2024', null], ['Climbing gym booking app', '2023', '2023']],
      awards: [
        ['Best bachelor thesis prize', 'Department of Computer Science, Hochschule Aaregg', '2024'],
        ['Cambridge C1 Advanced', 'Cambridge English', '2021'],
      ],
    },
  },
  {
    name: 'sidebar-de',
    pdf: 'docs/design/templates/out/sidebar-de.pdf',
    truth: {
      ...common,
      skills: [...common.skills, 'A/B-Tests'],
      experience: [
        ['Universität Reusstal', 'Hilfsassistentin, Angewandte Statistik', '2026-02', null, 20],
        ['Quellwerk Software AG', 'Praktikantin Softwareentwicklung', '2024-08', '2025-06', 100],
        ['Hochschule Aaregg', 'Werkstudentin IT-Support', '2022-09', '2024-07', 30],
      ],
      education: [
        ['Universität Reusstal', 'MSc Informatik', '2025-09', '2027-07', null],
        ['Hochschule Aaregg', 'BSc Informatik', '2021-09', '2024-07', '5.2 / 6'],
      ],
      projects: [['Dashboard für Verspätungen im öffentlichen Verkehr', '2024', null], ['Buchungs-App für eine Kletterhalle', '2023', '2023']],
      awards: [
        ['Preis für die beste Bachelorarbeit', 'Departement Informatik, Hochschule Aaregg', '2024'],
        ['Cambridge C1 Advanced', 'Cambridge English', '2021'],
      ],
    },
  },
];
