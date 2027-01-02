(function (factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else window.QuizModel = factory();
})(function () {
  'use strict';

  // Match student-side labels and chapter order without loading the quiz banks.
  // tests/quiz-model.test.cjs checks the two catalogs against the student app.
  const oxOutline=[
   ['시의 구성 요소','화자, 청자, 대상','대화, 독백, 말을 건네는 방식','대화와 독백'],
   ['강조법','반복과 점층','반복','대비','점층'],
   ['변화법','설의와 연쇄','역설과 반어','설의, 영탄','도치, 연쇄','역설, 반어'],
   ['구체화','비유와 상징','비유, 상징','이미지'],
   ['시상 전개 방식','시상 전개 방식'],
   ['세계 인식','상황','객관적 상관물'],
   ['자아의 반응','극복과 성찰','지향과 비판','극복','성찰','지향','비판, 연민, 공감, 기대'],
   ['사건과 갈등','사건과 갈등'],
   ['정서와 태도','정서와 태도, 의지','정서와 태도','지향, 성찰','비판, 체념 및 도피'],
   ['시점','시점'],
   ['제시 방식과 인물','제시 방식, 인물'],
   ['문체와 표현','문체, 표현'],
   ['구성과 배경','구성, 배경'],
   ['극 문학과 시나리오','극, 시나리오','극 문학']
  ];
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

  // Number rounds within a chapter exactly as learn.js does, interleaving
  // both workbooks. A new topic remains visible even before it is classified.
  function literatureGroups(units) {
    const groups = [], topics = new Map();
    for (const row of units) {
      const topic = row.title.split(' · ')[2] || row.title;
      if (!topics.has(topic)) topics.set(topic, []);
      topics.get(topic).push(row);
    }
    function add(title, order) {
      const items = [];
      for (const topic of order) {
        for (const row of topics.get(topic) || []) {
          row.title = (items.length + 1) + '회 · ' + topic;
          items.push(row);
        }
        topics.delete(topic);
      }
      if (items.length) groups.push(group(title, items));
    }
    for (const [title, ...order] of oxOutline) add(title, order);
    for (const topic of topics.keys()) add(topic, [topic]);
    return groups;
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
