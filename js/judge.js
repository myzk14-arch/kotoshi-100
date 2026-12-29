// 「○○人間」の判定（仕様書 4章）
import { CATEGORIES, CAT } from '../data/categories.js';

const LEVELS = [2, 3, 6, 10]; // Lv1〜Lv4 になる達成数

function levelOf(n) {
  let lv = 1;
  LEVELS.forEach((min, i) => { if (n >= min) lv = i + 1; });
  return lv;
}

// counts: { 分野id: 達成数 }
// recent: 達成が新しい順の分野id。隠し味が同数のときに使う
export function judge(counts, recent = []) {
  const rows = CATEGORIES
    .map((c) => ({ id: c.id, n: counts[c.id] || 0 }))
    .sort((a, b) => b.n - a.n);
  const total = rows.reduce((s, r) => s + r.n, 0);
  const max = rows[0].n;
  const tops = rows.filter((r) => r.n === max);
  const base = { total, sub: null, hint: '', lv: 0 };

  if (total >= 100) {
    return {
      ...base, type: 'complete', emoji: '👑', title: '完全体人間',
      hint: `最多は${tops.map((t) => CAT[t.id].name).join('・')}。もう褒め言葉の在庫がありません`,
    };
  }
  if (total === 0) {
    return { ...base, type: 'egg', emoji: '🥚', title: '人間になる前のたまご', hint: 'あと1個で、人間（仮）' };
  }
  if (total <= 2) {
    return { ...base, type: 'temp', emoji: '🐣', title: '人間（仮）', hint: `あと${3 - total}個で、正体が判明` };
  }
  if (total >= 16 && max * 5 <= total) {
    return { ...base, type: 'all', emoji: '🍱', title: '全部盛り人間', hint: 'どの分野も主役です。欲張りの完成形' };
  }
  if (tops.length >= 3) {
    return { ...base, type: 'jam', emoji: '🚦', title: '才能が大渋滞人間', hint: 'どれかがあと1個で、頭ひとつ抜けます' };
  }
  if (tops.length === 2) {
    const names = tops.map((t) => CAT[t.id].name).join('×');
    return {
      ...base, type: 'dual', emoji: tops.map((t) => CAT[t.id].emoji).join(''),
      title: `${names}の二刀流人間`, hint: 'どちらかがあと1個で、均衡が破れます',
    };
  }

  const cat = CAT[tops[0].id];
  const lv = levelOf(max);
  const second = rows[1].n >= 2 ? rows.filter((r) => r.n === rows[1].n).map((r) => r.id) : [];
  const sub = recent.find((id) => second.includes(id)) || second[0] || null;
  return {
    ...base, type: 'single', catId: cat.id, emoji: cat.emoji, title: cat.titles[lv - 1], lv, sub,
    hint: lv < 4
      ? `${cat.name}をあと${LEVELS[lv] - max}個で、${cat.titles[lv]}`
      : `${cat.name}の頂点。ここから先は神話の領域です`,
  };
}
