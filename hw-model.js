/* Homework operations share the exact selection and question IDs shown to the student. */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeworkModel = api;
})(globalThis, function () {
  'use strict';
  const p3 = n => String(n).padStart(3, '0');
  const numberError = '문항 번호를 확인하지 못했어요. 다시 불러와 주세요.';
  function range(start, end, meta) {
    const a = Number(start), b = Number(end);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a)
      throw Error('시작 번호와 끝 번호를 순서대로 입력해 주세요.');
    if (meta && (a < meta.min_no || b > meta.max_no))
      throw Error('이 단원은 ' + p3(meta.min_no) + '–' + p3(meta.max_no) + '번까지예요.');
    if (b - a >= 200) throw Error('한 번에 200문항까지 채점할 수 있어요.');
    return Array.from({length:b-a+1}, (_, i) => ({question_no:a+i, is_plus:false}));
  }
  function sectionNumbers(numbers, count) {
    if (!Array.isArray(numbers) || !numbers.length || numbers.length !== Number(count))
      throw Error(numberError);
    let previous = 0;
    return numbers.map(row => {
      if (!Number.isSafeInteger(row?.question_no) || row.question_no <= previous)
        throw Error(numberError);
      previous = row.question_no;
      return {question_no:row.question_no, is_plus:!!row.is_plus};
    });
  }
  function exercise(selection, numbers, meta) {
    const {material,chapter,section,set_code,title} = selection;
    const kind = set_code ? 'set' : section ? 'section' : 'range';
    const start = Number(set_code ? selection.start_no || 1 : selection.start_no);
    const end = set_code ? start + Number(selection.question_count) - 1 : Number(selection.end_no);
    const choices = Number(selection.choice_count || 5);
    if (![4,5].includes(choices)) throw Error('선택지 수를 확인해 주세요.');
    const rows = section ? sectionNumbers(numbers, selection.question_count) : range(start,end,meta);
    const label = kind === 'set' ? (title || set_code) :
      [material,chapter,section || (p3(start) + '–' + p3(end) + '번')].filter(Boolean).join(' · ');
    return {kind,material,chapter,section,set_code,start,end,label,choices,rows};
  }
  function key(ex) {
    return JSON.stringify([ex.set_code,ex.material,ex.chapter,ex.section,ex.choices,
      ex.rows.map(r => r.question_no)]);
  }
  function label(ex, retry) { return ex.label + (retry ? ' · 오답 재풀이' : ''); }
  function activeRows(ex, parent) {
    if (!parent) return ex.rows;
    const ids = new Set(parent.wrong_questions);
    const rows = ex.rows.filter(r => ids.has(r.question_no));
    if (!rows.length || ids.size !== rows.length) throw Error('재풀이할 문항을 다시 확인해 주세요.');
    return rows;
  }
  function progress(rows, answers, reasons, required, retry) {
    let answered = 0, explained = 0, first = -1, reasonMissing = '';
    rows.forEach(({question_no:n}, i) => {
      const answeredHere = Number.isInteger(answers[i]);
      const missing = !required ? '' : retry && !reasons[n]?.mistake?.trim() ? 'mistake' :
        !reasons[n]?.reason?.trim() ? 'reason' : '';
      if (answeredHere) answered++;
      if (required && !missing) explained++;
      if (first < 0 && (!answeredHere || missing)) {
        first = i;
        reasonMissing = answeredHere ? missing : '';
      }
    });
    return {answered,explained,first,reasonMissing,total:rows.length};
  }
  function grade(ex, rows, student, answers, parent, times, reasoning) {
    const body = {student_name:student,answers:answers.slice()};
    if (ex.set_code) body.set_code = ex.set_code;
    else {
      Object.assign(body, {material:ex.material,chapter:ex.chapter});
      if (ex.section) body.section = ex.section;
      else Object.assign(body,{start_no:ex.start,end_no:ex.end});
    }
    if (parent) {
      if (typeof parent.submission_id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(parent.submission_id) ||
          (reasoning && reasoning.parent_id !== parent.submission_id))
        throw Error('이전 제출 기록을 확인할 수 없어요. 과제를 다시 열어 주세요.');
      body.parent_id = parent.submission_id;
      body.retry_questions = rows.map(r => r.question_no);
    } else if (times && Object.keys(times).length) body.part_times = times;
    if (reasoning) body.reasoning = reasoning;
    return body;
  }
  // The same logical submission can be retried after a timeout. Clear pending on success.
  function signatureOf(body) {
    if (!body.part_times) return JSON.stringify(body);
    // The service compares timing values by name, independent of their display order.
    const times = Object.keys(body.part_times).sort().map(name => [name,body.part_times[name]]);
    return JSON.stringify({...body,part_times:Object.fromEntries(times)});
  }
  function prepare(body, pending, uuid = () => crypto.randomUUID()) {
    const signature = signatureOf(body);
    let same = pending?.signature === signature;
    if (!same && pending?.signature && body.part_times) {
      // An interrupted attempt from before timing fields were sorted is still valid.
      try { same = signatureOf(JSON.parse(pending.signature)) === signature; } catch { /* Ignore damaged draft metadata. */ }
    }
    const id = same && pending.id ? pending.id : uuid();
    const request = {...body,request_id:id};
    if (body.reasoning) request.reasoning = {...body.reasoning,request_id:id};
    return {request,pending:{id,signature}};
  }
  function note(ex, rows, result, student, no, correct, retry, memo) {
    if (!result?.submission_id || !rows.some(r => r.question_no === no) ||
        result.wrong_questions.includes(no) === correct) throw Error('이번 채점 결과에서 문항을 골라 주세요.');
    return {action:'save',student_name:student,submission_id:result.submission_id,
      question_no:no,material:ex.material || '(과제)',chapter:ex.chapter || ex.set_code || '',
      section:ex.section || '',source_label:label(ex,retry),was_correct:correct,note:memo.trim()};
  }
  return {range,sectionNumbers,exercise,key,label,activeRows,progress,grade,prepare,note};
});
