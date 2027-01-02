(function (factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./literature-catalog.js'));
  else window.QuizModel = factory(window.LiteratureCatalog);
})(function (catalog) {
  'use strict';
  const courses={
   spelling:{title:'한글 맞춤법',labels:["자주 헷갈리는 말", "대화할 때 쓰는 표현", "틀리기 쉬운 낱말", "이와 히, 율과 률", "뜻이 다른 동사", "문맥에 맞는 표현", "비슷한 소리, 다른 뜻", "소리와 다른 표기", "띄어쓰기", "생활 속 낱말과 외래어"]},
   idiom:{title:'사자성어',labels:['일상 속 기본 표현','헷갈리는 표현','작품 속 정서와 태도']},
   sound:{title:'음운 변동',labels:['변동의 종류','조건에 따른 발음','복합 변동과 예외']}
  };
  const subjects = new Map([
    ['literature', '문학 개념어'],
    ...Object.entries(courses).map(([kind, course]) => [kind, course.title]),
    ['quiz', '수업 퀴즈'],
    ['personal', '개인 학습']
  ]);
  const fields = ['total', 'attempted', 'known', 'first_correct', 'wrong', 'retries', 'recovered', 'bookmark_reviews'];
  const rate = (num, den) => den > 0 ? Math.round(100 * num / den) + '%' : '—';

  function sum(items) {
    const stats = {last_at: null};
    for (const key of fields) stats[key] = items.reduce((n, row) => n + row[key], 0);
    for (const row of items) {
      if (row.last_at && (!stats.last_at || row.last_at > stats.last_at)) stats.last_at = row.last_at;
    }
    return stats;
  }

  function unitStats(unit, result = {}) {
    const row = {...unit};
    for (const key of fields) row[key] = Number((key === 'total' ? unit : result)[key]) || 0;
    const stamp = Date.parse(result.last_at);
    row.last_at = Number.isFinite(stamp) ? new Date(stamp).toISOString() : null;
    row.wrong_nos = (result.wrong_nos || []).slice();
    row.initial_wrong_nos = (result.initial_wrong_nos || []).slice();
    return row;
  }

  const group = (title, units) => ({title, units, ...sum(units)});

  function literatureGroups(units) {
    const {groups,titles} = catalog.index(units);
    return groups.map(({name,items})=>group(name,items.map(row=>{
      const {round,topic}=titles.get(row.id);
      return {...row,title:round+' · '+topic};
    })));
  }

  function subject(kind, units) {
    const title = (kind === 'personal' && units[0].subject) || subjects.get(kind) || units[0].subject || kind;
    if (kind !== 'personal' && kind !== 'quiz' && kind !== 'literature') {
      units.sort((a, b) => a.level - b.level);
      for (const row of units) {
        if (!row.level) continue;
        let label = (row.title || '').trim();
        const prefix = 'Lv.' + row.level;
        if (label.startsWith(title)) label = label.slice(title.length).trim();
        label = label.replace(/^(?:lv\.?\s*|레벨\s*)?\d+(?:단계)?(?:\s*·\s*|\s+|$)/i, '');
        label ||= courses[kind]?.labels?.[row.level - 1] || '';
        row.title = label ? prefix + ' · ' + label : prefix;
      }
    }
    const groups = kind === 'literature' ? literatureGroups(units) : [group(title, units)];
    return {kind, title, groups, ...sum(groups)};
  }

  function build({students, units, results, archive = []}) {
    const answers = new Map();
    for (const row of results) {
      if (!answers.has(row.student_id)) answers.set(row.student_id, new Map());
      answers.get(row.student_id).set(row.unit_id, row);
    }
    return students.filter(student => !student.archived_at).map(({id, name, classes}) => {
      const byKind = new Map(Array.from(subjects.keys(), kind => [kind, []]));
      const records = answers.get(id);
      for (const row of units) {
        if (row.student_id != null && row.student_id !== id) continue;
        if (!byKind.has(row.kind)) byKind.set(row.kind, []);
        byKind.get(row.kind).push(unitStats(row, records?.get(row.id)));
      }
      const list = [];
      for (const [kind, rows] of byKind) if (rows.length) list.push(subject(kind, rows));
      // Retired lessons remain available for reference, outside the current syllabus.
      const past = archive.filter(row => row.student_id === id);
      return {id, name, classes: classes || [], subjects: list, archive: past, ...sum(list)};
    });
  }

  return {build, rate};
});
