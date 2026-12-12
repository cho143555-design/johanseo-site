/* Shared by the public home, the archive and the column editor. No HTML in field values. */
(function (root, build) {
  const model = build();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.ColumnModel = model;
})(globalThis, () => {
  'use strict';
  const originals = [
    '시간이 부족한 이유', "푸는 순서는 '쉬운·잘하는 것부터'", '안 풀리는 문제는', '손가락 걸기',
    '문학 시간 단축', '〈보기〉먼저', '불수능은 독서론·화작·언매부터 까다로워', 'ebs 연계',
    "'감'", '국어공부, 아침에 해야하나요?', '사설 모의고사', '무너짐은 이상과 현실의 괴리에서',
    '컨디션도 실력', '모의고사 직후 15분', '수능 국어, 재능인가요?'
  ];
  // Preserve legacy fragment destinations, even after an editor reorders the archive.
  const legacyFeatured = [originals[10], originals[11], originals[13]];
  const defaults = [originals[9], originals[0], originals[11]];
  const plain = value => String(value ?? '').replace(/\*\*/g, '').trim();
  const clean = value => plain(value).replace(/^\d+\.\s*/, '').replace('모의고사가 직후 15분', '모의고사 직후 15분');
  function slug(value) {
    return clean(value).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  }
  const link = id => '/columns?read=' + encodeURIComponent(id);
  const paragraphs = lines => lines.join('\n').trim().split(/\n{2,}/).filter(Boolean);
  function parse(content) {
    const intro = [], items = [], used = new Set();
    let item = null, category = '';
    for (const raw of String(content || '').replace(/\r/g, '').split('\n')) {
      const line = raw.trim();
      let m;
      if ((m = /^범주\s*:\s*(.+)$/.exec(line))) {
        category = plain(m[1]); item = null;
      } else if ((m = /^제목\s*:\s*(.+)$/.exec(line))) {
        const title = clean(m[1]);
        const num = plain(m[1]).match(/^(\d+)\./)?.[1];
        item = {title, category, number:String(num || items.length + 1).padStart(2, '0'), paragraphs:[]};
        items.push(item);
      } else if (item && !item.paragraphs.length && (m = /^주소\s*:\s*(.+)$/.exec(line))) {
        item.slug = slug(m[1]);
      } else if (item) {
        if (line || item.paragraphs.length) item.paragraphs.push(line);
      } else if (!category) intro.push(line);
    }
    for (const entry of items) {
      const stem = entry.slug || slug(entry.title) || 'column';
      let id = stem, i = 1;
      while (used.has(id)) id = stem + '-' + (++i);
      used.add(id);
      entry.slug = id;
      entry.href = link(id);
      entry.paragraphs = paragraphs(entry.paragraphs);
      const excerpt = plain(entry.paragraphs[0]).replace(/\s+/g, ' ');
      entry.excerpt = excerpt.length > 84 ? excerpt.slice(0,84).replace(/\s+\S*$/, '') + '…' : excerpt;
    }
    return {intro:paragraphs(intro), items};
  }
  function featured(items, pins) {
    const ids = (Array.isArray(pins) ? pins : String(pins || '').split('\n')).map(slug).filter(Boolean);
    const selected = [];
    const source = ids.length ? ids : defaults.map(slug);
    for (const id of source) {
      const item = items.find(x => x.slug === id) || items.find(x => slug(x.title) === id);
      if (item && !selected.includes(item)) selected.push(item);
    }
    // On the landing page, prefer a complete opening sentence to a clipped paragraph.
    return (selected.length ? selected : items.slice(0,3)).map(item=>({
      ...item, excerpt:item.excerpt.match(/^.{12,76}?[.!?](?=\s|$)/u)?.[0] || item.excerpt
    }));
  }
  function legacy(hash) {
    if (hash === '#all-columns') return '/columns';
    const found = /^#(article|featured)-(\d+)$/.exec(hash);
    if (!found) return '';
    const title = (found[1] === 'article' ? originals : legacyFeatured)[Number(found[2]) - 1];
    return title ? link(slug(title)) : '';
  }
  const folded = value => plain(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  function filter(items, category = '', query = '') {
    const needle = folded(query);
    return items.filter(x => (!category || category === x.category) &&
      (!needle || folded([x.title, ...x.paragraphs].join(' ')).includes(needle)));
  }
  return {parse, featured, legacy, slug, filter};
});
