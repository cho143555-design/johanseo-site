/* Shared browser / Node model for the teacher's answer bank. */
(function (make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.AnswerKeyModel = api;
})(function () {
  'use strict';
  const id = r => JSON.stringify([r.chapter, r.section || null, r.question_no]);
  const label = r => [r.chapter, r.section, r.is_plus ? '이감+' : r.question_no + '번'].filter(Boolean).join(' · ');
  function diff(before, after) {
    const old = new Map(before.map(r => [id(r), r]));
    const changes = {added:[], removed:[], edited:[]};
    for (const r of after) {
      const previous = old.get(id(r));
      if (!previous) changes.added.push(r);
      else if (r.correct_answer !== previous.correct_answer || r.is_plus !== previous.is_plus || (r.category || '') !== (previous.category || '')) changes.edited.push({previous, next:r});
      old.delete(id(r));
    }
    changes.removed = [...old.values()];
    return changes;
  }
  function parseBulk(text) {
    const out = {material:'', category:null, rows:[], errors:[], summary:[]};
    const chapters = new Map(), seen = new Set();
    let chapter = '', group = null, section = null;
    function validTitle(s) {
      return !!s && !/[<>"\u0000-\u001f]/.test(s) && !Object.hasOwn(Object.prototype, s);
    }
    const lines = text.split(/\r?\n/);
    lines.forEach((raw, i) => {
      const line = raw.replace(/←.*$/, '').trim();
      if (!line || line.startsWith('──') || line.startsWith('//')) return;
      const err = s => out.errors.push((i+1) + '행 · ' + s);
      let m;
      if ((m = line.match(/^교재\s*:\s*(.*)$/))) {
        if (out.material) return err('한 번에 교재 한 권만 등록해 주세요. 두 번째 교재가 있습니다.');
        out.material = m[1].trim();
        if (!validTitle(out.material)) err('교재 이름을 확인해 주세요.');
        return;
      }
      if (!out.material) return err('첫 줄에 교재 이름을 적어 주세요.');
      if ((m = line.match(/^분류\s*:\s*(.*)$/))) {
        if (out.category || group || !validTitle(m[1].trim())) return err('분류는 교재 이름 바로 아래에 한 번만 입력해 주세요.');
        out.category = m[1].trim();
        return;
      }
      if ((m = line.match(/^\[(.*)\]$/))) {
        chapter = m[1].trim();
        if (!validTitle(chapter) || chapters.has(chapter)) return err('단원 이름이 비어 있거나 중복됩니다.');
        group = {sections:new Map(), range:[], count:0};
        chapters.set(chapter, group);
        section = null;
        return;
      }
      if (!group) return err('[단원명]을 먼저 적어 주세요.');
      function start(name) {
        if (group.range.length || group.sections.has(name) || !validTitle(name)) {
          err('세트 이름 중복, 빈 이름 또는 범위형과 세트형의 혼용을 확인해 주세요.');
          return false;
        }
        section = name;
        group.sections.set(name, []);
        return true;
      }
      const colon = line.indexOf(':');
      if (colon < 0) { start(line); return; }
      const head = line.slice(0, colon).trim();
      let digits = line.slice(colon + 1).replace(/[\s,]/g,'');
      const plus = digits.match(/\|?\+([1-5])$/);
      if (plus) digits = digits.slice(0, plus.index);
      if (!/^[1-5]+$/.test(digits)) return err('정답은 1~5로 입력해 주세요.');
      const byNumber = /^\d+$/.test(head);
      if (!byNumber && !start(head)) return;
      if (!section && plus) return err('이감+는 지문 세트 안에서만 사용할 수 있어요.');
      const n = byNumber ? Number(head) : 1;
      if (!(n >= 1 && n + digits.length + (plus ? 1 : 0) <= 2147483648)) return err('시작 번호를 확인해 주세요.');
      const bucket = section ? group.sections.get(section) : group.range;
      [...digits + (plus?.[1] || '')].forEach((d,j) => {
        const row = {category:out.category, chapter, section, question_no:n+j, correct_answer:Number(d), is_plus:j === digits.length};
        const key = id(row);
        if (seen.has(key)) return err(label(row) + ' 중복');
        seen.add(key); bucket.push(row); group.count++; out.rows.push(row);
      });
    });
    if (!out.material) out.errors.push('교재 이름이 없습니다.');
    if (!out.rows.length) out.errors.push('등록할 문항이 없습니다.');
    for (const [name, value] of chapters) {
      if (!value.count) out.errors.push(name + '에 문항이 없습니다.');
      const numbers = value.range.map(r=>r.question_no).sort((a,b)=>a-b);
      numbers.forEach((n,i) => {
        if (i && n !== numbers[i-1] + 1) out.errors.push(name + ' · ' + (numbers[i-1]+1) + '번부터 ' + (n-1) + '번까지 빠져 있습니다.');
      });
      for (const [sectionName,rows] of value.sections) {
        if (!rows.length) out.errors.push(name+' · '+sectionName+'에 문항이 없습니다.');
        rows.sort((a,b)=>a.question_no-b.question_no);
        if (rows.some((r,i)=>r.is_plus && i !== rows.length-1)) out.errors.push(name+' · '+sectionName+'의 이감+는 마지막 한 문항만 가능합니다.');
      }
      out.summary.push([name, value.sections.size ? value.sections.size + '세트' : '', value.count + '문항'].filter(Boolean).join(' · '));
    }
    return out;
  }
  return {parseBulk, diff, id, label};
});
