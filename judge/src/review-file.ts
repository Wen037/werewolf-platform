import type { Lang } from '../shared/boards.ts';
import type { Review } from '../shared/review.ts';
import { dayTexts } from './day-text.ts';
import { daysOf, headOfReview, isWolf, linesOf, pointsText, ranking, reviewTexts, roleNames, signed, type Line } from './review-text.ts';

/** The files a review can be saved as. Both show the whole game at once and need no network. */
export interface FileInfo {
  lang: Lang;
  brand: string;
  /** Room and its number. */
  room: string;
  /** The review on this site. Null when it is only kept for a while. */
  link: string | null;
}

/** The nights and days, in order. */
function partsOf(review: Review, lang: Lang): { title: string; dark: boolean; lines: Line[] }[] {
  const t = reviewTexts[lang];
  return daysOf(review).flatMap((n) => {
    const night = linesOf(review, { night: n }, lang);
    const day = linesOf(review, { day: n }, lang);
    return [
      { title: t.night(n), dark: true, lines: night.length ? night : [{ who: '', text: t.quiet }] },
      ...(day.length ? [{ title: t.day(n), dark: false, lines: day }] : []),
    ];
  });
}

const seatNo = (seat: number, lang: Lang) => (lang === 'zh' ? `${seat} 号` : `Seat ${seat}`);
const colon = (lang: Lang) => (lang === 'zh' ? '：' : ': ');

export function reviewTxt(review: Review, { lang, brand, room, link }: FileInfo): string {
  const t = reviewTexts[lang];
  const { board, result, date } = headOfReview(review, lang);
  const section = (title: string, lines: string[]) => [`【${title}】`, ...lines, ''];
  return [
    `${brand} · ${t.title}`,
    `${board} · ${result}`,
    `${date} · ${t.day(review.lastDay)} · ${room}`,
    '',
    ...section(t.allRoles, review.players.map((p) => `${seatNo(p.seat, lang)} ${p.name}${colon(lang)}${roleNames(p.roles, lang)}`)),
    ...partsOf(review, lang).flatMap((part) => section(part.title, part.lines.map(({ who, text }) => (who ? `${who}${colon(lang)}${text}` : text)))),
    ...section(t.scores, ranking(review).map((p) => {
      const items = pointsText(p.items, lang);
      return `${signed(p.score)}  ${seatNo(p.seat, lang)} ${p.name}${p.mvp ? ` [${dayTexts[lang].mvp}]` : ''}${items && `${colon(lang)}${items}`}`;
    })),
    ...(link ? [`${t.online}${colon(lang)}${link}`, ''] : []),
  ].join('\n');
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Names are whatever people typed, so nothing goes into the page without this. */
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const CSS = `
:root{color-scheme:dark}
*{box-sizing:border-box;margin:0;padding:0}
body{background:#13112a radial-gradient(60rem 40rem at 50% 0,#4a1f5c,#2a1a4a 45%,transparent) no-repeat;color:#f5f3f9;font:16px/1.5 'Noto Sans SC','PingFang SC','Microsoft YaHei',sans-serif;overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{max-width:44rem;margin:auto;padding:24px 20px 40px}
h1,h2{font-family:'Noto Serif SC','Songti SC',serif;font-weight:900;line-height:1.25}
h1{font-size:36px}h2{font-size:20px;margin:28px 0 12px}
.soft{color:#dad2ec;font-size:14px}
.box{background:#241d47;border:1px solid #4d4570;border-radius:18px;overflow:hidden}
.roles{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:14px 4px;padding:16px;text-align:center;font-size:13px}
.roles span{display:block}
img{border-radius:50%;background:#cfc6e6;object-fit:cover;display:block}
.roles img{width:52px;height:52px;margin:0 auto 4px;box-shadow:0 0 0 2.5px #8f86b3}
.wolf img{box-shadow:0 0 0 2.5px #ff5c7a}.wolf .role{color:#ff8ba3}
.part{padding:16px}.dark{background:#17122f}
h3{font-size:14px;color:#f4b544;margin-bottom:8px}
.line{display:grid;grid-template-columns:96px 1fr;gap:12px;margin-top:8px}
.line dt{color:#dad2ec}.line .all{grid-column:1/-1}
.scores{list-style:none;padding:0 16px}
.scores li{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #4d4570}
.scores li:first-child{border:0}
.scores img{width:40px;height:40px;flex:none}
.scores div{flex:1;min-width:0}.scores .soft{display:block}
.scores b{font-size:20px;font-variant-numeric:tabular-nums}
.mvp{background:#f4b544;color:#1c1433;border-radius:4px;padding:0 6px;font-size:12px;margin-left:8px}
footer{margin-top:28px;text-align:center}a{color:#f4b544}
`;

/** `faces` has a `data:` address for each avatar text, so the page holds its own pictures. */
export function reviewHtml(review: Review, faces: Map<string, string>, { lang, brand, room, link }: FileInfo): string {
  const t = reviewTexts[lang];
  const { board, result, date } = headOfReview(review, lang);
  const face = (avatar: string) => `<img src="${esc(faces.get(avatar) ?? '')}" alt="">`;
  const line = ({ who, text }: Line) => `<div class="line">${who ? `<dt>${esc(who)}</dt><dd>` : '<dd class="all">'}${esc(text)}</dd></div>`;
  return `<!doctype html>
<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(`${t.title} · ${board} · ${brand}`)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<p class="soft">${esc(`${t.title} · ${board}`)}</p>
<h1>${esc(result)}</h1>
<p class="soft">${esc(`${date} · ${t.day(review.lastDay)} · ${room}`)}</p>
<h2>${esc(t.allRoles)}</h2>
<ul class="box roles">
${review.players.map((p) => `<li${isWolf(p.roles) ? ' class="wolf"' : ''}>${face(p.avatar)}<strong>${esc(seatNo(p.seat, lang))}</strong><span class="role">${esc(roleNames(p.roles, lang))}</span><span class="soft">${esc(p.name)}</span></li>`).join('\n')}
</ul>
<h2>${esc(t.title)}</h2>
<div class="box">
${partsOf(review, lang).map((part) => `<section class="part${part.dark ? ' dark' : ''}"><h3>${esc(part.title)}</h3><dl>${part.lines.map(line).join('')}</dl></section>`).join('\n')}
</div>
<h2>${esc(t.scores)}</h2>
<ul class="box scores">
${ranking(review).map((p) => `<li>${face(p.avatar)}<div><strong>${esc(`${seatNo(p.seat, lang)} ${p.name}`)}</strong>${p.mvp ? `<span class="mvp">${esc(dayTexts[lang].mvp)}</span>` : ''}<span class="soft">${esc(pointsText(p.items, lang))}</span></div><b>${esc(signed(p.score))}</b></li>`).join('\n')}
</ul>
<footer class="soft">${esc(brand)}${link ? ` · <a href="${esc(link)}">${esc(t.online)}</a>` : ''}</footer>
</main>
</body>
</html>
`;
}

/** Without the characters that Windows does not allow in a file name. */
export function fileName(review: Review, { lang, room }: FileInfo, ending: 'txt' | 'html'): string {
  const { board } = headOfReview(review, lang);
  const ended = new Date(review.endedAt);
  const date = [ended.getFullYear(), ended.getMonth() + 1, ended.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  return `${[reviewTexts[lang].title, board, date, room].join(' ').replace(/[\\/:*?"<>|]+/g, ' ')}.${ending}`;
}
