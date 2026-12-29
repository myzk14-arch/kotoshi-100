// データの形と操作。画面には触らない。
import { CAT, CATEGORIES, SHOWN, guessCategory } from '../data/categories.js';
import { judge } from './judge.js';
import { NEWS } from '../data/news.js';
import { CAT_NEWS, SPECIAL_NEWS } from '../data/news-cat.js';
import { AI_ANGLES } from '../data/ideas.js';

export const LIMIT = 100;
export const TEXT_MAX = 100;
const VERSION = 1;

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function ymd(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function newYear(year) {
  return { year, mode: 'dream', startedAt: null, startBreakdown: null, items: [] };
}

// 10月以降に使い始めたら、来年のリストを作る
export function newState(now = new Date()) {
  const year = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
  return {
    version: VERSION,
    currentYear: year,
    years: { [year]: newYear(year) },
    candidates: [],
    meta: {
      firstUsedAt: ymd(now), lastExportAt: null, doneSinceExport: 0, installSeen: false, recentNews: [],
      lastOpenAt: ymd(now), pick: null, motion: 'auto',
    },
  };
}

// 前の版で保存したデータに、あとから増えた項目を足す
export function upgrade(state, now = new Date()) {
  state.meta = { ...newState(now).meta, ...state.meta };
  return state;
}

export const yearOf = (state) => state.years[state.currentYear];
export const activeItems = (y) => y.items.filter((i) => i.status !== 'skip');
export const doneItems = (y) => y.items.filter((i) => i.status === 'done');
export const roomLeft = (y) => LIMIT - activeItems(y).length;

export function countBy(items) {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, 0]));
  items.forEach((i) => { if (counts[i.cat] !== undefined) counts[i.cat] += 1; });
  return counts;
}

export function doneNewestFirst(y) {
  return doneItems(y).sort((a, b) =>
    (b.doneAt || '').localeCompare(a.doneAt || '') || (b.doneSeq || 0) - (a.doneSeq || 0));
}

export function judgeYear(y) {
  return judge(countBy(doneItems(y)), doneNewestFirst(y).map((i) => i.cat));
}

// ---- 称号の変遷と人間図鑑 ----
// 図鑑は保存せず、達成の記録から毎回組み立てる。取り消した達成の称号は、自然に消える。

export const ZUKAN_TOTAL = 38;
export const titleKey = (j) => (j.type === 'single' ? `${j.catId}${j.lv}` : j.type);

export function titleLog(y) {
  if (y.mode !== 'run') return [];
  const log = [];
  const add = (j, date) => {
    if (log.at(-1)?.title !== j.title) log.push({ key: titleKey(j), title: j.title, emoji: j.emoji, date });
  };
  add(judge({}), y.startedAt);
  const counts = {};
  const recent = [];
  for (const i of doneNewestFirst(y).reverse()) {
    counts[i.cat] = (counts[i.cat] || 0) + 1;
    recent.unshift(i.cat);
    add(judge(counts, recent), i.doneAt);
  }
  return log;
}

// { 称号のkey: { date: 初めてなった日, titles: その枠でなった称号 } }
export function zukan(state) {
  const got = {};
  for (const y of Object.values(state.years).sort((a, b) => a.year - b.year)) {
    for (const t of titleLog(y)) {
      got[t.key] ||= { date: t.date, titles: [] };
      if (!got[t.key].titles.includes(t.title)) got[t.key].titles.push(t.title);
    }
  }
  return got;
}

// ---- 予言・おすすめ・号外 ----

export function prophecy(y) {
  const b = y.startBreakdown;
  const max = b ? Math.max(...Object.values(b)) : 0;
  if (!max) return null;
  const tops = CATEGORIES.filter((c) => b[c.id] === max);
  if (tops.length > 2) return { emoji: '🍱', name: '何にでもなれる人間' };
  return { emoji: tops.map((c) => c.emoji).join(''), name: `${tops.map((c) => c.name).join('と')}の人間` };
}

const any = (list) => list[Math.floor(Math.random() * list.length)];

// 今日のおすすめ。同じ日は同じものを出す。another なら引き直す
export function todaysPick(state, { another = false, now = new Date() } = {}) {
  const todo = yearOf(state).items.filter((i) => i.status === 'todo');
  if (!todo.length) return null;
  const p = state.meta.pick;
  const cur = todo.find((i) => i.id === p?.id);
  if (cur && p.date === ymd(now) && !another) return cur;
  const others = todo.filter((i) => i !== cur);
  const item = any(others.length ? others : todo);
  state.meta.pick = { date: ymd(now), id: item.id };
  return item;
}

const HEAVY = /旅行|海外|一周|離島|資格|検定|マラソン|km|キロ|引っ越|転職|起業|登山|泊|毎日|毎月|冊|貯金|留学/;
const LIGHT = /電話|予約|連絡|手紙|メール|調べ|片付|片づ|捨て|買う|食べ|飲む|見直/;

// 手軽そうな順に n 件
export function easyItems(y, n = 5) {
  const score = (i) => (HEAVY.test(i.text) ? 30 : 0) - (LIGHT.test(i.text) ? 20 : 0)
    + (i.goal ? i.goal.target - i.goal.current : 0) + (i.cat === 'trip' ? 10 : 0) + i.text.length / 4;
  return y.items.filter((i) => i.status === 'todo').sort((a, b) => score(a) - score(b)).slice(0, n);
}

export const awayDays = (state, now = new Date()) => -daysUntil(state.meta.lastOpenAt, now);

// 号外を選ぶ。直前5回と同じものは出さない。番号は 共通 0〜、分野別 100〜
export function pickNews(state, item, total) {
  if (SPECIAL_NEWS[total]) return SPECIAL_NEWS[total];
  const base = (CATEGORIES.findIndex((c) => c.id === item.cat) + 1) * 100;
  const own = CAT_NEWS[item.cat].map((news, i) => ({ id: base + i, news }));
  const common = NEWS.map((news, i) => ({ id: i, news }));
  const recent = state.meta.recentNews;
  const chosen = any((Math.random() < 0.65 ? own : common).filter((n) => !recent.includes(n.id)));
  state.meta.recentNews = [...recent, chosen.id].slice(-5);
  return chosen.news;
}

export function makeCandidate(text, cat = null, extra = {}) {
  return {
    id: newId(), text: text.trim().slice(0, TEXT_MAX), cat, note: '', goal: null, carry: false, from: '',
    createdAt: ymd(), ...extra,
  };
}

function toItem(c) {
  return { ...c, status: 'todo', doneAt: null, doneSeq: 0, comment: '' };
}

export function addItem(y, cand) {
  if (roomLeft(y) <= 0) return { ok: false, reason: 'full' };
  if (!CAT[cand.cat]) return { ok: false, reason: 'cat' };
  const item = toItem(cand);
  y.items.push(item);
  return { ok: true, item };
}

export function promote(state, id) {
  const cand = state.candidates.find((c) => c.id === id);
  if (!cand) return { ok: false, reason: 'missing' };
  const res = addItem(yearOf(state), cand);
  if (res.ok) state.candidates = state.candidates.filter((c) => c.id !== id);
  return res;
}

export function promoteAll(state) {
  let moved = 0;
  for (const c of [...state.candidates]) if (promote(state, c.id).ok) moved += 1;
  return moved;
}

export function startYear(y) {
  y.mode = 'run';
  y.startedAt = ymd();
  y.startBreakdown = countBy(activeItems(y));
}

export function markDone(state, item) {
  item.status = 'done';
  item.doneAt = ymd();
  item.doneSeq = Date.now();
  if (item.goal) item.goal.current = item.goal.target;
  state.meta.doneSinceExport += 1;
}

// 回数目標を1つ進める。目標に届いたら true
export function stepUp(state, item) {
  item.goal.current += 1;
  if (item.goal.current >= item.goal.target) {
    markDone(state, item);
    return true;
  }
  return false;
}

export function undoDone(state, item) {
  item.status = 'todo';
  item.doneAt = null;
  item.doneSeq = 0;
  if (item.goal) item.goal.current = item.goal.target - 1;
  state.meta.doneSinceExport = Math.max(0, state.meta.doneSinceExport - 1);
}

export function unskip(y, item) {
  if (roomLeft(y) <= 0) return false;
  item.status = 'todo';
  return true;
}

export function daysUntil(dateStr, now = new Date()) {
  const [a, b, c] = dateStr.split('-').map(Number);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(a, b - 1, c) - today) / 86400000);
}

export function backupReason(state, now = new Date()) {
  const m = state.meta;
  const has = state.candidates.length || Object.values(state.years).some((y) => y.items.length);
  if (!has) return null;
  if (m.doneSinceExport >= 10) return `${m.lastExportAt ? '前回の控えから' : 'これまでに'}${m.doneSinceExport}件も達成しています。`;
  const days = -daysUntil(m.lastExportAt || m.firstUsedAt, now);
  if (days >= 30) return `${m.lastExportAt ? '前回の控え' : '使い始めて'}から${days}日たちました。`;
  return null;
}

// ---- メモの取り込み ----

const DONE_MARK = /^(?:[☑✅✔✓🗹]\ufe0f?|[-*+・]?\s*\[[xX✓]\])/u;
const LEADS = [
  /^(?:[-*+]\s+|[・•●○◯◆◇▪▫])/u,
  /^\[[ 　xX✓]?\]/u,
  /^[□☐☑✅✔✓🗹■⬜]\ufe0f?/u,
  /^[0-9０-９]{1,3}\s*[.．)）、:：](?![0-9０-９])/u,
  /^[①-⑳㉑-㉟㊱-㊿]/u,
];

// 行頭の記号や番号を取り除く
function stripLead(raw) {
  let s = raw.trim();
  let done = false;
  for (let changed = true; changed;) {
    changed = false;
    if (DONE_MARK.test(s)) done = true;
    for (const re of LEADS) {
      if (re.test(s)) { s = s.replace(re, '').trim(); changed = true; }
    }
  }
  return { s, done };
}

// 100文字を超えた分は、メモに全文を残す
function fit(s) {
  if (s.length <= TEXT_MAX) return { text: s, note: '' };
  const chars = [...s];
  while (chars.join('').length > TEXT_MAX) chars.pop();
  return { text: chars.join(''), note: s };
}

export function parseMemo(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const { s, done } = stripLead(raw);
    if (s) out.push({ ...fit(s), done, cat: guessCategory(s) });
  }
  return out;
}

// ---- AIへの橋渡し ----

const CAT_NAMES = {
  food: ['食', '食べ物'], trip: ['旅・おでかけ', '旅', 'おでかけ', '旅行'], learn: ['学び'], body: ['からだ', '体', '身体'],
  hobby: ['趣味・創作', '趣味', '創作'], people: ['人とのつながり', 'つながり'],
  home: ['暮らし・お金', '暮らし', 'お金'], work: ['仕事・挑戦', '挑戦', '仕事'],
};

function catFromName(s) {
  const name = s.replace(/[\p{Extended_Pictographic}\ufe0f\s*_`【】[\]「」]/gu, '');
  return Object.keys(CAT_NAMES).find((id) => CAT_NAMES[id].includes(name)) || null;
}

// リストと候補箱を合わせて、いちばん少ない分野
export function bias(state) {
  const all = [...activeItems(yearOf(state)), ...state.candidates];
  const counts = countBy(all);
  const cat = Object.keys(counts).reduce((a, b) => (counts[b] < counts[a] ? b : a));
  return { cat, n: counts[cat], total: all.length };
}

// 感想やメモは含めない
export function aiPrompt(state, angleId, withList) {
  const angle = AI_ANGLES.find((a) => a.id === angleId) || AI_ANGLES[0];
  const list = [...activeItems(yearOf(state)), ...state.candidates];
  const counts = countBy(list);
  const lack = [...CATEGORIES].sort((a, b) => counts[a.id] - counts[b.id]).slice(0, 3).map((c) => c.name).join('」「');
  const lines = [
    '「今年やりたい100のこと」のアイディア出しを手伝ってください。', '',
    '・20個出してください。',
    `・${angle.ask.replace('{lack}', lack)}`,
    '・1行に1件、必ず「分野｜やりたいこと」の形で書いてください。前置き、番号、説明は不要です。',
    `・分野は次の8つから選んでください：${SHOWN.map((c) => c.name).join('、')}`,
    '・やりたいことは、それぞれ40文字以内にしてください。', '',
    '例：食｜早朝の市場で朝ごはんを食べる',
  ];
  if (withList && list.length) {
    lines.push('', angle.needsList ? '【今のリスト】' : '【今のリスト】（これと重ならない案をお願いします）',
      ...list.map((i) => `${i.cat ? CAT[i.cat].name : '未定'}｜${i.text}`));
  }
  return lines.join('\n');
}

// 「分野｜やりたいこと」を読む。形が崩れていても、行ごとに拾う
export function parseAI(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const { s } = stripLead(raw.replace(/\*\*|`/g, ''));
    if (!s || /^[-|｜:：\s=_]+$/.test(s) || /^#/.test(s)) continue;
    let cells = s.split(/[｜|]/).map((x) => x.trim()).filter(Boolean);
    const colon = cells.length === 1 && s.match(/^([^:：]{1,10})[:：]\s*(.+)$/);
    if (colon && catFromName(colon[1])) cells = [colon[1], colon[2]];
    if (cells[0] === '分野') continue;
    const at = cells.findIndex((c) => catFromName(c));
    const shaped = cells.length > 1;
    const cat = shaped && at >= 0 ? catFromName(cells[at]) : null;
    const body = !shaped ? cells[0] : cells.slice(cat ? at + 1 : 1).join(' ');
    if (!body) continue;
    out.push({ ...fit(stripLead(body).s || body), cat, shaped });
  }
  // 形どおりの行があるなら、そうでない行は前置きとみて外しておく
  const any = out.some((r) => r.shaped);
  return out.map(({ shaped, ...r }) => ({ ...r, on: shaped || !any }));
}

// ---- バックアップ ----

export function makeBackup(state) {
  return JSON.stringify({ app: 'kotoshi100', exportedAt: new Date().toISOString(), state }, null, 1);
}

const str = (v, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, min, max, def) => (Number.isInteger(v) && v >= min && v <= max ? v : def);
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

function cleanCandidate(c) {
  const text = str(c?.text, TEXT_MAX).trim();
  if (!text) return null;
  const target = int(c.goal?.target, 2, 9999, 0);
  return {
    id: str(c.id, 60) || newId(), text, cat: CAT[c.cat] ? c.cat : null, note: str(c.note),
    goal: target ? { target, current: int(c.goal.current, 0, target, 0) } : null,
    carry: c.carry === true, from: str(c.from, 20), createdAt: date(c.createdAt) || ymd(),
  };
}

function cleanItem(i) {
  const c = cleanCandidate(i);
  if (!c || !c.cat) return null;
  const status = ['todo', 'done', 'skip'].includes(i.status) ? i.status : 'todo';
  return {
    ...c, status,
    doneAt: status === 'done' ? date(i.doneAt) || ymd() : null,
    doneSeq: status === 'done' ? int(i.doneSeq, 0, Number.MAX_SAFE_INTEGER, 0) : 0,
    comment: str(i.comment),
  };
}

// 壊れたファイルや別のファイルなら Error を投げる
export function readBackup(json) {
  let data;
  try { data = JSON.parse(json); } catch { throw new Error('ファイルを読み取れませんでした。'); }
  const s = data?.state;
  if (data?.app !== 'kotoshi100' || !s || typeof s.years !== 'object' || !s.years) {
    throw new Error('「今年やりたい100のこと」のバックアップではないようです。');
  }
  if (!(s.version <= VERSION)) throw new Error('新しい版のアプリで作られたファイルです。アプリを更新してください。');

  const years = {};
  for (const y of Object.values(s.years)) {
    const n = int(y?.year, 2000, 2200, 0);
    if (!n || !Array.isArray(y.items)) throw new Error('年のデータが壊れています。');
    const items = y.items.map(cleanItem);
    if (items.includes(null)) throw new Error('リストのデータが壊れています。');
    const year = { ...newYear(n), mode: y.mode === 'run' ? 'run' : 'dream', startedAt: date(y.startedAt), items };
    if (activeItems(year).length > LIMIT) throw new Error('リストが100個を超えています。');
    if (y.startBreakdown && typeof y.startBreakdown === 'object') {
      year.startBreakdown = Object.fromEntries(CATEGORIES.map((c) => [c.id, int(y.startBreakdown[c.id], 0, LIMIT, 0)]));
    }
    years[n] = year;
  }
  if (!years[s.currentYear]) throw new Error('今の年のデータがありません。');
  const candidates = (Array.isArray(s.candidates) ? s.candidates : []).map(cleanCandidate);
  if (candidates.includes(null)) throw new Error('候補箱のデータが壊れています。');
  const m = s.meta || {};
  return {
    version: VERSION, currentYear: s.currentYear, years, candidates,
    meta: {
      firstUsedAt: date(m.firstUsedAt) || ymd(), lastExportAt: date(m.lastExportAt),
      doneSinceExport: int(m.doneSinceExport, 0, 100000, 0), installSeen: m.installSeen === true,
      recentNews: (Array.isArray(m.recentNews) ? m.recentNews : []).filter(Number.isInteger).slice(-5),
      lastOpenAt: date(m.lastOpenAt) || ymd(),
      pick: date(m.pick?.date) && typeof m.pick.id === 'string' ? { date: m.pick.date, id: str(m.pick.id, 60) } : null,
      motion: m.motion === 'off' ? 'off' : 'auto',
    },
  };
}
