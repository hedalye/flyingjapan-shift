const $=id=>document.getElementById(id);
const slots=['오픈1','오픈2','마감'];
const weekday=['일','월','화','수','목','금','토'];
const baseTimes={'오픈1':['09:00','15:00'],'오픈2':['10:00','16:00'],'마감':['15:00','21:00']};
function draftTime(day,slot){const x=(data.draft_times||[]).find(t=>Number(t.day)===Number(day)&&t.slot===slot);return x?[x.start,x.end]:baseTimes[slot]}
function hoursBetween(a,b){return Math.max(0,(Number(b.slice(0,2))*60+Number(b.slice(3,5))-Number(a.slice(0,2))*60-Number(a.slice(3,5)))/60)}
function fmtHours(n){return Number.isInteger(n)?String(n):n.toFixed(1)}
let activeMonth='';
let months=[];
let days=[];
function buildDays(month){const [y,m]=month.split('-').map(Number);return Array.from({length:new Date(Date.UTC(y,m,0)).getUTCDate()},(_,i)=>{const day=i+1,w=new Date(Date.UTC(y,m-1,day)).getUTCDay();return {day,label:`${m}/${day} (${weekday[w]})`,weekend:w===0||w===6}})}
function monthLabel(month){const [y,m]=month.split('-');return `${y}년 ${Number(m)}월`}
function closed(){return Date.now()>=new Date(data.deadline).getTime()}
function staffLocked(){return closed()||!data.is_public||Boolean(data.published_at)}
function deadlineLocal(iso){const d=new Date(iso);return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d).replace(' ','T')}
function deadlineText(iso){return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso))}
let token=sessionStorage.getItem('shiftToken')||'';
let data=null;
let selections=new Set();
function k(day,slot){return `${day}:${slot}`}
function txt(s){return String(s??'')}
function safe(s){return txt(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function msg(id,text,ok=false){$(id).textContent=text;$(id).classList.toggle('ok',ok)}
function configured(){const c=window.SHIFT_CONFIG||{};return c.url?.startsWith('https://')&&c.anonKey&&!c.anonKey.startsWith('PASTE_')}
async function rpc(fn,params={}){
 const c=window.SHIFT_CONFIG;
 if(!configured())throw Error('사이트 데이터베이스 연결이 아직 설정되지 않았습니다. 관리자에게 문의해 주세요.');
 const resp=await fetch(`${c.url.replace(/\/$/,'')}/rest/v1/rpc/${fn}`,{cache:'no-store',method:'POST',headers:{'Content-Type':'application/json','apikey':c.anonKey,'Authorization':`Bearer ${c.anonKey}`},body:JSON.stringify(params)});
 const output=await resp.json().catch(()=>null);
 if(!resp.ok)throw Error(output?.message||`서버 오류 (${resp.status})`);
 return output;
}
function showLogin(){data=null;token='';sessionStorage.removeItem('shiftToken');$('app').hidden=true;$('login').hidden=false}
async function load(){months=await rpc('shift_month_list',{p_token:token});if(!months.length){throw Error('공개된 신청 월이 없습니다. 관리자에게 문의해 주세요.')}if(!months.some(x=>x.month===activeMonth))activeMonth=months[0].month;days=buildDays(activeMonth);data=await rpc('shift_month_view',{p_token:token,p_month:activeMonth});const monthSelector=$('monthSelect');monthSelector.innerHTML=months.map(x=>`<option value="${x.month}">${monthLabel(x.month)}${x.is_public?'':' · 비공개'}</option>`).join('');monthSelector.value=activeMonth;$('login').hidden=true;$('app').hidden=false;$('who').textContent=data.name;$('heading').textContent=data.admin?'시프트 관리 대시보드':'근무 가능 시간 신청';$('intro').textContent=data.admin?'직원 신청 내역을 확인하고 각 시간대별 담당자를 확정하세요.':'가능한 시간대를 중복으로 선택한 후 저장해 주세요.';$('staffView').hidden=data.admin;$('adminView').hidden=!data.admin;const expired=closed();const locked=expired||(!data.admin&&Boolean(data.published_at));$('deadlineBar').textContent=(data.is_public?'공개':'비공개')+' · '+(data.published_at&&!data.admin?'확정 시프트 · 직원 수정 불가':(expired?'신청·수정 마감':'신청·수정 가능'))+' · 제출 기한: '+deadlineText(data.deadline)+' (일본 시간)';$('deadlineBar').classList.toggle('closed',locked);if(data.admin){$('adminMonth').value=activeMonth;$('monthPublic').value=String(data.is_public);$('monthDeadline').value=deadlineLocal(data.deadline);renderAdmin()}else renderStaff();}
let selectedDay=1;
function renderStaff(){
 selections=new Set(data.availability.map(x=>k(x.day,x.slot)));
 const pref=data.preferences[0]||{};
 $('weekly').value=pref.weekly||'협의 가능'; $('notes').value=pref.notes||'';
 const expired=staffLocked();
 $('staffLockNotice').hidden=!data.published_at;
 $('deadlineMetric').textContent=deadlineText(data.deadline);
 $('save').disabled=expired; $('weekly').disabled=expired; $('notes').disabled=expired;
 if(!days.some(d=>d.day===selectedDay))selectedDay=1;
 renderStaffCalendar(); updateCounts();
 renderPublishedCalendar();
}

function renderPublishedCalendar(){
 const entries=data.published||[];
 const visible=Boolean(data.published_at);
 $('publishedNotice').textContent=visible?'관리자가 공개한 확정 시프트입니다. 변경 및 취소가 필요한 경우 담당자에게 별도로 문의해 주세요. 관리자 변경사항은 이 달력과 예상 급여에 반영됩니다.':'관리자 시프트 초안 작성 중입니다. 확정·공개 전까지는 배정 내용이 표시되지 않습니다.';
 $('publishedNotice').classList.toggle('closed',!visible);
 const [y,m]=activeMonth.split('-').map(Number);
 const pad=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;
 $('publishedCalendar').innerHTML=['월','화','수','목','금','토','일'].map(w=>`<div class="cal-weekday">${w}</div>`).join('')+
 Array.from({length:pad},()=>'<div class="cal-empty"></div>').join('')+
 days.map(d=>{const ours=entries.filter(x=>Number(x.day)===d.day);return `<div class="cal-day published-day"><b>${d.day}</b><span class="published-shifts">${ours.map(x=>`<span class="published-pill">${safe(x.slot)}<small>${safe(x.start)}~${safe(x.end)}</small></span>`).join('')}</span></div>`}).join('');
 $('myConfirmed').textContent=visible?(entries.length?`총 ${entries.length}회 배정되었습니다.`:'현재 배정된 근무가 없습니다.'):'공개 전';
 renderPublishedPaySummary(entries, visible);
}

function renderPublishedPaySummary(entries, visible){
 const target=$('staffPaySummary');
 if(!visible){
  target.innerHTML=`<div class="pay-summary-head"><h3>근무시간 · 예상 급여</h3><span class="pay-status">확정 전</span></div><p class="muted">시프트가 확정·공개되면 주간 배정시간, 월간 총시간 및 예상 급여가 표시됩니다.</p>`;
  return;
 }
 // Only data.published (the employee-visible snapshot) is included; never count draft assignments.
 // Week starts Monday, but hours outside the selected month are deliberately excluded.
 const groups=[];
 for(const d of days){
  const [y,m]=activeMonth.split('-').map(Number);
  const dayOfWeek=(new Date(Date.UTC(y,m-1,d.day)).getUTCDay()+6)%7;
  if(!groups.length||dayOfWeek===0)groups.push([]);
  groups[groups.length-1].push(d.day);
 }
 const hoursForDays=(group)=>entries.filter(e=>group.includes(Number(e.day)))
  .reduce((sum,e)=>sum+hoursBetween(String(e.start||''),String(e.end||'')),0);
 const weekly=groups.map((g,i)=>({start:g[0],end:g[g.length-1],hours:hoursForDays(g),week:i+1}));
 const total=weekly.reduce((n,g)=>n+g.hours,0);
 const yen=Math.round(total*1250);
 const nf=new Intl.NumberFormat('ja-JP');
 target.innerHTML=`<div class="pay-summary-head"><h3>근무시간 · 예상 급여</h3><span class="pay-status published">확정됨</span></div>
 <div class="pay-total"><small>이번 달 총 배정시간</small><strong>${fmtHours(total)}<span>시간</span></strong></div>
 <div class="pay-amount"><small>예상 급여 · 세금 공제 전</small><strong>¥${nf.format(yen)}</strong><span>시급 ¥1,250 기준</span></div>
 <div class="pay-week-title">주간 배정시간 <small>월요일~일요일</small></div>
 <div class="pay-week-list">${weekly.map(w=>`<div class="pay-week-row"><span>${w.week}주차 <small>${Number(activeMonth.slice(5))}/${w.start}~${Number(activeMonth.slice(5))}/${w.end}</small></span><b>${fmtHours(w.hours)}시간</b></div>`).join('')}</div>
 <p class="pay-disclaimer">확정·공개된 근무표 기준 예상 금액입니다. 세금 및 기타 공제 전이며, 휴게시간 미차감·수당 미반영으로 실제 지급액과 다를 수 있습니다.</p>`;
}

function renderStaffCalendar(){
 const first=(new Date(Number(activeMonth.slice(0,4)),Number(activeMonth.slice(5))-1,1).getDay()+6)%7;
 const weekdays=['월','화','수','목','금','토','일'];
 const html=weekdays.map((w,i)=>`<div class="cal-weekday ${i===6?'sunday':''}">${w}</div>`).join('')+
 Array.from({length:first},()=>'<div class="cal-empty" aria-hidden="true"></div>').join('')+
 days.map(d=>{
   const active=slots.filter(s=>selections.has(k(d.day,s)));
   const dow=new Date(Number(activeMonth.slice(0,4)),Number(activeMonth.slice(5))-1,d.day).getDay();
   return `<button type="button" class="cal-day ${selectedDay===d.day?'selected':''} ${dow===0?'sunday':''}" data-day="${d.day}" aria-label="${d.label}, ${active.length?active.join(', '):'선택 없음'}" aria-pressed="${selectedDay===d.day}"><span>${d.day}</span><span class="cal-dots">${active.map(s=>`<i class="dot ${s==='오픈1'?'d1':s==='오픈2'?'d2':'d3'}"></i>`).join('')}</span></button>`
 }).join('');
 $('staffCalendar').innerHTML=html;
 $('staffCalendar').querySelectorAll('.cal-day').forEach(b=>b.addEventListener('click',()=>{selectedDay=Number(b.dataset.day);renderStaffCalendar()}));
 const chosen=slots.filter(s=>selections.has(k(selectedDay,s)));
 $('selectedDateTitle').textContent=`${Number(activeMonth.slice(5))}월 ${selectedDay}일 (${weekday[new Date(Number(activeMonth.slice(0,4)),Number(activeMonth.slice(5))-1,selectedDay).getDay()]})`;
 const expired=staffLocked();
 $('staffSlotButtons').innerHTML=slots.map((s,i)=>`<button type="button" class="slot-choice ${chosen.includes(s)?'picked':''}" data-slot="${s}" ${expired?'disabled':''}><span><b>${s}</b><small>${['09:00–15:00','10:00–16:00','15:00–21:00'][i]}</small></span><span class="choice-check">${chosen.includes(s)?'✓':'+'}</span></button>`).join('')+`<button type="button" class="slot-choice all-choice ${chosen.length===3?'picked':''}" data-all="true" ${expired?'disabled':''}><span><b>모두 가능</b><small>오픈1 · 오픈2 · 마감 모두 가능</small></span><span class="choice-check">${chosen.length===3?'✓':'+'}</span></button>`;
 $('staffSlotButtons').querySelectorAll('[data-slot]').forEach(b=>b.addEventListener('click',()=>{const key=k(selectedDay,b.dataset.slot);selections.has(key)?selections.delete(key):selections.add(key);renderStaffCalendar();updateCounts()}));
 $('staffSlotButtons').querySelector('[data-all]').addEventListener('click',()=>{const all=slots.every(s=>selections.has(k(selectedDay,s)));slots.forEach(s=>all?selections.delete(k(selectedDay,s)):selections.add(k(selectedDay,s)));renderStaffCalendar();updateCounts()});
 $('clearDay').disabled=expired;
}
$('clearDay').addEventListener('click',()=>{slots.forEach(s=>selections.delete(k(selectedDay,s)));renderStaffCalendar();updateCounts()});
function updateCounts(){$('countSlots').textContent=selections.size;$('countDays').textContent=new Set([...selections].map(x=>x.split(':')[0])).size}
$('save').addEventListener('click',async()=>{const btn=$('save');btn.disabled=true;msg('saveMsg','저장 중...');try{const list=[...selections].map(x=>{const [day,slot]=x.split(':');return{day:Number(day),slot}});await rpc('shift_month_save',{p_token:token,p_month:activeMonth,p_slots:list,p_weekly:$('weekly').value,p_notes:$('notes').value});msg('saveMsg','신청 내용이 저장되었습니다. 마감 전까지 다시 수정할 수 있습니다.',true);await load()}catch(e){msg('saveMsg',e.message)}finally{btn.disabled=staffLocked()}});
function mapStaff(){return Object.fromEntries(data.staff.map(x=>[x.id,x.name]))}
let adminSelectedDay=1;
function monthWeekGroups(){
 // Group only dates in the currently selected month; adjacent months never enter totals.
 const groups=[];let current=[];
 days.forEach(d=>{const [y,m]=activeMonth.split('-').map(Number);const dow=new Date(Date.UTC(y,m-1,d.day)).getUTCDay();if(dow===1&&current.length){groups.push(current);current=[]}current.push(d.day)});
 if(current.length)groups.push(current);
 return groups;
}
function renderAdmin(){
 const names=mapStaff();$('staffCount').textContent=data.staff.filter(s=>s.is_active!==false).length;
 $('requestCount').textContent=data.availability.length;
 $('publishStatus').textContent=data.published_at?'확정 · 직원 공개 중 · 관리자 수정 시 자동 반영':'초안 작성 중 · 직원에게 비공개';
 $('unpublishMonth').disabled=!data.published_at;
 $('publishMonth').textContent=data.published_at?'현재 시프트 다시 확정·공개':'이 달 시프트 확정·직원 공개';
 $('confirmedCount').textContent=`${data.confirmed.length} / ${days.length*3}`;
 $('staffTags').innerHTML=data.staff.map(x=>`<div class="staff-manage-row"><div><b>${safe(x.name)}</b><small>${x.is_active===false?'비활성 계정': '활성 계정'} · 비밀번호: ${x.pin_updated_at ? (x.pin_reset_by_admin?'관리자 초기화됨':'직원이 변경함'):'변경 여부 확인 불가 (기존 계정)'}</small></div><div class="staff-manage-actions"><button type="button" class="ghost reset-staff-pin" data-id="${safe(x.id)}" ${x.is_active===false?'disabled':''}>비밀번호 초기화</button><button type="button" class="ghost toggle-staff-active" data-id="${safe(x.id)}" data-active="${x.is_active!==false}">${x.is_active===false?'복구':'직원 삭제'}</button></div></div>`).join('');
 $('staffTags').querySelectorAll('.reset-staff-pin').forEach(b=>b.addEventListener('click',()=>resetStaffPin(b.dataset.id)));
 $('staffTags').querySelectorAll('.toggle-staff-active').forEach(b=>b.addEventListener('click',()=>toggleStaffActive(b.dataset.id,b.dataset.active==='true')));
 const sel=$('filterStaff'),previous=sel.value;
 sel.innerHTML='<option value="all">전체 직원</option>'+data.staff.filter(x=>x.is_active!==false).map(x=>`<option value="${safe(x.id)}">${safe(x.name)}</option>`).join('');
 sel.value=[...sel.options].some(o=>o.value===previous)?previous:'all';
 if(!days.some(d=>d.day===adminSelectedDay))adminSelectedDay=1;
 renderAdminCalendar();renderDetails();
}
function renderAdminCalendar(){
 const names=mapStaff();const [year,month]=activeMonth.split('-').map(Number);
 const padding=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
 const headers=['월','화','수','목','금','토','일'].map((w,i)=>`<div class="cal-weekday ${i===6?'sunday':''}">${w}</div>`).join('');
 const blanks=Array.from({length:padding},()=>'<div class="cal-empty" aria-hidden="true"></div>').join('');
 const cells=days.map(d=>{
  const picked=data.confirmed.filter(x=>x.day===d.day);
  const dow=new Date(Date.UTC(year,month-1,d.day)).getUTCDay();
  const items=slots.map((slot,i)=>{const who=picked.find(c=>c.slot===slot);return `<span class="admin-cal-shift ${who?'filled':''}"><i class="dot d${i+1}"></i><span>${who?safe(names[who.staff_id]||'직원'):'—'}</span></span>`}).join('');
  return `<button type="button" class="cal-day admin-cal-day ${adminSelectedDay===d.day?'selected':''} ${dow===0?'sunday':''}" data-day="${d.day}" aria-label="${safe(d.label)}, 확정 ${picked.length}명"><b>${d.day}</b><span class="admin-cal-assignments">${items}</span></button>`;
 }).join('');
 $('adminCalendar').innerHTML=headers+blanks+cells;
 $('adminCalendar').querySelectorAll('[data-day]').forEach(b=>b.addEventListener('click',()=>{adminSelectedDay=Number(b.dataset.day);renderAdminCalendar()}));
 $('adminSelectedDateTitle').textContent=`${month}월 ${adminSelectedDay}일 (${weekday[new Date(Date.UTC(year,month-1,adminSelectedDay)).getUTCDay()]})`;
 $('adminDaySlots').innerHTML=slots.map((slot,i)=>{
  const eligible=data.availability.filter(a=>a.day===adminSelectedDay&&a.slot===slot&&data.staff.some(s=>s.id===a.staff_id&&s.is_active!==false));
  const confirmed=data.confirmed.find(c=>c.day===adminSelectedDay&&c.slot===slot);
  const [from,to]=draftTime(adminSelectedDay,slot);
  const opts=eligible.map(a=>`<option value="${safe(a.staff_id)}" ${confirmed?.staff_id===a.staff_id?'selected':''}>${safe(names[a.staff_id]||'직원')}</option>`).join('');
  return `<div class="admin-slot-edit"><div class="admin-slot-header"><i class="dot d${i+1}"></i><b>${slot}</b><span class="muted">${eligible.length}명 신청</span></div>
  <label class="compact-label">배정 직원<select data-day="${adminSelectedDay}" data-slot="${slot}" class="staff-assignee"><option value="">미배정</option>${opts}</select></label>
  <div class="manual-time-row"><label class="compact-label">시작<input class="start-time" type="time" value="${from}" step="300" aria-label="${slot} 시작 시간"></label><label class="compact-label">종료<input class="end-time" type="time" value="${to}" step="300" aria-label="${slot} 종료 시간"></label><button class="ghost save-time" type="button" data-day="${adminSelectedDay}" data-slot="${slot}">시간 저장</button></div></div>`;
 }).join('');
 $('adminDaySlots').querySelectorAll('select.staff-assignee').forEach(el=>el.addEventListener('change',()=>confirmCell(el)));
 $('adminDaySlots').querySelectorAll('.save-time').forEach(btn=>btn.addEventListener('click',()=>saveDraftTime(btn)));
 renderWeeklySummaries();
}
function renderWeeklySummaries(){
 const groups=monthWeekGroups();
 const staff=data.staff.filter(s=>s.is_active!==false);
 $('adminWeeklySummaries').innerHTML=groups.map((g,i)=>{
  const lines=staff.map(s=>{
   const mine=data.confirmed.filter(c=>g.includes(Number(c.day))&&c.staff_id===s.id);
   const hours=mine.reduce((sum,c)=>{const [a,b]=draftTime(c.day,c.slot);return sum+hoursBetween(a,b)},0);
   return `<span class="week-hours-staff"><span>${safe(s.name)}</span><strong>${fmtHours(hours)}시간</strong><small>${mine.length}회</small></span>`;
  }).join('');
  return `<div class="week-summary-row"><div class="week-title">${i+1}주차 <small>${Number(activeMonth.split('-')[1])}/${g[0]} ~ ${Number(activeMonth.split('-')[1])}/${g[g.length-1]}</small></div><div class="week-hours">${lines||'<span class="muted">등록된 직원이 없습니다.</span>'}</div></div>`;
 }).join('');
}
async function confirmCell(el){const day=Number(el.dataset.day),slot=el.dataset.slot,chosen=el.value||null;const before=data.confirmed.find(x=>x.day===day&&x.slot===slot)?.staff_id||'';el.disabled=true;msg('adminMsg','관리자 초안 저장 중...');try{await rpc('shift_month_confirm',{p_token:token,p_month:activeMonth,p_day:day,p_slot:slot,p_staff_id:chosen});msg('adminMsg',`${Number(activeMonth.split('-')[1])}/${day} ${slot} ${data.published_at?'확정 일정 변경이 직원 달력에 반영되었습니다.':'초안에 저장했습니다. 직원 화면에는 아직 공개되지 않습니다.'}`,true);await load()}catch(e){msg('adminMsg',e.message);el.value=before}finally{el.disabled=false}}
async function saveDraftTime(btn){
 const day=Number(btn.dataset.day),slot=btn.dataset.slot;
 const container=btn.closest('.admin-slot-edit');
 const from=container.querySelector('.start-time').value,to=container.querySelector('.end-time').value;
 if(!from||!to||hoursBetween(from,to)<=0){msg('adminMsg','시작·종료 시간을 확인해 주세요.');return}
 btn.disabled=true;
 try{await rpc('shift_draft_time_save',{p_token:token,p_month:activeMonth,p_day:day,p_slot:slot,p_start:from,p_end:to});await load();msg('adminMsg',`${day}일 ${slot} ${from}~${to} ${data.published_at?'확정 일정에 반영되었습니다.':'초안에 저장되었습니다.'}`,true)}catch(e){msg('adminMsg',e.message)}finally{btn.disabled=false}
}
$('publishMonth').addEventListener('click',async()=>{
 if(!window.confirm(`${monthLabel(activeMonth)}의 시프트를 직원에게 확정·공개할까요? 확정 이후 직원은 신청 내용을 직접 수정할 수 없으며, 관리자 변경사항은 직원 달력과 예상 급여에 자동 반영됩니다.`))return;
 const btn=$('publishMonth');btn.disabled=true;
 try{await rpc('shift_month_publish',{p_token:token,p_month:activeMonth});await load();msg('adminMsg','확정 시프트를 직원에게 공개했습니다.',true)}catch(e){msg('adminMsg',e.message)}finally{btn.disabled=false}
});
$('unpublishMonth').addEventListener('click',async()=>{
 if(!window.confirm('확정 공개를 취소하면 직원 달력에서 확정 시프트가 숨겨집니다. 제출 기한이 남아 있다면 직원의 신청 수정도 다시 허용됩니다. 계속할까요?'))return;
 const btn=$('unpublishMonth');btn.disabled=true;
 try{await rpc('shift_month_unpublish',{p_token:token,p_month:activeMonth});await load();msg('adminMsg','확정 공개를 취소했습니다. 현재 초안은 유지됩니다.',true)}catch(e){msg('adminMsg',e.message)}finally{btn.disabled=false}
});
function renderDetails(){const filter=$('filterStaff').value;const staff=data.staff.filter(s=>filter==='all'||s.id===filter);$('staffDetails').innerHTML=staff.map(s=>{const av=data.availability.filter(x=>x.staff_id===s.id);const pref=data.preferences.find(x=>x.staff_id===s.id);const conf=data.confirmed.filter(x=>x.staff_id===s.id);const byDay=days.map(d=>{const got=av.filter(x=>x.day===d.day).map(x=>x.slot);return got.length?`${Number(activeMonth.split('-')[1])}/${d.day}: ${got.join(', ')}`:null}).filter(Boolean);return `<div class="detail"><h3>${safe(s.name)}</h3><p>근무 가능: ${av.length}개 시간대 / ${byDay.length}일</p><p>희망 일수: ${safe(pref?.weekly||'미제출')}</p><p>확정: ${conf.length}일</p><p><b>근무 가능 날짜</b><br>${byDay.length?byDay.map(safe).join('<br>'):'신청 내역 없음'}</p>${pref?.notes?`<p><b>요청사항</b><br>${safe(pref.notes)}</p>`:''}</div>`}).join('')||'<p class="muted">등록된 직원이 없습니다.</p>'}
$('filterStaff').addEventListener('change',renderDetails);
$('monthSelect').addEventListener('change',()=>{activeMonth=$('monthSelect').value;load().catch(e=>alert(e.message))});
$('adminMonth').addEventListener('change',()=>{const existing=months.find(x=>x.month===$('adminMonth').value);if(existing){$('monthPublic').value=String(existing.is_public);$('monthDeadline').value=deadlineLocal(existing.deadline)}else{$('monthPublic').value='false';$('monthDeadline').value=''}});
$('monthForm').addEventListener('submit',async e=>{e.preventDefault();msg('monthMsg','저장 중...');try{const m=$('adminMonth').value;const local=$('monthDeadline').value;if(!m||!local)throw Error('월과 마감일을 입력해 주세요.');const deadlineISO=new Date(local+':00+09:00').toISOString();await rpc('shift_month_upsert',{p_token:token,p_month:m,p_public:$('monthPublic').value==='true',p_deadline:deadlineISO});activeMonth=m;await load();msg('monthMsg',`${monthLabel(m)} 설정이 저장되었습니다.`,true)}catch(err){msg('monthMsg',err.message)}});

async function resetStaffPin(id){
 const employee=data.staff.find(s=>s.id===id);if(!employee)return;
 const next=window.prompt(`${employee.name} 직원의 새 비밀번호를 입력하세요 (숫자 4자리 이상). 비밀번호 원문 조회는 불가능합니다.`);
 if(next===null)return;
 if(!/^\d{4,}$/.test(next)){msg('addMsg','비밀번호는 숫자 4자리 이상으로 입력해 주세요.');return}
 if(!window.confirm(`${employee.name}님의 비밀번호를 초기화하고 기존 로그인 세션을 종료할까요?`))return;
 try{await rpc('shift_admin_reset_pin',{p_token:token,p_staff_id:id,p_new_pin:next});msg('addMsg',`${employee.name}님의 비밀번호를 초기화했습니다. 새 비밀번호를 해당 직원에게만 따로 전달해 주세요.`,true);await load()}catch(e){msg('addMsg',e.message)}
}
async function toggleStaffActive(id,wasActive){
 const employee=data.staff.find(s=>s.id===id);if(!employee)return;
 if(!window.confirm(wasActive?`${employee.name} 직원을 비활성화할까요? 로그인은 차단되고 기존 시프트 기록은 유지됩니다. 이미 배정된 근무는 직접 확인·조정해야 합니다.`:`${employee.name} 계정을 다시 활성화할까요?`))return;
 try{await rpc('shift_staff_set_active',{p_token:token,p_staff_id:id,p_active:!wasActive});await load();msg('addMsg',wasActive?`${employee.name}님 계정을 비활성화했습니다. 기존 배정은 관리자 달력에서 확인해 주세요.`:`${employee.name}님 계정을 복구했습니다.`,true)}catch(e){msg('addMsg',e.message)}
}
$('refresh').addEventListener('click',()=>load().catch(e=>msg('adminMsg',e.message)));
$('addForm').addEventListener('submit',async e=>{e.preventDefault();msg('addMsg','추가 중...');try{await rpc('shift_add_staff',{p_token:token,p_name:$('newName').value,p_pin:$('newPin').value});$('newName').value='';msg('addMsg','직원이 추가되었습니다.',true);await load()}catch(err){msg('addMsg',err.message)}});
$('exportCsv').addEventListener('click',()=>{const names=mapStaff();const rows=[['날짜','오픈1','오픈2','마감'],...days.map(d=>[d.label,...slots.map(s=>{const name=names[data.confirmed.find(x=>x.day===d.day&&x.slot===s)?.staff_id]||'';return name?`${name} (${draftTime(d.day,s).join('~')})`:''})])];const csv='\ufeff'+rows.map(r=>r.map(v=>'"'+txt(v).replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`flyingjapan_${activeMonth}_draft_shifts.csv`;a.click();URL.revokeObjectURL(url)});
$('pinForm').addEventListener('submit',async e=>{e.preventDefault();try{await rpc('shift_change_pin',{p_token:token,p_new_pin:$('changePin').value});$('changePin').value='';msg('pinMsg','비밀번호가 변경되었습니다.',true)}catch(err){msg('pinMsg',err.message)}});
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();msg('loginMsg','로그인 중...');try{token=await rpc('shift_login',{p_name:$('username').value.trim(),p_password:$('password').value});sessionStorage.setItem('shiftToken',token);$('password').value='';msg('loginMsg','');await load()}catch(err){msg('loginMsg',err.message)}});
$('logout').addEventListener('click',showLogin);
if(token){load().catch(()=>showLogin())}else if(!configured())msg('loginMsg','사이트 데이터베이스가 아직 연결되지 않았습니다. README.md 설정 안내를 확인해 주세요.');

// Admin draft + employee published schedule refresh. Avoid overwriting active edits.
setInterval(()=>{if(!token||!data||document.hidden)return;const focused=document.activeElement;if(focused?.matches('input,textarea,select'))return;if(!data.admin&&!data.published_at)return;load().catch(e=>{if(data?.admin)msg('adminMsg',e.message)});},20000);
