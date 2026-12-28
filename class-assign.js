// Keep the class, individual and public paths separate. Never turn an invalid
// or empty class into an untargeted assignment.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const pickers = {};
  const missingPin=new Set();
  let groups = new Map(), ready = false, loading = false, error = false, generation = 0;
  const direct = '', publicMode = 'public';
  for (const [mode, prefix] of [['book','bk'], ['custom','custom']]) {
    const ui = {
      select: byId(prefix+'Group'), direct: byId(prefix+'Direct'),
      retry: byId(prefix+'Reload'), info: byId(prefix+'GroupInfo'),
      chosen: direct
    };
    pickers[mode] = ui;
    ui.select.addEventListener('change', () => {
      ui.chosen=ui.select.value;
      describe(ui);
    });
    ui.retry.addEventListener('click', refresh);
  }

  function describe(ui) {
    const id=ui.chosen, group=groups.get(id), info=ui.info;
    ui.direct.hidden=id!==direct;
    ui.retry.hidden=!error;
    info.dataset.state='';
    if (id===publicMode) {
      info.textContent='로그인한 모든 학생이 과제를 열 수 있어요. 반 등수는 표시되지 않아요.';
    } else if (id===direct) {
      info.textContent=loading?'반 목록을 불러오고 있어요.':error?'반 목록을 불러오지 못했어요.':
        groups.size?'반을 선택하면 소속 학생 전원에게 배정하고 반 안에서만 등수를 매겨요.':
        '반 등수를 보려면 반 관리에서 먼저 반을 만들어 주세요.';
    } else if (loading || error || !group?.names.length) {
      info.dataset.state='blocked';
      info.textContent=loading?'선택한 반의 명단을 확인하고 있어요.':error?'반 명단을 다시 불러온 뒤 배정해 주세요.':
        '배정할 수 있는 수강생이 없어요. 반을 다시 선택해 주세요.';
    } else {
      info.dataset.state='class';
      const summary=document.createElement('strong');
      summary.textContent=group.names.length+'명 전원 배정 · 이 반에서만 순위 집계';
      const list=document.createElement('span');
      list.textContent=group.names.join(' · ');
      info.replaceChildren(summary,list);
      if (group.ids.some(id=>missingPin.has(id))) {
        const note=document.createElement('small');
        note.textContent='확인번호가 없는 학생은 로그인할 수 없어요. 학생 명단에서 번호를 설정해 주세요.';
        info.appendChild(note);
      }
    }
  }

  function render(ui) {
    const entries=[new Option('학생 직접 선택',direct)];
    for (const {id,name,names} of groups.values()) {
      const entry=new Option(name+' · '+names.length+'명',id);
      entry.disabled=!names.length;
      entries.push(entry);
    }
    if (ui.chosen && ui.chosen!==publicMode && !groups.has(ui.chosen)) {
      const stale=new Option('선택한 반 확인 필요',ui.chosen);
      stale.disabled=true;
      entries.push(stale);
    }
    entries.push(new Option('공개 과제 · 모든 수강생',publicMode));
    ui.select.replaceChildren(...entries);
    ui.select.disabled=!ready || loading;
    ui.select.value=ui.chosen;
    describe(ui);
  }
  function paint() { Object.values(pickers).forEach(render); }

  function install({classes,students}) {
    const roster=new Map(students.map(s=>[s.id,s.name]));
    missingPin.clear();
    students.forEach(s=>{if(!s.has_pin) missingPin.add(s.id);});
    groups=new Map(classes.map(c=>{
      const names=c.student_ids.map(id=>roster.get(id));
      if (names.some(n=>!n) || new Set(names).size!==names.length) throw new Error('invalid roster');
      return [c.id,{id:c.id,name:c.name,ids:c.student_ids,names}];
    }));
    loading=false;error=false;paint();
  }

  function fail() {
    groups.clear();loading=false;error=true;paint();
  }

  async function refresh() {
    if (!ready) return;
    const attempt=++generation;
    loading=true;error=false;paint();
    try {
      const data=await window.adminRPC('learn_groups',{});
      if (attempt===generation) install(data);
    } catch {
      if (attempt===generation) fail();
    }
  }

  document.addEventListener('admin:ready',()=>{ready=true;refresh()});
  document.addEventListener('admin:roster',refresh);
  document.addEventListener('admin:pin',({detail})=>{
    if (!ready) return;
    if (detail.has_pin) missingPin.delete(detail.id); else missingPin.add(detail.id);
    Object.values(pickers).forEach(describe);
  });
  document.addEventListener('admin:classes',({detail})=>{
    if (!ready) return;
    ++generation;
    try {install(detail);} catch {fail();}
  });
  document.addEventListener('admin:signout',()=>{
    ++generation;
    ready=loading=error=false;
    groups.clear();
    missingPin.clear();
    Object.values(pickers).forEach(ui=>{ui.chosen=direct;});
    paint();
  });
  document.addEventListener('admin:pick-class',({detail})=>{
    const ui=pickers[detail?.mode];
    if (!ready || !ui || !detail.id || detail.id===publicMode) return;
    ui.chosen=detail.id;
    render(ui);
    if (!groups.has(ui.chosen) && !loading) refresh();
  });

  function selection(mode,selected) {
    const ui=pickers[mode], chosen=ui.chosen;
    if (!ready || ui.select.value!==chosen)
      throw new Error('배정 대상을 다시 확인해 주세요.');
    const result={targets:selected,public:false};
    if (chosen===publicMode) {
      result.targets=[];
      result.public=true;
    } else if (chosen===direct) {
      if (!selected.length) throw new Error('과제를 받을 반이나 학생을 선택해 주세요.');
    } else {
      const group=groups.get(chosen);
      if (loading || error || !group?.names.length)
        throw new Error('선택한 반의 명단을 확인한 뒤 다시 등록해 주세요.');
      result.id=group.id;
      result.name=group.name;
      result.targets=group.names.slice();
    }
    result.signature=JSON.stringify([chosen,result.targets]);
    return result;
  }

  function reset(mode) {
    const ui=pickers[mode];
    ui.chosen=direct;
    render(ui);
  }
  window.ClassAssignments=Object.freeze({selection,reset});
})();
