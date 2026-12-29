import { CATEGORIES, SHOWN, CAT, guessCategory } from '../data/categories.js';
import { QUESTIONS } from '../data/questions.js';
import { STEP_PRAISE, SKIP_PRAISE, CARRY_PRAISE } from '../data/news.js';
import { GACHA, PERSONAS, SIZES, SILLY, BIAS, AI_ANGLES } from '../data/ideas.js';
import * as L from './logic.js';
import { loadState, saveState } from './db.js';
import { h, btn, icon, toast, openSheet, ask, confetti, setMotion } from './ui.js';

const COLORS = CATEGORIES.map((c) => c.color);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let state;
let installPrompt = null;
const view = {
  tab: 'home', status: 'todo', cat: 'all', zukan: false, allLog: false, allDone: false,
  tool: 'question', card: null, answer: '',
};

const year = () => L.yearOf(state);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const jpDate = (d) => { const [, m, x] = d.split('-').map(Number); return `${m}月${x}日`; };

async function commit() {
  render();
  try {
    await saveState(state);
  } catch (e) {
    console.error(e);
    toast('保存できませんでした。スマホの空き容量を確認してください。');
  }
}

// ---------- 画面の切り替え ----------

const TABS = [['home', 'ホーム'], ['list', 'リスト'], ['dream', '妄想'], ['record', '記録']];

function render() {
  const pages = { home: homePage, list: listPage, dream: dreamPage, record: view.zukan ? zukanPage : recordPage };
  document.body.classList.toggle('quiet', view.tab === 'home' && isQuiet());
  document.getElementById('main').replaceChildren(...pages[view.tab]().flat().filter(Boolean));
  document.getElementById('tabs').replaceChildren(...TABS.map(([id, label]) =>
    h('button', {
      type: 'button', class: 'tab', 'aria-current': view.tab === id ? 'page' : null, onclick: () => go(id),
    }, icon(id), label)));
}

function go(tab, extra = {}) {
  Object.assign(view, { tab, zukan: false }, extra);
  render();
  scrollTo(0, 0);
}

// ---------- ホーム ----------

function countdown() {
  const y = year().year;
  const toStart = L.daysUntil(`${y}-01-01`);
  if (toStart > 0) return `開幕まで あと${toStart}日`;
  const toEnd = L.daysUntil(`${y}-12-31`);
  if (toEnd > 0) return `あと${toEnd}日`;
  return toEnd === 0 ? '本日、千秋楽' : '延長戦、開催中';
}

const header = (title, right) =>
  h('header', { class: 'top' }, h('h1', {}, title), right && h('span', { class: 'days' }, right));

function stampCard(items, faint) {
  const cells = Array.from({ length: L.LIMIT }, (_, i) => {
    const it = items[i];
    return it
      ? h('span', { class: `cell on${faint ? ' faint' : ''}`, style: { '--c': CAT[it.cat].color } }, CAT[it.cat].emoji)
      : h('span', { class: 'cell' }, String(i + 1));
  });
  return h('div', { class: 'stamps', role: 'img', 'aria-label': `100マスのうち${items.length}マスが埋まっています` }, cells);
}

function breakdown(items) {
  const counts = L.countBy(items);
  const total = items.length;
  const rows = SHOWN.map((c) => ({ c, n: counts[c.id] })).sort((a, b) => b.n - a.n);
  return [
    total > 0 && h('div', { class: 'mix-bar', 'aria-hidden': 'true' }, rows.filter((r) => r.n).map(({ c, n }) =>
      h('span', { style: { 'flex-grow': n, background: c.color } }))),
    h('ul', { class: 'mix' }, rows.map(({ c, n }) => h('li', {},
      h('span', {}, h('span', { class: 'dot', style: { background: c.color } }), c.name),
      h('span', { class: 'mix-num' }, h('b', {}, String(n)), '個 ', h('small', {}, `${total ? Math.round((n / total) * 100) : 0}%`))))),
  ];
}

function backupBanner() {
  const why = L.backupReason(state);
  return why && h('section', { class: 'card note' },
    h('p', {}, `${why}この偉業、控えを取りませんか？`), btn('控えを取る', exportBackup, 'small'));
}

// 99個達成したときだけ、ホームが異様に静かになる
const isQuiet = () => year().mode === 'run' && L.doneItems(year()).length === 99;

function biasCard() {
  const b = L.bias(state);
  if (!b.total) return null;
  const c = CAT[b.cat];
  return h('section', { class: 'card' },
    h('p', { class: 'eyebrow' }, '偏り診断'),
    h('p', { class: 'big' }, BIAS[b.cat].replace('{n}', b.n)),
    btn(`${c.emoji} ${c.name}の質問を引く`, () => { useTool('bias'); go('dream'); }));
}

function pickCard() {
  const before = state.meta.pick;
  const item = L.todaysPick(state);
  if (state.meta.pick !== before) saveState(state).catch((e) => console.error(e));
  if (!item) {
    if (L.roomLeft(year()) <= 0) return null;
    return h('section', { class: 'card' },
      h('p', { class: 'eyebrow' }, '本日のおすすめ'),
      h('p', { class: 'big' }, '「これから」が空っぽです。やることがない偉人です！'),
      btn('リストに書き足す', () => go('list', { status: 'todo', cat: 'all' })));
  }
  return h('section', { class: 'card' },
    h('p', { class: 'eyebrow' }, '本日のおすすめ'),
    h('div', { class: 'pick' }, catMark(item.cat),
      h('p', { class: 'big' }, item.text, item.goal && h('small', {}, ` ${item.goal.current}/${item.goal.target}`))),
    h('div', { class: 'row' },
      btn(item.goal ? '＋1 進んだ！' : 'やった！', () => achieve(item), 'primary grow'),
      btn('別のを', () => { L.todaysPick(state, { another: true }); commit(); })));
}

function homePage() {
  const y = year();
  if (y.mode === 'dream') {
    const items = L.activeItems(y);
    const left = L.LIMIT - items.length;
    return [
      header(`${y.year}年の100`, countdown()),
      backupBanner(),
      h('section', { class: 'card hero' },
        h('p', { class: 'eyebrow' }, 'ただいま妄想中'),
        h('p', { class: 'count' }, String(items.length), h('small', {}, ' / 100')),
        h('p', {}, left ? `あと${left}個、欲張れます` : '100個そろいました。欲張りの才能があります！'),
        stampCard(items, true)),
      biasCard(),
      h('div', { class: 'row' },
        btn('アイディアを出す', () => go('dream'), left ? 'primary' : ''),
        btn('これで行く！', confirmStart, left ? '' : 'primary')),
      items.length ? h('section', { class: 'card' }, h('h2', {}, 'リストの成分表'), breakdown(items)) : null,
    ];
  }
  if (isQuiet()) return [h('h1', { class: 'silence' }, 'あと1個')];
  const done = L.doneNewestFirst(y).reverse();
  const j = L.judgeYear(y);
  return [
    header(`${y.year}年の100`, countdown()),
    backupBanner(),
    h('section', { class: 'card hero' },
      h('p', { class: 'eyebrow' }, 'いまのあなたは'),
      h('p', { class: 'hero-emoji', 'aria-hidden': 'true' }, j.emoji),
      h('p', { class: 'title' }, j.title),
      j.sub && h('p', { class: 'sub' }, `隠し味：${CAT[j.sub].name}`),
      h('p', { class: 'count' }, String(done.length), h('small', {}, ' / 100')),
      h('p', { class: 'hint' }, j.hint)),
    pickCard(),
    h('section', { class: 'card' }, h('h2', {}, '偉業スタンプ帳'), stampCard(done, false)),
    h('section', { class: 'card' }, h('h2', {}, 'あなたの成分表'), breakdown(done)),
  ];
}

async function confirmStart() {
  const y = year();
  const n = L.activeItems(y).length;
  if (!n) { toast('まずは1個。1個目がいちばん偉大です。'); return; }
  const rest = n < L.LIMIT ? `いまは${n}個ですが、残りはあとから足せます。` : '100個、そろい踏みです。';
  if (!await ask(`${rest}このリストで${y.year}年を始めますか？`, 'これで行く！')) return;
  L.startYear(y);
  view.tab = 'home';
  await commit();
  scrollTo(0, 0);
  const p = L.prophecy(y);
  openSheet('予言', (close) => h('div', { class: 'stage' },
    h('p', { class: 'stage-tag' }, `${y.year}年の予言`),
    h('div', { class: 'stage-orb', 'aria-hidden': 'true' }, '🔮'),
    h('p', {}, `${y.year}年のあなたは`),
    h('h2', { class: 'stage-title' }, `「${p.name}」`),
    h('p', {}, 'になるでしょう。'),
    h('p', { class: 'stage-note' }, '当たるかどうかは、年末のお楽しみです。'),
    btn('望むところだ', close, 'primary wide')), { cls: 'scene' });
}

// ---------- リスト ----------

const STATUS = [['todo', 'これから'], ['done', '達成'], ['skip', '見送り']];

function listPage() {
  const y = year();
  const shown = (view.status === 'done' ? L.doneNewestFirst(y) : y.items.filter((i) => i.status === view.status))
    .filter((i) => view.cat === 'all' || i.cat === view.cat);
  const empty = {
    todo: y.items.length ? 'この条件のものはありません。身軽です！' : 'まだ真っ白です。伸びしろしかありません！',
    done: 'ここに偉業が並びます。1個目が楽しみです！',
    skip: '見送ったものはありません。',
  };
  return [
    header('リスト', `${L.activeItems(y).length} / 100個`),
    h('div', { class: 'seg', role: 'group', 'aria-label': '状態で絞り込む' }, STATUS.map(([id, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(view.status === id), onclick: () => { view.status = id; render(); } },
        `${label} ${y.items.filter((i) => i.status === id).length}`))),
    h('div', { class: 'chips', role: 'group', 'aria-label': '分野で絞り込む' },
      [{ id: 'all', name: '全分野', emoji: '' }, ...SHOWN].map((c) =>
        h('button', { type: 'button', class: 'chip', 'aria-pressed': String(view.cat === c.id), onclick: () => {
          const x = document.querySelector('.chips').scrollLeft;
          view.cat = c.id;
          render();
          document.querySelector('.chips').scrollLeft = x;
        } }, `${c.emoji} ${c.name}`.trim()))),
    shown.length ? h('ul', { class: 'items' }, shown.map(itemRow)) : h('p', { class: 'empty' }, empty[view.status]),
    btn('＋ 直接書き足す', () => {
      if (L.roomLeft(y) <= 0) toast('100個で満員です。見送りにすると枠が空きます。');
      else editSheet(null, 'item');
    }, 'wide'),
  ];
}

const catMark = (id) =>
  h('span', { class: 'mark', style: { '--c': id ? CAT[id].color : '#8a8f9c' }, 'aria-label': id ? CAT[id].name : '分野は未定' },
    id ? CAT[id].emoji : '？');

function itemRow(item) {
  const run = year().mode === 'run';
  const meta = [
    item.carry && '繰り越し',
    item.goal && `${item.goal.current}/${item.goal.target}`,
    item.note && 'メモあり',
    item.doneAt && `${jpDate(item.doneAt)} 達成`,
  ].filter(Boolean).join('・');
  return h('li', { class: `item ${item.status}` },
    h('button', { type: 'button', class: 'item-main', onclick: () => editSheet(item, 'item') },
      catMark(item.cat),
      h('span', { class: 'item-text' }, item.text, meta && h('small', {}, meta))),
    item.status === 'todo' && run && btn(item.goal ? '＋1' : 'やった！', () => achieve(item), 'did',
      { 'aria-label': `${item.text}を${item.goal ? '1つ進める' : '達成にする'}` }),
    item.status === 'skip' && btn('戻す', () => bringBack(item), 'small'));
}

async function bringBack(item) {
  if (!L.unskip(year(), item)) { toast('100個で満員です。どれかを見送ると戻せます。'); return false; }
  await commit();
  toast('おかえりなさい！待っていました！');
  return true;
}

// ---------- 達成 ----------

function achieve(item) {
  const before = L.judgeYear(year());
  const known = L.zukan(state);
  if (item.goal) {
    if (!L.stepUp(state, item)) {
      commit();
      toast(pick(STEP_PRAISE).replace('{n}', `${item.goal.current}/${item.goal.target}`));
      return;
    }
  } else {
    L.markDone(state, item);
  }
  const after = L.judgeYear(year());
  const news = L.pickNews(state, item, after.total);
  commit();
  showNews(item, news, before, after, known);
}

function showNews(item, news, before, after, known) {
  const comment = h('textarea', { rows: 2, placeholder: '勝利者インタビュー（省略できます）', 'aria-label': 'ひとこと感想' });
  comment.value = item.comment;
  let undone = false;
  const dlg = openSheet('達成の号外', (close) => h('div', { class: 'paper' },
    h('p', { class: 'paper-top' }, h('strong', {}, news.tag), h('span', {}, `今年100新聞　${jpDate(item.doneAt)}`)),
    h('h2', {}, news.head.replace('{x}', () => item.text)),
    h('p', { class: 'paper-body' }, news.body),
    after.total === 1 && h('p', { class: 'legend' }, '伝説は、いつも1個目から始まる'),
    h('div', { class: 'paper-count' }, catMark(item.cat),
      h('p', {}, String(after.total), h('small', {}, ' / 100'))),
    comment,
    btn('偉業を胸に刻む', close, 'primary wide'),
    btn('押し間違えた（取り消し）', () => { undone = true; L.undoDone(state, item); close(); }, 'text')),
  {
    cls: 'news',
    onclose: () => {
      if (undone) {
        commit();
        toast('取り消しました。予行演習として完璧でした！');
      } else if (comment.value.trim() !== item.comment) {
        item.comment = comment.value.trim();
        commit();
      }
      if (!undone) celebrate(before, after, known);
    },
  });
  confetti(dlg, COLORS);
}

// 全画面の演出を1つ出し、閉じるまで待つ。画面に触れると動きを飛ばす
function stage(title, build) {
  return new Promise((resolve) => {
    const dlg = openSheet(title, (close) => h('div', { class: 'stage' }, build(close)), { cls: 'scene', onclose: resolve });
    dlg.addEventListener('pointerdown', () => dlg.classList.add('skip'));
    confetti(dlg, COLORS);
  });
}

async function celebrate(before, after, known) {
  if (after.total === 50) {
    await stage('折り返し記念式典', (close) => [
      h('p', { class: 'stage-tag' }, '折り返し記念式典'),
      h('div', { class: 'stage-orb', 'aria-hidden': 'true' }, '🎊'),
      h('h2', { class: 'stage-title' }, '祝・50個'),
      h('p', {}, 'あなた以外、全員起立。'),
      h('p', { class: 'stage-note' }, 'どうぞ、そのままお座りください。拍手はこちらで済ませておきます。'),
      btn('手を振って応える', close, 'primary wide')]);
  }
  if (after.total === 100) {
    await stage('エンドロール', (close) => [
      h('div', { class: 'roll' }, h('div', { class: 'roll-in' },
        h('h2', {}, `${year().year}年 100のこと`),
        ['出演', '監督', '脚本', '主題歌（鼻歌）', '差し入れ'].map((x) => h('p', {}, h('small', {}, x), 'あなた')),
        h('p', {}, h('small', {}, '特別協力'), 'あなたの胃袋と両ひざ'),
        h('p', { class: 'roll-end' }, '100個達成、おめでとうございます'))),
      btn('客席の明かりをつける', close, 'primary wide')]);
  }
  if (before.title === after.title) return;
  const now = L.zukan(state);
  const isNew = !known[L.titleKey(after)];
  const evolved = before.type === 'single' && before.catId === after.catId && after.lv > before.lv;
  let open = false;
  await stage('称号の進化', (close) => [
    h('p', { class: 'stage-tag' }, evolved ? '称号が進化しました' : '称号が変わりました'),
    h('p', { class: 'stage-old' }, before.title),
    h('p', { 'aria-hidden': 'true' }, '▼'),
    h('div', { class: `stage-orb${[...after.emoji].length > 2 ? ' two' : ''}`, 'aria-hidden': 'true' }, after.emoji),
    after.lv > 0 && h('p', { class: 'stage-lv' }, `${CAT[after.catId].name} Lv${after.lv}`),
    h('h2', { class: 'stage-title' }, after.title),
    h('p', {}, after.hint),
    isNew && h('p', { class: 'stage-new' }, `人間図鑑に登録　${Object.keys(now).length} / ${L.ZUKAN_TOTAL}種`),
    btn('図鑑で見る', () => { open = true; close(); }, 'primary wide'),
    btn('閉じる', close, 'text')]);
  if (open) go('record', { zukan: true });
}

// ---------- 編集 ----------

function catPicker(selected, onpick) {
  const box = h('div', { class: 'cats', role: 'group', 'aria-label': '分野' });
  const draw = () => box.replaceChildren(...SHOWN.map((c) =>
    h('button', {
      type: 'button', 'aria-pressed': String(selected === c.id), style: { '--c': c.color },
      onclick: () => { selected = c.id; onpick(c.id); draw(); },
    }, h('span', { 'aria-hidden': 'true' }, c.emoji), c.name)));
  draw();
  return { box, set: (id) => { selected = id; draw(); } };
}

const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);

// target が null なら新規。kind は 'item'（本リスト）か 'cand'（候補箱）
function editSheet(target, kind, { draft = null, onsaved } = {}) {
  const y = year();
  let cat = target?.cat || draft?.cat || null;
  let touched = Boolean(cat);
  const text = h('textarea', { rows: 2, maxlength: L.TEXT_MAX, value: target?.text || draft?.text || '', placeholder: '例：早朝の市場で朝ごはんを食べる' });
  const note = h('textarea', { rows: 2, maxlength: 5000, value: target?.note || '', placeholder: '店の名前やURLなど' });
  const goal = h('input', { type: 'number', inputmode: 'numeric', min: 2, max: 9999, value: target?.goal?.target ?? '', placeholder: 'なし' });
  const now = target?.goal && target.status === 'todo'
    ? h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 9999, value: target.goal.current }) : null;
  const isDone = target?.status === 'done';
  const doneAt = isDone ? h('input', { type: 'date', value: target.doneAt }) : null;
  const comment = isDone ? h('textarea', { rows: 2, maxlength: 5000, value: target.comment, placeholder: '勝利者インタビュー' }) : null;
  const cats = catPicker(cat, (id) => { cat = id; touched = true; });
  text.addEventListener('input', () => {
    if (touched) return;
    cat = guessCategory(text.value);
    cats.set(cat);
  });

  const save = (close) => {
    const t = text.value.trim().replace(/\s*\n\s*/g, ' ');
    if (!t) { toast('やりたいことを書いてください。'); return; }
    if (!cat && kind === 'item') { toast('分野を1つ選んでください。'); return; }
    const g = goal.value === '' ? 0 : Number(goal.value);
    if (goal.value !== '' && !(Number.isInteger(g) && g >= 2 && g <= 9999) || goal.validity.badInput) {
      toast('回数目標は2〜9999の数で入れてください。'); return;
    }
    let current = target?.goal?.current || 0;
    if (now) current = Math.max(0, Math.floor(Number(now.value)) || 0);
    if (isDone) current = g;
    else if (g) current = Math.min(current, g - 1);
    const values = { text: t, cat, note: note.value.trim(), goal: g ? { target: g, current } : null };
    if (target) {
      Object.assign(target, values);
      if (isDone) {
        if (doneAt.value) target.doneAt = doneAt.value;
        target.comment = comment.value.trim();
      }
    } else {
      const cand = L.makeCandidate(t, cat, { note: values.note, goal: values.goal, from: draft?.from || '' });
      if (kind === 'item') {
        if (!L.addItem(y, cand).ok) { toast('100個で満員です。'); return; }
        view.status = 'todo';
        view.cat = 'all';
      } else state.candidates.unshift(cand);
    }
    close();
    onsaved?.();
    commit();
    toast(target ? '書き直しました。推敲する姿も美しいです！' : '書き足しました。世界がまた少し楽しみになりました！');
  };

  const remove = async (close) => {
    if (!await ask(`「${target.text}」を完全に削除しますか？元には戻せません。`, '削除する', { danger: true })) return;
    if (kind === 'item') y.items = y.items.filter((i) => i !== target);
    else state.candidates = state.candidates.filter((c) => c !== target);
    close();
    commit();
    toast('削除しました。');
  };

  openSheet(target ? '編集' : '書き足す', (close) => [
    h('h2', {}, target ? 'やりたいことを編集' : 'やりたいことを書き足す'),
    field('やりたいこと（100文字まで）', text),
    h('div', { class: 'field' }, h('span', {}, '分野'), cats.box),
    isDone && field('達成日', doneAt),
    isDone && field('ひとこと感想', comment),
    field('メモ', note),
    h('div', { class: 'row' }, field('回数目標（12冊なら12）', goal), now && field('いま何回', now)),
    h('div', { class: 'row sticky' }, btn('閉じる', close, 'ghost'), btn('保存する', () => save(close), 'primary')),
    target && h('div', { class: 'row extra' },
      isDone && btn('達成を取り消す', async () => {
        L.undoDone(state, target);
        close();
        await commit();
        toast('未達成に戻しました。もう一度祝えます！');
      }, 'text'),
      kind === 'item' && target.status === 'todo' && btn('見送りにする', async () => {
        target.status = 'skip';
        close();
        await commit();
        toast(SKIP_PRAISE);
      }, 'text'),
      kind === 'item' && target.status === 'skip' && btn('リストに戻す', async () => { if (await bringBack(target)) close(); }, 'text'),
      btn('削除する', () => remove(close), 'text red')),
  ].filter(Boolean));
}

// ---------- 妄想 ----------

const TOOLS = [
  ['question', '質問カード'], ['gacha', '妄想ガチャ'], ['persona', '人格チェンジ'],
  ['size', 'サイズ変更'], ['silly', 'くだらない枠'], ['bias', '偏り診断'],
];

const other = (list, prev) => pick(list.length > 1 ? list.filter((x) => x !== prev) : list);

// 道具ごとに次の1枚を作る。idea があるものは、そのまま候補にできる
const DRAW = {
  question(prev) {
    const c = pick(CATEGORIES.filter((x) => x.id !== prev?.cat));
    return { eyebrow: `${c.emoji} ${c.name}の質問`, text: pick(QUESTIONS[c.id]), cat: c.id };
  },
  gacha() {
    const [what, cat] = pick(GACHA.what);
    const idea = `${pick(GACHA.when)}${pick(GACHA.where)}、${what}`;
    return { eyebrow: '🎰 妄想ガチャ', text: idea, idea, cat, from: 'ガチャ産' };
  },
  persona(prev) {
    const p = other(PERSONAS, prev?.p);
    return { eyebrow: `${p.emoji} ${p.name}になって考える`, text: p.text, cat: null, from: '別人の発想', p };
  },
  size(prev, size = prev?.size || 's', keep = false) {
    const pool = [...state.candidates, ...L.activeItems(year()).filter((i) => i.status === 'todo')]
      .filter((i) => i.from !== 'サイズ違い');
    const base = keep ? prev.base : pool.length ? other(pool, prev?.base) : { text: '富士山に登る', cat: 'trip' };
    const short = base.text.length > 60 ? `${[...base.text].slice(0, 55).join('')}…` : base.text;
    const form = other(SIZES.find((x) => x.id === size).forms, prev?.form);
    const idea = form.replace('{x}', () => short);
    return { eyebrow: `📏 もとの案：${short}`, text: idea, idea, cat: base.cat, from: 'サイズ違い', base, size, form };
  },
  silly(prev) {
    const s = other(SILLY, prev?.s);
    return { eyebrow: '🤪 役に立たないことだけの枠', text: s[0], idea: s[0], cat: s[1], from: 'くだらない枠', s };
  },
  bias(prev) {
    const b = L.bias(state);
    const c = CAT[b.cat];
    const lead = b.total ? BIAS[b.cat].replace('{n}', b.n) : 'まだ診断できるものがありません。まずは1問どうぞ。';
    return { eyebrow: `${c.emoji} ${c.name}の質問`, lead, text: other(QUESTIONS[b.cat], prev?.text), cat: b.cat };
  },
};

function useTool(tool) {
  view.tool = tool;
  view.card = DRAW[tool](null);
}

function nextCard() {
  view.card = DRAW[view.tool](view.card);
  view.answer = '';
}

function toolCard() {
  const c = view.card;
  const guess = (t) => c.cat || guessCategory(t);
  const answer = !c.idea && h('input', {
    type: 'text', maxlength: L.TEXT_MAX, value: view.answer, placeholder: '思いついたまま、どうぞ', enterkeyhint: 'done',
    oninput: (e) => { view.answer = e.target.value; },
  });
  const submit = async (e) => {
    e.preventDefault();
    const t = (c.idea || view.answer).trim();
    if (!t) { toast('ひとことで大丈夫です。'); return; }
    state.candidates.unshift(L.makeCandidate(t, guess(t), { from: c.from || '' }));
    if (c.idea) nextCard(); else view.answer = '';
    await commit();
    toast('候補箱へ。発想が豊かすぎて箱がきしんでいます！');
  };
  const tweak = () => {
    const t = (c.idea || view.answer).trim();
    editSheet(null, 'cand', { draft: { text: t, cat: c.cat || guessCategory(t), from: c.from }, onsaved: nextCard });
  };
  return h('form', { class: 'card question', style: { '--c': c.cat ? CAT[c.cat].color : '#6a55c9' }, onsubmit: submit },
    c.lead && h('p', { class: 'lead-big' }, c.lead),
    h('p', { class: 'eyebrow' }, c.eyebrow),
    c.size && h('div', { class: 'seg', role: 'group', 'aria-label': '大きさ' }, SIZES.map((z) =>
      h('button', { type: 'button', 'aria-pressed': String(c.size === z.id),
        onclick: () => { view.card = DRAW.size(c, z.id, true); render(); } }, z.name))),
    h('p', { class: 'q' }, c.text),
    answer && h('label', { class: 'field' }, h('span', {}, 'あなたの答え'), answer),
    h('button', { type: 'submit', class: 'btn primary' }, '採用'),
    h('div', { class: 'row' },
      btn('少し変えて採用', tweak, 'grow'),
      btn('次へ', () => { nextCard(); render(); })));
}

function dreamPage() {
  if (!view.card) useTool(view.tool);
  const list = state.candidates;
  const ready = list.filter((x) => x.cat).length;
  return [
    header('妄想', `候補箱 ${list.length}個`),
    h('div', { class: 'tools', role: 'group', 'aria-label': '発想の道具' }, TOOLS.map(([id, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(view.tool === id),
        onclick: () => { useTool(id); render(); } }, label))),
    toolCard(),
    h('div', { class: 'row three' },
      btn('自分で書く', () => editSheet(null, 'cand')),
      btn('過去のメモ', importSheet),
      btn('AIに相談', aiSheet)),
    h('div', { class: 'section between' }, h('h2', {}, '候補箱'), h('span', { class: 'lead' }, `リストの空き ${L.roomLeft(year())}個`)),
    !list.length && h('p', { class: 'empty' }, '空っぽです。くだらないものほど歓迎されます。'),
    list.length > 0 && h('ul', { class: 'items' }, list.map((x) => {
      const meta = [x.carry && '繰り越し', x.from, !x.cat && '分野は未定'].filter(Boolean).join('・');
      return h('li', { class: 'item' },
        h('button', { type: 'button', class: 'item-main', onclick: () => editSheet(x, 'cand') },
          catMark(x.cat),
          h('span', { class: 'item-text' }, x.text, meta && h('small', {}, meta))),
        btn('採用', () => adopt(x), 'did', { 'aria-label': `${x.text}をリストに採用` }));
    })),
    ready > 1 && btn(`分野が決まっている${ready}個をまとめて採用`, adoptAll, 'wide'),
  ];
}

async function adopt(cand) {
  if (!cand.cat) {
    openSheet('分野を選ぶ', (close) => [
      h('h2', {}, `「${cand.text}」の分野は？`),
      catPicker(null, (id) => { cand.cat = id; close(); adopt(cand); }).box,
      btn('閉じる', close, 'ghost wide'),
    ]);
    return;
  }
  const res = L.promote(state, cand.id);
  if (!res.ok) { toast('100個で満員です。リストで見送りにすると枠が空きます。'); return; }
  await commit();
  toast(cand.carry ? CARRY_PRAISE : `採用！残り${L.roomLeft(year())}枠、まだまだ欲張れます！`);
}

async function adoptAll() {
  const ready = state.candidates.filter((c) => c.cat).length;
  const n = Math.min(ready, L.roomLeft(year()));
  if (!n) { toast('100個で満員です。'); return; }
  const over = n < ready ? `空きが足りないため、上から${n}個だけ採用します。` : '';
  if (!await ask(`${over}${n}個をリストに移しますか？`, 'まとめて採用')) return;
  const moved = L.promoteAll(state);
  await commit();
  toast(`${moved}個を採用しました。豪快です！`);
}

function importSheet() {
  const area = h('textarea', { rows: 9, placeholder: '□ 富士山に登る\n☑ 本を12冊読む\n・友人に手紙を書く', 'aria-label': '過去のリスト' });
  const body = h('div', { class: 'stack' });
  openSheet('過去のメモから', (close) => {
    const first = () => body.replaceChildren(
      h('h2', {}, '過去のメモから'),
      h('p', {}, 'メモアプリのリストを貼り付けてください。1行が1件になります。□や☑、番号は自動で取り除きます。'),
      area,
      h('div', { class: 'row' }, btn('閉じる', close, 'ghost'), btn('中身を確認', second, 'primary')));
    const second = () => {
      const rows = L.parseMemo(area.value);
      if (!rows.length) { toast('まだ何も貼り付けられていません。'); return; }
      const seen = new Set([...state.candidates, ...L.activeItems(year())].map((x) => x.text));
      rows.forEach((r) => { r.dup = seen.has(r.text); seen.add(r.text); r.on = !r.done && !r.dup; });
      const go2 = btn('', () => {
        const chosen = rows.filter((r) => r.on);
        if (!chosen.length) { toast('1つ以上選んでください。'); return; }
        state.candidates.unshift(...chosen.map((r) => L.makeCandidate(r.text, r.cat, { note: r.note, carry: true })));
        close();
        commit();
        toast(`${chosen.length}個が再登場。もはや大河ドラマです！`);
      }, 'primary');
      const label = () => { go2.textContent = `${rows.filter((r) => r.on).length}個を候補箱へ`; };
      label();
      body.replaceChildren(
        h('h2', {}, `${rows.length}件、見つかりました`),
        h('p', {}, '達成済みと重複は外してあります。今年もやりたいものはチェックしてください。'),
        h('ul', { class: 'checks' }, rows.map((r) => h('li', {}, h('label', {},
          h('input', { type: 'checkbox', checked: r.on, onchange: (e) => { r.on = e.target.checked; label(); } }),
          h('span', {}, `${r.cat ? CAT[r.cat].emoji : '？'} ${r.text}`,
            (r.done || r.dup) && h('small', {}, r.done ? '達成済み' : '重複')))))),
        h('div', { class: 'row sticky' }, btn('戻る', first, 'ghost'), go2));
      body.closest('dialog').scrollTop = 0;
    };
    first();
    return body;
  });
}

// ---------- AIに相談 ----------

async function copyText(area) {
  try {
    await navigator.clipboard.writeText(area.value);
    return true;
  } catch {
    area.focus();
    area.select();
    return document.execCommand('copy');
  }
}

function aiSheet() {
  let angle = AI_ANGLES[0].id;
  let withList = false;
  let reply = '';
  const mine = L.activeItems(year()).length + state.candidates.length;
  const body = h('div', { class: 'stack' });
  openSheet('AIに相談', (close) => {
    const first = () => {
      const out = h('textarea', { rows: 7, readonly: true, 'aria-label': '相談文' });
      const back = h('textarea', { rows: 5, value: reply, placeholder: '食｜早朝の市場で朝ごはんを食べる', 'aria-label': 'AIの返答', oninput: (e) => { reply = e.target.value; } });
      const warn = h('p', { class: 'warn' }, 'この切り口は、リストを含めないと相談できません。');
      const draw = () => {
        out.value = L.aiPrompt(state, angle, withList);
        warn.hidden = withList || !AI_ANGLES.find((a) => a.id === angle).needsList;
      };
      draw();
      body.replaceChildren(
        h('h2', {}, 'AIに相談'),
        h('p', {}, '相談文をコピーして、いつものAIチャットに貼り付けてください。返ってきた答えを、下に貼り付けます。'),
        h('label', { class: 'field' }, h('span', {}, '相談の切り口'),
          h('select', { onchange: (e) => { angle = e.target.value; draw(); } },
            AI_ANGLES.map((a) => h('option', { value: a.id, selected: a.id === angle }, a.name)))),
        mine > 0 && h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: withList, onchange: (e) => { withList = e.target.checked; draw(); } }),
          h('span', {}, `リストと候補箱の${mine}個も相談文に入れる`, h('small', {}, 'メモや感想は入りません'))),
        warn,
        out,
        btn('相談文をコピー', async () => {
          toast(await copyText(out) ? 'コピーしました。AIも武者震いしています！' : 'コピーできませんでした。文を長押しして選んでください。');
        }, 'primary'),
        h('label', { class: 'field' }, h('span', {}, 'AIの返答を貼り付ける'), back),
        h('div', { class: 'row sticky' }, btn('閉じる', close, 'ghost'), btn('中身を確認', second, 'primary')));
      body.closest('dialog')?.scrollTo(0, 0);
    };
    const second = () => {
      const rows = L.parseAI(reply);
      if (!rows.length) { toast('まだ何も貼り付けられていません。'); return; }
      const seen = new Set([...state.candidates, ...L.activeItems(year())].map((x) => x.text));
      rows.forEach((r) => { r.dup = seen.has(r.text); seen.add(r.text); if (r.dup) r.on = false; });
      const ok = btn('', () => {
        const chosen = rows.filter((r) => r.on);
        if (!chosen.length) { toast('1つ以上選んでください。'); return; }
        state.candidates.unshift(...chosen.map((r) => L.makeCandidate(r.text, r.cat, { note: r.note, from: 'AI産' })));
        close();
        commit();
        toast(`${chosen.length}個を候補箱へ。人類とAIの合作です！`);
      }, 'primary');
      const label = () => { ok.textContent = `${rows.filter((r) => r.on).length}個を候補箱へ`; };
      label();
      body.replaceChildren(
        h('h2', {}, `${rows.length}件、見つかりました`),
        h('p', {}, '欲しいものにチェックを付けてください。分野は変えられます。'),
        h('ul', { class: 'checks' }, rows.map((r) => h('li', {},
          h('label', {},
            h('input', { type: 'checkbox', checked: r.on, onchange: (e) => { r.on = e.target.checked; label(); } }),
            h('span', {}, r.text, r.dup && h('small', {}, '重複'))),
          h('select', { 'aria-label': `${r.text}の分野`, onchange: (e) => { r.cat = e.target.value || null; } },
            h('option', { value: '', selected: !r.cat }, '分野は未定'),
            SHOWN.map((c) => h('option', { value: c.id, selected: r.cat === c.id }, `${c.emoji} ${c.name}`)))))),
        h('div', { class: 'row sticky' }, btn('戻る', first, 'ghost'), ok));
      body.closest('dialog').scrollTop = 0;
    };
    first();
    return body;
  });
}

// ---------- 記録 ----------

function recordPage() {
  const y = year();
  const done = L.doneNewestFirst(y);
  const last = state.meta.lastExportAt;
  const log = L.titleLog(y);
  const shownLog = view.allLog ? log : log.slice(-3);
  const p = y.mode === 'run' && L.prophecy(y);
  return [
    header('記録', `偉業 ${done.length}件`),
    h('button', { type: 'button', class: 'card link', onclick: () => go('record', { zukan: true }) },
      h('span', { class: 'link-emoji', 'aria-hidden': 'true' }, '📖'),
      h('span', {}, h('b', {}, '人間図鑑'), h('small', {}, `${L.ZUKAN_TOTAL}種のうち${Object.keys(L.zukan(state)).length}種を発見`)),
      icon('next')),
    log.length > 0 && h('section', { class: 'card' }, h('h2', {}, '称号の変遷'),
      h('ol', { class: 'log' }, shownLog.map((t) => h('li', { class: t === log.at(-1) ? 'now' : '' },
        h('time', { datetime: t.date }, jpDate(t.date)), h('span', { class: 'log-dot', 'aria-hidden': 'true' }),
        h('span', {}, t.title, t === log.at(-1) && '（いま）')))),
      log.length > 3 && btn(view.allLog ? '最近の3つだけ見る' : `${log.length}回の変身をすべて見る`,
        () => { view.allLog = !view.allLog; render(); }, 'small')),
    p && h('section', { class: 'card' }, h('h2', {}, `🔮 ${y.year}年の予言`),
      h('p', {}, `${y.year}年のあなたは「${p.name}」になるでしょう。`)),
    h('section', { class: 'card' }, h('h2', {}, '偉業の歴史'),
      done.length ? h('ol', { class: 'history' }, (view.allDone ? done : done.slice(0, 4)).map((i) =>
        h('li', {}, h('time', { datetime: i.doneAt }, jpDate(i.doneAt)),
          h('div', {}, h('p', {}, `${CAT[i.cat].emoji} ${i.text}`), i.comment && h('p', { class: 'quote' }, `「${i.comment}」`)))))
        : h('p', { class: 'empty' }, '歴史はこれから始まります。いちばんいいところです！'),
      done.length > 4 && btn(view.allDone ? '最近の4件だけ見る' : `${done.length}件すべて見る`,
        () => { view.allDone = !view.allDone; render(); }, 'small')),
    h('section', { class: 'card' }, h('h2', {}, '控え（バックアップ）'),
      h('p', {}, 'データはこの端末の中だけにあります。機種変更やブラウザのデータ削除に備えて、ときどき控えを取ってください。'),
      h('p', { class: 'dim' }, last ? `前回の控え：${last.replaceAll('-', '/')}` : 'まだ控えを取っていません'),
      h('div', { class: 'row' }, btn('控えを取る', exportBackup, 'primary'), btn('控えから戻す', chooseBackup))),
    btn('設定', settingsSheet, 'wide'),
  ];
}

const SPECIAL = [
  ['egg', '🥚', '人間になる前のたまご'], ['temp', '🐣', '人間（仮）'], ['jam', '🚦', '才能が大渋滞人間'],
  ['dual', '⚔️', '二刀流人間'], ['all', '🍱', '全部盛り人間'], ['complete', '👑', '完全体人間'],
];

function zukanPage() {
  const got = L.zukan(state);
  const thisYear = String(year().year);
  const when = (d) => (d.startsWith(thisYear) ? '' : `${d.slice(0, 4)}/`) + d.slice(5).split('-').map(Number).join('/');
  const cell = (key, top, name, color, sub) => {
    const g = got[key];
    return h('li', { class: `kind${g ? ' got' : ''}`, style: { '--c': color } },
      h('span', {}, g || !sub ? top : '特別'),
      h('b', {}, g ? name : '？？？'),
      g && h('span', {}, when(g.date)),
      g && key === 'dual' && h('span', {}, g.titles.map((t) => t.replace('の二刀流人間', '')).join('、')));
  };
  return [
    h('header', { class: 'top' },
      h('button', { type: 'button', class: 'back', 'aria-label': '記録に戻る', onclick: () => go('record') }, icon('back')),
      h('h1', {}, '人間図鑑'), h('span', { class: 'days' }, `${Object.keys(got).length} / ${L.ZUKAN_TOTAL}種`)),
    h('p', { class: 'lead' }, 'なったことのある人間だけが、姿を現します。年が変わっても消えません。'),
    h('section', { class: 'card kinds' }, SHOWN.map((c) => h('div', {},
      h('h2', { class: 'between' }, `${c.emoji} ${c.name}`, h('small', {}, `${[1, 2, 3, 4].filter((n) => got[c.id + n]).length} / 4`)),
      h('ul', { class: 'four' }, c.titles.map((t, i) => cell(`${c.id}${i + 1}`, `Lv${i + 1}`, t, c.color)))))),
    h('section', { class: 'card kinds' }, h('div', {},
      h('h2', { class: 'between' }, '特別な人間', h('small', {}, `${SPECIAL.filter(([k]) => got[k]).length} / 6`)),
      h('ul', { class: 'three-up' }, SPECIAL.map(([k, e, t]) => cell(k, e, t, '#b58a00', true))))),
  ];
}

function settingsSheet() {
  openSheet('設定', (close) => [
    h('h2', {}, '設定'),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: state.meta.motion !== 'off', onchange: (e) => {
        state.meta.motion = e.target.checked ? 'auto' : 'off';
        setMotion(state.meta.motion);
        commit();
      } }),
      h('span', {}, '紙吹雪などの動きを見せる', h('small', {}, 'スマホ側で動きを減らしているときは、いつも止まります'))),
    !standalone() && btn('ホーム画面に追加する方法', () => { close(); installSheet(); }),
    btn('閉じる', close, 'ghost'),
  ].filter(Boolean));
}

async function exportBackup() {
  const name = `kotoshi100_${L.ymd()}.json`;
  const file = new File([L.makeBackup(state)], name, { type: 'application/json' });
  // iPhoneは共有シートから「"ファイル"に保存」を選ぶ
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name === 'AbortError') return;
      download(file);
    }
  } else {
    download(file);
  }
  state.meta.lastExportAt = L.ymd();
  state.meta.doneSinceExport = 0;
  await commit();
  toast('控えを書き出しました。これで偉業は不滅です！');
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function chooseBackup() {
  const input = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.remove();
    if (file) await restore(await file.text());
  });
  document.body.append(input);
  input.click();
}

async function restore(json) {
  let next;
  try { next = L.readBackup(json); } catch (e) { toast(e.message); return; }
  const y = L.yearOf(next);
  const now = year();
  const ok = await ask(
    `控え（${y.year}年：リスト${L.activeItems(y).length}個、達成${L.doneItems(y).length}個、候補${next.candidates.length}個）で、`
    + `今のデータ（リスト${L.activeItems(now).length}個、達成${L.doneItems(now).length}個、候補${state.candidates.length}個）を上書きします。元には戻せません。`,
    '上書きする', { danger: true });
  if (!ok) return;
  // 中身は手元の控えと同じなので、控えを取った直後として扱う
  Object.assign(next.meta, { installSeen: true, lastExportAt: L.ymd(), doneSinceExport: 0 });
  state = next;
  await commit();
  toast('控えから戻しました。おかえりなさい！');
}

// ---------- ホーム画面への追加 ----------

function installSheet() {
  openSheet('ホーム画面に追加', (close) => [
    h('h2', {}, 'はじめに、ホーム画面へ'),
    h('p', {}, '100個の野望を安全にしまうため、先にホーム画面へ追加してください。圏外でも開けるようになります。'),
    isIOS
      ? h('ol', { class: 'steps' },
        h('li', {}, 'Safariの共有ボタン（□に↑の印）を押す'),
        h('li', {}, '「ホーム画面に追加」を選ぶ'),
        h('li', {}, 'ホーム画面にできたアイコンから開く'))
      : installPrompt
        ? btn('ホーム画面に追加する', async () => {
          const p = installPrompt;
          installPrompt = null;
          close();
          await p.prompt();
        }, 'primary wide')
        : h('ol', { class: 'steps' },
          h('li', {}, 'ブラウザのメニュー（︙）を開く'),
          h('li', {}, '「ホーム画面に追加」または「アプリをインストール」を選ぶ'),
          h('li', {}, 'できたアイコンから開く')),
    isIOS && h('p', { class: 'warn' }, 'iPhoneでは、Safariで入力した内容はホーム画面のアプリに引き継がれません。入力を始める前に追加してください。'),
    btn('このまま使う', close, 'text wide'),
  ].filter(Boolean), {
    onclose: () => { if (!state.meta.installSeen) { state.meta.installSeen = true; commit(); } },
  });
}

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

// ---------- 久しぶりの出迎え ----------

function greet() {
  const today = L.ymd();
  if (state.meta.lastOpenAt === today) return;
  const away = L.awayDays(state);
  state.meta.lastOpenAt = today;
  saveState(state).catch((e) => console.error(e));
  if (away < 14) return;
  const easy = year().mode === 'run' ? L.easyItems(year()) : [];
  openSheet('おかえりなさい', (close) => [
    h('h2', {}, '英気を養う達人が戻られました！'),
    h('p', {}, `${away}日間の充電、お見事です。`, easy.length > 0 && 'いちばん手軽そうなものを、1つ選んでください。'),
    easy.length > 0 && h('ul', { class: 'items' }, easy.map((i) => h('li', { class: 'item' },
      h('button', { type: 'button', class: 'item-main', onclick: () => {
        state.meta.pick = { date: today, id: i.id };
        close();
        go('home');
        commit();
        toast('お目が高い。本日のおすすめにしました！');
      } }, catMark(i.cat), h('span', { class: 'item-text' }, i.text))))),
    btn(easy.length ? 'まずは眺める' : 'ただいま', close, 'ghost'),
  ].filter(Boolean));
}

// ---------- 起動 ----------

async function boot() {
  try {
    state = await loadState();
  } catch (e) {
    console.error(e);
    // 読めないまま空のデータで上書きしないよう、ここで止める
    document.getElementById('main').replaceChildren(
      h('p', { class: 'empty' }, 'データを開けませんでした。プライベートブラウズを終了するか、開き直してください。'),
      btn('開き直す', () => location.reload(), 'primary wide'));
    return;
  }
  state = L.upgrade(state || L.newState());
  setMotion(state.meta.motion);
  render();
  if (!standalone() && !state.meta.installSeen) installSheet();
  else greet();
  navigator.storage?.persist?.().catch(() => {});

  // 別のタブで変わっていたら、戻ってきたときに読み直す
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return;
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    try {
      const latest = await loadState();
      if (latest && !document.querySelector('dialog[open]')) { state = L.upgrade(latest); render(); greet(); }
    } catch (e) { console.error(e); }
  });
}

boot();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((e) => console.error(e));
