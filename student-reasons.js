/* Evidence belongs to the same answer sheet and request as each marked choice. */
(() => {
  'use strict';
  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  };
  function fields(row, n, parent, draft) {
    row.classList.add('ppajak-reason-row');
    const box = element('div');
    box.className = 'ppajak-reason-fields';
    const old = parent?.items?.find(item => item.n === n);
    if (old) {
      const original = element('p', '처음 고른 답 ' + old.first_answer + '번 · ' + old.first_reason);
      original.className = 'ppajak-reason-previous';
      box.append(original);
      if (old.p !== old.first_answer || old.reason !== old.first_reason) {
        const previous = element('p','직전 풀이 ' + old.p + '번 · ' + old.reason);
        previous.className = 'ppajak-reason-previous';
        box.append(previous);
      }
    }
    function add(kind, label) {
      const field = element('textarea'), title = element('label', label);
      title.htmlFor = field.id = 'reason-' + kind + '-' + n;
      field.rows = 2;
      field.maxLength = 1000;
      field.dataset.reasonField = kind;
      field.setAttribute('aria-label', n + '번 ' + label);
      field.value = draft?.[kind] || '';
      box.append(title,field);
    }
    if (parent) add('mistake','처음에 무엇을 잘못 생각했나요?');
    add('reason',parent ? '지금은 왜 이 선지를 골랐나요?' : '이 선지를 고른 근거를 짧게 적어 주세요.');
    row.append(box);
  }
  function collect(rows, draft, parent, answers) {
    const items = rows.map(({question_no:n}, i) => {
      if (answers && !answers[i]) return {n,reason:null,mistake:null};
      const item = {n,reason:draft[n]?.reason?.trim()};
      if (parent) item.mistake = draft[n]?.mistake?.trim();
      if (!item.reason || (parent && !item.mistake)) throw Error(n + '번 풀이 근거를 확인해 주세요.');
      return item;
    });
    if (parent && !parent.submission_id) throw Error('이전 제출 기록을 확인하지 못했어요.');
    return {items,parent_id:parent?.submission_id || null};
  }
  function receipt(items, answers, parent) {
    return items.map((item, i) => {
      const old = parent?.items?.find(prev => prev.n === item.n);
      return {...item,p:answers[i],first_answer:old?.first_answer ?? answers[i],
        first_reason:old?.first_reason ?? item.reason};
    });
  }
  window.StudentReasons = {fields,collect,receipt};
})();
