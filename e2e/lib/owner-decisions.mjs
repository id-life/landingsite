// The owner's own changes to his original design, recorded once.
//
// The rule (the owner, 2026-11-16): the original, the production build 6a90671 that the reference server shows, is the
// reference for text and composition. It stands for everything this file does not name. From 2026-11-17 the owner also
// changes his original himself, and each such change is one entry of DECISIONS: his words as he wrote them, the date,
// the site commit that built it, and exactly what it covers. Two kinds of test read this file and nothing else:
//   - the guards that protect a change (specs/browser/owner-*.spec.mjs, specs/http/owner-decisions.spec.mjs,
//     specs/static/owner-decisions.spec.mjs) take their contract from the entry: which papers, in which order, under
//     which heading, at which windows;
//   - the guards that compare a build with the original ask whether a difference they found is one of these changes,
//     each by the narrowest question that makes it right:
//       decidedText()    the text guards (wave1-text.all): one whole string, on one page, on the devices named, in
//                        the state named;
//       decidedPlace()   the header guard (lib/layout-walk.mjs): one string, in one section, at one window, and at
//                        most so many px higher than on the original;
//       decidedRenames() the font-size guard (wave1-font.all): a renamed string is paired with the string it
//                        replaced, so it is still held to the original's size. This one exempts nothing.
//     No entry exempts a section, a screen or a page, and whatever is not named here fails as before.
// An entry without the owner's words is not a decision. To add one: README.md, "The owner's decisions".

/** Collapse white space, as the text guards do before they compare. */
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const DECISIONS = [
  {
    id: 'spectrum-three-papers',
    date: '2026-11-17',
    words: 'see screenshot. for spectrum - 现在的排版太拥挤了, 不行. 就留3篇 (留3篇引用最多的), 剩下的是一个 more> 按钮, 点一下在这个页面展开可以 可以就按引用数排序. 移到下面去, 赞助移到中间. 要不然 logo 都被挤没了. 看图就懂我要怎么改了',
    english: 'the current layout is too crowded, it will not do. Keep just 3 papers (the 3 most cited), the rest is a more> button, clicking it to expand on this page is fine; it can simply be ordered by citation count. Move it down, move the sponsors to the middle. Otherwise the logos are squeezed out.',
    built: 'e8c77cc',
    change: 'Spectrum shows the three most cited papers at rest, "more" opens the others in place with the most cited first, and the bands run lists, supporters, papers from top to bottom',
    // Text a build shows because of this decision that the original does not show there.
    text: [
      { route: '/spectrum', devices: ['laptop', 'tablet'], state: 'rest', text: 'more', why: 'the label of the control that opens the other three papers' },
    ],
    // Where a text starts higher on the screen than on the original because of this decision. One window so far: a
    // wide, short laptop window (1366x641), where the section closes the gaps between its bands so that all three end
    // above the bottom controls (on the original the logos run under them there). The three list headings start at
    // 126.7 px, on the original at 140.9 px; the header ends at 91 px.
    place: [
      { project: 'tier1-laptop-1366x641', section: '/spectrum', texts: ['Translation & Publishing', 'Evangelism', 'Digital Twin'], higherBy: 16, why: 'the bands close up in a wide, short window so that the supporters and the papers end above the bottom controls' },
    ],
    contract: {
      route: '/spectrum',
      atRest: 3,
      // Most cited first. `citations` is each paper's count at Crossref ("is-referenced-by-count") as read on
      // 2026-11-17, the day of the decision; the site records the same counts in src/content/initiatives.ts and orders
      // the list by them, papers with the same count in the order the original lists them
      // (specs/static/owner-decisions.spec.mjs holds the two records together).
      citationsRead: '2026-11-17',
      papers: [
        { title: 'Mitochondrial quality control as a central pharmacological target in aging', citations: 6 },
        { title: 'Magnesium as a Bioenergetic Checkpoint Linking Mitochondrial Function, Metabolic Disease, and Aging', citations: 3 },
        { title: 'The GLP-1–Mitochondria Axis in Metabolic Aging', citations: 1 },
        { title: 'Ferroptosis and ovarian senescence: integrating lipid metabolism, iron homeostasis, and established aging pathways', citations: 0 },
        { title: 'Clonal Mosaicism of Mitochondrial DNA Heteroplasmy as a Molecular Clock of Aging', citations: 0 },
        { title: 'Reproducibility-driven clinical translation of spatial multi-omics in precision medicine', citations: 0 },
      ],
      // The control that opens the others: what it reads closed, and its name for a screen reader once open (open it
      // shows a chevron only).
      more: { closed: 'more', open: 'Show fewer' },
      // The three bands of the desktop deck, top to bottom, each found by what it holds.
      bands: ['lists', 'supporters', 'papers'],
      lists: ['Translation & Publishing', 'Evangelism', 'Digital Twin'],
      supporters: { heading: 'Proudly Supporting', logos: 20 },
      // The laptop windows at which nothing of the three bands may sit under the fixed bottom controls. The last two
      // are a laptop screen less the browser's bars, where the original pushes its logos under the controls.
      windows: ['1440x900', '1920x1080', '2000x1144', '1280x800', '1366x768', '1920x960', '1536x730'],
    },
  },
  {
    id: 'spectrum-phone-order',
    date: '2026-11-17',
    // His answer when the lead asked whether the phone should follow the desktop too.
    asked: '手机上 Spectrum 的页序没有改（项目、论文、logo）。要不要也改成和桌面一致（logo 在论文前）？',
    askedEnglish: 'On the phone the order of Spectrum\'s pages has not changed (initiatives, papers, logos). Should it change to match the desktop too (logos before papers)?',
    words: '要改和桌面一致',
    english: 'It should change to match the desktop.',
    built: '07c822e',
    change: 'on the phone, stepping Spectrum\'s pages with the section\'s next arrow shows them in the desktop\'s order: the lists, the supporters\' logos, then the papers, which are the last page (on the original the papers come third and the logos last)',
    // Nothing for the compare guards to let through: none of them reads the order. They read the phone's Spectrum at
    // rest (its first page, unchanged), or page by page whatever the order (the header walk keeps a text's least top over
    // the section's pages; the logo walk judges every page that shows logos). On a build with this order (07c822e) the
    // phone's header walk, logo walks, subject guards through the deck, sweep of /spectrum, clamp and font guards were
    // green; its text guards could not be run there (that server stopped) and read the section's first page only.
    contract: {
      route: '/spectrum',
      // The kinds of page in order, as the bands of the desktop deck (spectrum-three-papers); a kind may take several
      // pages (two pages of lists and two of ten logos today), the papers exactly one, the last.
      order: ['lists', 'supporters', 'papers'],
      windows: ['390x844', '375x667', '430x932'],
    },
  },
  {
    id: 'spectrum-heading',
    date: '2026-11-17',
    words: '有一个小标题, 现在写Peer reviews 论文与综述 改为Papers & Reviews 论文与综述',
    english: 'There is a small heading that now reads Peer reviews 论文与综述. Change it to Papers & Reviews 论文与综述.',
    built: 'e8c77cc',
    change: 'the papers group of Spectrum is headed "Papers & Reviews" (it was "Peer Reviews"); its Chinese name 论文与综述 stays',
    text: [
      { route: '/spectrum', devices: ['laptop', 'tablet'], state: 'rest', text: 'Papers & Reviews', replaces: 'Peer Reviews', why: 'the heading, in place of "Peer Reviews"' },
    ],
    contract: { route: '/spectrum', heading: 'Papers & Reviews', chinese: '论文与综述', retired: 'Peer Reviews', retiredOn: ['/spectrum', '/spectrum/disease-management', '/spectrum/influence-network'] },
  },
  {
    id: 'phone-news-list',
    date: '2026-11-17',
    words: 'Only the news list cannot be reached on the phone, on your site and on ours. -> how to fix this properly. this should be fixed',
    english: null, // written in English
    built: 'e8fd032',
    change: 'on the phone the Insights screen shows the NEWS & TALKS heading and its VIEW ALL, the phone\'s way to the news list (the original draws both under its header, out of reach)',
    text: [
      { route: '/insights', devices: ['phone'], state: 'rest', text: 'NEWS & TALKS', why: 'the heading of the news row; the VIEW ALL beside it is a string the original shows at rest on its other two rows' },
    ],
    // Where the heading and its link start higher than on the original because of this decision: the build starts the
    // column at the header's bottom (the original centres it, which cuts its top away on a phone), so on the phone version
    // scaled to an upright iPad mini (744x1133) both start about 12 px higher (110.2 and 114.1 px against 122.5 and
    // 125.5 px; merge/w1-b4 eeeac70, 2026-11-20).
    place: [
      { project: 'tier1-ipad-mini', section: '/insights', texts: ['NEWS & TALKS', 'VIEW ALL'], higherBy: 13, why: 'the column starts at the header\'s bottom, so the news row\'s heading is never cut away above' },
    ],
    contract: {
      route: '/insights',
      heading: 'NEWS & TALKS',
      link: { text: 'VIEW ALL', href: '/news' },
      // The three rows of the phone's Insights column, by their headings.
      rows: ['NEWS & TALKS', 'PODCAST', '长生周报'],
      // The phone windows where the heading and the link must be on screen and where the column is judged: since the
      // owner's 5g the phone draws his card counts (6, 4 and 8 news cards), as his site does, so the column scrolls;
      // nothing of it may be cut above, and every heading and card must come wholly into view by scrolling it.
      windows: ['390x844', '375x667', '430x932'],
    },
  },
  {
    id: 'fund-facts-12',
    date: '2026-11-18',
    // His answers to Q12 (d, f, j), as waves/owner-qa.md records them; applied in 5a51c20 and shown to him before and after.
    words: '12d. "Stealth mode biotech" | 12f. 16 | 12j. "Don\'t mention it. Delete text that tallks about \\"which stage we invest\\""',
    english: null, // written in English
    built: '5a51c20',
    change: 'the article 不朽真龙介绍 states 16 investments (his read "15余项"), drops the stage wording, and lists R3 Bio as "Stealth mode biotech"',
    text: [
      { route: '/news/immortal-dragons-news-and-updates', devices: ['laptop', 'phone'], state: 'rest', text: '基金已完成16项投资，不限地域。投资之外，不朽真龙出版翻译书籍，资助行业会议和学术机构，制作播客和媒体内容，从而支持抗衰科学研究，布道长寿理念信仰。', why: 'paragraph 2 with his count (12f) and without the stage wording (12j)' },
      { route: '/news/immortal-dragons-news-and-updates', devices: ['laptop', 'phone'], state: 'rest', text: '16项', why: 'the facts table\'s count of investments (12f)' },
      { route: '/news/immortal-dragons-news-and-updates', devices: ['laptop', 'phone'], state: 'rest', text: 'Stealth mode biotech', why: 'R3 Bio\'s line in the portfolio table (12d)' },
    ],
  },
  {
    id: 'influence-form-on-click',
    date: '2026-11-18',
    // His answer to 6(b), as waves/owner-qa.md records it (the question, then his word).
    words: '6(b) The Influence Network form opens only when clicked (yours opens by itself after 3 s) -> YES',
    english: null, // written in English
    built: 'a40cd15',
    change: 'the Influence Network form opens only when its control is pressed, so the control shows at rest; his site opened the form by itself 3 s after the graph, which hid it',
    text: [
      { route: '/spectrum/influence-network', devices: ['phone'], state: 'rest', text: 'JOIN +', why: 'his own label of the control that opens the form on the phone version (in his code since 2025-08-22), at rest now that the form waits for it' },
    ],
  },
];

/** One decision by its id; throws on an unknown id, so a renamed entry cannot leave a guard without its contract. */
export function decision(id) {
  const d = DECISIONS.find((x) => x.id === id);
  if (!d) throw new Error(`lib/owner-decisions.mjs has no decision "${id}"`);
  return d;
}

/**
 * The decision by which a build shows `text` on `route` on `device` in `state` although the original does not; null
 * when none covers exactly that. The whole string as rendered must be the one recorded (white space collapsed, the
 * same case): a part of a string, another page, another device or another state is not covered.
 */
export function decidedText(route, device, text, state = 'rest') {
  const t = norm(text);
  return DECISIONS.find((d) => (d.text ?? []).some((x) => x.route === route && x.devices.includes(device) && x.state === state && norm(x.text) === t)) ?? null;
}

/**
 * The decision by which `text` may start higher on the screen than on the original, in `section` at the window of
 * `project`, and by how many px at most: { decision, higherBy }; null when none covers exactly that.
 */
export function decidedPlace(project, section, text) {
  const t = norm(text);
  for (const d of DECISIONS) for (const p of d.place ?? []) if (p.project === project && p.section === section && p.texts.some((x) => norm(x) === t)) return { decision: d, higherBy: p.higherBy };
  return null;
}

/**
 * The strings the owner renamed on `route`: [{ from, to, decision }]. A guard that pairs a build's text with the
 * original's by its words pairs `to` with `from`, so the renamed string is judged like the one it replaced.
 */
export const decidedRenames = (route) => DECISIONS.flatMap((d) => (d.text ?? []).filter((x) => x.route === route && x.replaces).map((x) => ({ from: x.replaces, to: x.text, decision: d })));

/**
 * Whose words a guard cites: 'the owner, 2026-11-17 (lib/owner-decisions.mjs <id>): "..."', in English. `part` picks
 * the phrase the guard is about; it must be a phrase of the recorded words, so no test can put words in his mouth.
 * Where his words answer a question, the question is cited with them.
 */
export function cite(d, part) {
  const all = d.english ?? d.words;
  if (part && !all.includes(part)) throw new Error(`lib/owner-decisions.mjs: "${part}" is not in the recorded words of "${d.id}"`);
  const asked = d.asked ? `, asked "${d.askedEnglish ?? d.asked}"` : '';
  return `the owner, ${d.date} (lib/owner-decisions.mjs ${d.id})${asked}: "${part ?? all}"`;
}
