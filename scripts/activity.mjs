import { mkdir, writeFile } from 'node:fs/promises';

const now = new Date();
const current = now.getUTCFullYear();
const years = Array.from({length:4}, (_,i)=>current-3+i);
const history = years.map(y => {
  const end = y === current ? now.toISOString() : y + '-12-31T23:59:59Z';
  return `y${y}: contributionsCollection(from:"${y}-01-01T00:00:00Z",to:"${end}") {
    contributionCalendar { weeks { contributionDays { date contributionCount } } }
  }`;
}).join('\n');
const query = `query($after: String) {
  user(login: "Aayush-Pandey05") {
    ${history}
    followers { totalCount }
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      nodes { stargazerCount primaryLanguage { name } }
      pageInfo { hasNextPage endCursor }
    }
    contributionsCollection {
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel } } }
    }
  }
}`;

let after = null, user;
const repos = [];
do {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { after } }),
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw Error('GitHub HTTP ' + res.status);
  const { data, errors } = await res.json();
  if (errors) throw Error(errors.map(e => e.message).join('; '));
  user = data.user;
  const { nodes, pageInfo } = user.repositories;
  repos.push(...nodes);
  after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
} while (after);

const c = user.contributionsCollection;
const { weeks, totalContributions } = c.contributionCalendar;
const days = weeks.flatMap(w => w.contributionDays);
if (days.length < 360 || !repos.length) throw Error('Incomplete activity data');
let streak = 0, best = 0, active = 0;
for (const d of days) {
  if (d.contributionCount) { streak++; active++; } else streak = 0;
  best = Math.max(streak, best);
}
const date = s => new Date(s + 'T00:00:00Z');
const format = (s,opts) => date(s).toLocaleDateString('en-GB',{timeZone:'UTC', ...opts});
const stamp = s => format(s, {day:'numeric',month:'short',year:'numeric'});
const colors = ['#242341','#473a83','#8254dc','#ea77bd','#60f4dc'];
const levels = ['NONE','FIRST_QUARTILE','SECOND_QUARTILE','THIRD_QUARTILE','FOURTH_QUARTILE'];
const cells = [];
const step = 946 / weeks.length;
let lastLabel = -4;
weeks.forEach((week,i) => {
  const x = 67 + i * step;
  for (const day of week.contributionDays) {
    const dt = date(day.date);
    if (dt.getUTCDate() === 1 && i-lastLabel >= 4 && i < weeks.length - 2) {
      cells.push(`<text x="${x}" y="147">${format(day.date,{month:'short'})}</text>`);
      lastLabel = i;
    }
    const y = 159 + dt.getUTCDay()*18;
    const level = levels.indexOf(day.contributionLevel);
    if (level === -1) throw Error('Unknown contribution level');
    cells.push(`<rect x="${x.toFixed(1)}" y="${y}" width="15" height="15" rx="3" fill="${colors[level]}"${level ? ' class="lit" style="animation-delay:-'+(6-i*.09).toFixed(2)+'s"' : ''}/>`);
  }
});
const stats = [
  [totalContributions, 'Contributions'],[active,'Active days'],[best+' days','Longest streak'],
  [c.totalCommitContributions,'Commits'],[c.totalPullRequestContributions,'Pull requests'],[c.totalIssueContributions,'Issues opened']
];
const counts = new Map();
for (const r of repos) {
  const lang = r.primaryLanguage?.name;
  if (lang) counts.set(lang,(counts.get(lang) || 0)+1);
}
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const top = [...counts].sort((a,b)=>b[1]-a[1]).slice(0,4);
const annual = years.map(y => user['y'+y].contributionCalendar.weeks
  .flatMap(w=>w.contributionDays)
  .filter(d=>d.date.startsWith(String(y)))
  .reduce((sum,d)=>sum+d.contributionCount,0));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 482" width="1040" height="482" role="img">
<title>${totalContributions} contributions over ${active} days, ${stamp(days[0].date)} to ${stamp(days.at(-1).date)}</title>
<style>
text {font: 15px 'Segoe UI',Arial,sans-serif;fill:#c4c0df}
.num {font-size:31px;font-weight:700;fill:#fff}
.tag {font:bold 15px monospace;letter-spacing:2px;fill:#60f4dc}
@media (prefers-reduced-motion:no-preference){.lit{animation:pulse 6s infinite}@keyframes pulse{0%,12%,100%{opacity:1}5%{opacity:.55}}}
</style>
<rect width="1040" height="482" rx="20" fill="#111128"/>
<text x="28" y="34" class="tag">GITHUB ACTIVITY</text>
<text x="1010" y="34" text-anchor="end">${stamp(days[0].date)} – ${stamp(days.at(-1).date)}</text>
${stats.map(([num,label],i)=>`<text x="${28+i*168}" y="81" class="num">${num.toLocaleString('en-US')}</text><text x="${28+i*168}" y="105">${label}</text>`).join('\n')}
<text x="20" y="190">Mon</text><text x="20" y="226">Wed</text><text x="20" y="262">Fri</text>
${cells.join('\n')}
<text x="28" y="313">${repos.length} public non-fork repos   ·   ${repos.reduce((s,r)=>s+r.stargazerCount,0)} stars earned   ·   ${user.followers.totalCount} follower${user.followers.totalCount===1?'':'s'}</text>
<text x="818" y="313">Less</text>${colors.map((color,i)=>`<rect x="${861+i*20}" y="300" width="15" height="15" rx="3" fill="${color}"/>`).join('')}<text x="966" y="313">More</text>
<path d="M28 339H1012" stroke="#383458"/>
<text class="tag" x="28" y="386">TOP LANGUAGES</text>
${top.map(([name,count],i)=>`<circle cx="${248+i*197}" cy="380" r="6" fill="${colors[4-i]}"/><text x="${262+i*197}" y="386" style="font-size:17px">${escape(name)} · ${count} repo${count===1?'':'s'}</text>`).join('\n')}
<path d="M28 412H1012" stroke="#383458"/>
<text class="tag" x="28" y="452">CONTRIBUTIONS</text>
${years.map((y,i)=>`<text x="${242+i*197}" y="452" style="font-size:17px">${y}${i===3?' YTD':''} <tspan dx="7" fill="#60f4dc" font-weight="bold">${annual[i].toLocaleString('en-US')}</tspan></text>`).join('\n')}
</svg>`;

await mkdir('assets',{recursive:true});
await writeFile('assets/activity.svg', svg+'\n');
console.log('Rendered',days.length,'days and',repos.length,'repositories');
