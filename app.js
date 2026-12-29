const $ = (id) => document.getElementById(id);
const slots = ["오픈1", "오픈2", "마감"];
const weekday = ["일", "월", "화", "수", "목", "금", "토"];
const baseTimes = {
  오픈1: ["09:00", "15:00"],
  오픈2: ["10:00", "16:00"],
  마감: ["15:00", "21:00"],
};
function monthLabel(month) {
  const [y, m] = month.split("-");
  return `${y}년 ${Number(m)}월`;
}
function deadlineLocal(iso) {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(d)
    .replace(" ", "T");
}
function deadlineText(iso) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Tokyo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}
let token = sessionStorage.getItem("shiftToken") || "";
function safe(s) {
  return txt(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function configured() {
  const c = window.SHIFT_CONFIG || {};
  return (
    c.url?.startsWith("https://") &&
    c.anonKey &&
    !c.anonKey.startsWith("PASTE_")
  );
}
async function rpc(fn, params = {}) {
  const c = window.SHIFT_CONFIG;
  if (!configured())
    throw Error(
      "사이트 데이터베이스 연결이 아직 설정되지 않았습니다. 관리자에게 문의해 주세요.",
    );
  const resp = await fetch(`${c.url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
    cache: "no-store",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: c.anonKey,
      Authorization: `Bearer ${c.anonKey}`,
    },
    body: JSON.stringify(params),
  });
  const output = await resp.json().catch(() => null);
  if (!resp.ok) throw Error(output?.message?.replaceAll("임시 저장","저장") || `서버 오류 (${resp.status})`);
  return output;
}
const txt = (x) => String(x ?? ""),
  names = ["OPEN 1", "OPEN 2", "CLOSE"],
  now = () => deadlineLocal(Date.now()),
  date = (m, d = 1) => Date.parse(m + "-01T00:00Z") / 86400000 + d - 1,
  iso = (t) => new Date(t * 86400000).toISOString().slice(0, 10),
  dow = (t) => (t + 3) % 7,
  mon = (t) => t - dow(t),
  fmt = (t) => iso(t).slice(5).replace("-", "/"),
  seq = (n) => Array.from({ length: n }, (_, i) => i),
  min = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5),
  hours = (n) => +(n / 60).toFixed(2),
  len = (l) => min(l.b) - min(l.a),
  tag = (s, label) =>
    '<span class="tag s' + slots.indexOf(s) + '">' + label + "</span>",
  dot = (s) => '<i class="dot d' + slots.indexOf(s) + '"></i>';
let M = now().slice(0, 7),
  D = +now().slice(8, 10),
  R,
  first,
  N,
  W,
  weeks,
  page = "shift",
  accountRole = "part",
  filter = "전체",
  timer,
  win,
  week = -1,
  busy = false,
  edit = false,
  batch = false,
  pick = new Set(),
  types = new Set(),
  draft,
  dirty = false,
  undo,
  firstLoad = true;
const btn = (t, js, c = "") =>
    '<button type="button" class="' +
    c +
    '" onclick="act(async()=>{' +
    safe(js) +
    '})">' +
    t +
    "</button>",
  row = (a, b) => '<div class="row">' + a + b + "</div>",
  box = (h) => '<section class="box">' + h + "</section>",
  group = (h) => '<div class="group">' + h + "</div>",
  fold = (t, h, c = "panel") =>
    '<details class="' +
    c +
    '"><summary>' +
    t +
    "</summary>" +
    h +
    "</details>",
  opt = (v, t) => '<option value="' + safe(v) + '">' + safe(t) + "</option>",
  field = (t, id, v = "", type = "text") =>
    "<label>" +
    t +
    '<input type="' +
    type +
    '" id="' +
    id +
    '" value="' +
    safe(v) +
    '"></label>',
  table = (head, rows) =>
    '<div class="scroll"><table><thead><tr>' +
    head.map((t) => "<th>" + t + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.join("") +
    "</tbody></table></div>",
  tr = (c) => "<tr>" + c.map((t) => "<td>" + t + "</td>").join("") + "</tr>",
  nav = (t, j) =>
    group(btn("‹", j + "(-1)", "arrow") + t + btn("›", j + "(1)", "arrow")),
  api = (p_op = "read", p = {}) =>
    rpc("fj6_api", { p_token: token, p_month: M, p_op, p });
function note(t) {
  clearTimeout(timer);
  let el = $("toast");
  ($("modal").open ? $("modal") : document.body).append(el);
  el.hidden = false;
  el.textContent = t;
  timer = setTimeout(() => (el.hidden = true), 3800);
}
function pop(h) {
  if ($("toast")) document.body.append($("toast"));
  $("modal").innerHTML = h;
  if (!$("modal").open) $("modal").showModal();
  $("modal").scrollTop = 0;
}
function shut() {
  $("modal").close();
}
$("modal").onclose = () => {
  if ($("toast")) document.body.append($("toast"));
};
async function act(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } catch (e) {
    note(e.message);
  } finally {
    busy = false;
  }
}
function logout() {
  dirty = false;
  busy = false;
  win?.close();
  sessionStorage.removeItem("shiftToken");
  sessionStorage.removeItem("shiftLoginName");
  location.reload();
}
function menu() {
  if (!R.admin)
    return pop(
      row("<h2>" + safe(R.displayName) + "</h2>", btn("닫기", "shut()", "link")) +
        btn("로그아웃", "logout()", "full"),
    );
  passwordDialog();
}
function passwordDialog() {
  pop(
    row("<h2>비밀번호 변경</h2>", btn("닫기", "shut()", "link")) +
      field("새 비밀번호 (숫자 4자리 이상)", "pin", "", "password") +
      field("새 비밀번호 확인", "pinCheck", "", "password") +
      btn("변경하기", "await passwordChange()", "primary full") +
      (R.admin ? btn("로그아웃", "logout()", "link") : ""),
  );
}
async function passwordChange() {
  let p = $("pin").value;
  if (!/^\d{4,}$/.test(p)) throw Error("숫자 4자리 이상 입력해 주세요.");
  if (p !== $("pinCheck").value)
    throw Error("새 비밀번호가 일치하지 않습니다.");
  await rpc("shift_change_pin", { p_token: token, p_new_pin: p });
  shut();
  note("비밀번호 변경 완료");
}
async function load() {
  let response = await api();
  if (firstLoad && response.open_month && response.open_month !== M) {
    const selected = response.open_month;
    response = await rpc("fj6_api", {
      p_token: token,
      p_month: selected,
      p_op: "read",
      p: {},
    });
    M = selected;
    D = 1;
  }
  R = response;
  R.displayName = R.people?.find(person=>person.id===R.id)?.name || sessionStorage.getItem("shiftLoginName") || R.name;
  first = date(M);
  N = date(iso(first + 32).slice(0, 7)) - first;
  W = mon(first);
  weeks = seq(Math.ceil((N + first - W) / 7)).map((i) => W + i * 7);
  $("login").hidden = true;
  $("user").innerHTML = btn(safe(R.displayName) + " ▾", "menu()", "link");
  if (!R.admin) {
    draft = R.pending || {
      slots: R.avail,
      weekly: R.prefs[R.id]?.weekly || "협의 가능",
      notes: R.prefs[R.id]?.notes || "",
    };
    edit = !!R.pending || !R.prefs[R.id];
    dirty = batch = false;
    undo = null;
  }
  render();
  if (firstLoad && !R.admin && !R.seen) guide(true);
  firstLoad = false;
}
async function move(n, byDay = false) {
  if (dirty && !confirm("저장하지 않은 신청 내용을 닫고 이동할까요?")) return;
  const next = iso(first + (byDay ? D - 1 + n : n < 0 ? -1 : N)),
    old = M,
    prev = D;
  M = next.slice(0, 7);
  D = byDay ? +next.slice(8) : 1;
  if (M === old) {
    render();
    return;
  }
  week = -1;
  try {
    await load();
  } catch (e) {
    M = old;
    D = prev;
    throw e;
  }
}
function grid(cell) {
  return (
    '<div class="grid">' +
    ["월", "화", "수", "목", "금", "토", "일"]
      .map((w) => '<div class="weekday">' + w + "</div>")
      .join("") +
    seq(weeks.length * 7)
      .map((i) => {
        let d = W + i - first + 1;
        return d < 1 || d > N ? "<div></div>" : cell(d);
      })
      .join("") +
    "</div>"
  );
}
const legend = () =>
  '<div class="legend">' +
  slots
    .map(
      (s, i) =>
        "<span>" +
        dot(s) +
        names[i] +
        "<small>" +
        baseTimes[s].join("–") +
        "</small></span>",
    )
    .join("") +
  "</div>";
function render() {
  if (!R.admin) return staff();
  const inline = $("fallback") && !$("fallback").hidden;
  $("app").innerHTML =
    '<nav class="tabs">' +
    ["shift", "account"]
      .map((t, i) =>
        btn(
          i ? "계정 관리" : "시프트 관리",
          `page='${t}';await load()`,
          page === t ? "active" : "",
        ),
      )
      .join("") +
    "</nav>" +
    (page === "shift" ? admin() : accounts());
  if (page === "shift") {
    if (inline) $("fallback").hidden = false;
    requests();
  }
}
const who = (id) => R.people.find((p) => p.id === id),
  name = (id) => safe(who(id)?.en || who(id)?.name || "—"),
  active = (p) =>
    !p.removed && !p.is_admin && !p.manual && p.is_active && (!p.stop || M < p.stop),
  monthRows = () => R.lines.filter((l) => l.m === M),
  workers = () =>
    R.people.filter(
      (p) => active(p) || monthRows().some((l) => l.who === p.id),
    ),
  avail = (d, s) =>
    R.avail.filter((a) => a.d === d && a.s === s).map((a) => a.id),
  assigned = (d, s) =>
    monthRows()
      .filter((l) => l.d === d && l.s === s)
      .map((l) => l.who),
  timing = (d, s) => {
    let t = R.times.find((l) => l.d === d && l.s === s);
    return t ? [t.a.slice(0, 5), t.b.slice(0, 5)] : baseTimes[s];
  },
  stats = (id, w) => {
    let ls = R.lines.filter(
      (l) =>
        l.who === id && l.m === M && (w == null || mon(date(l.m, l.d)) === w),
    );
    return [ls.length, ls.reduce((n, l) => n + len(l), 0)];
  };
function changesSincePublish(){
 const byDay=ls=>new Map(ls.map(l=>[l.d+"|"+l.who,l]));
 const live=byDay(R.live),draft=byDay(monthRows());
 const label=l=>l?l.s+" "+l.a.slice(0,5)+"–"+l.b.slice(0,5):"배정 없음";
 return [...new Set([...live.keys(),...draft.keys()])].map(key=>{
 const old=live.get(key),next=draft.get(key),l=old||next;
 return {day:l.d,id:l.who,was:label(old),now:label(next)};
 }).filter(x=>x.was!==x.now).sort((a,b)=>a.day-b.day);
}
function showChanges(){
 pop('<h2>아직 공개하지 않은 변경 내역</h2>'+changesSincePublish().map(x=>'<div class="deltaRow"><b>'+x.day+'일 · '+name(x.id)+'</b><br>'+x.was+' → <b>'+x.now+'</b></div>').join('')+btn('닫기','shut()','full'));
}
function admin() {
 const title=nav("<h1>" + monthLabel(M) + "</h1>", "move");
 const count=R.published?changesSincePublish().length:0;
 const state=R.published?(count?"changed":"shared"):"draft";
 const badge='<div class="pubBadge '+state+'"><b>'+(R.published?(count?'공개 후 수정 중(미공개)':'확정·공개 완료'):'미공개')+'</b>'+
 (count?'<small>수정본 확정·공개를 눌러야 공개됩니다.</small>':R.published?'<small>'+deadlineText(R.published)+' (일본 시간)</small>':'')+'</div>';
 let head='<div class="pubHead">'+row(title,
 group('<small id="saveState"></small>'+btn("전체 신청 현황 ↗","openRequests()")+'<div class="pubTools '+state+'">'+badge+
 (count?btn("변경 내역 "+count+"건","showChanges()"):"")+(R.published?btn(count?"현재 공개본 보기":"확정본 보기","published()"):"")+
 (!R.published||count?btn(count?"수정본 확정·공개":"시프트 확정·공개","await publish()","primary"):"")+"</div>") )+'</div>'+
 '<div class="deadline">' +
    row(
      "<div><b>신청 마감　</b><strong>" +
        (R.deadline ? deadlineText(R.deadline) : "미설정") +
        "</strong> · 일본 시간" +
        (!R.public ? " · 신청 미개시" : "") +
        "</div>",
      group(
        '<input type="datetime-local" id="end" value="' +
          (R.deadline ? deadlineLocal(R.deadline) : "") +
          '">' +
          btn(
            R.public ? "마감일 변경" : "저장·신청 시작",
            "await deadline()",
            "primary",
          ),
      ),
    ) +
    '</div><div id="fallback" hidden></div>';
  let cal = grid((d) =>
    btn(
      '<b class="num">' +
        d +
        "</b>" +
        slots
          .map(
            (s) =>
              '<span class="line">' +
              dot(s) +
              "<span>" +
              (assigned(d, s).map(id=>assignmentName(d,s,id)).join("<br>") || "—") +
              "</span></span>",
          )
          .join(""),
      "D=" + d + ";render()",
      "cell " + (D === d ? "picked" : ""),
    ),
  );
  return (
    head +
    '<div class="layout">' +
    box(legend() + '<div class="scroll">' + cal + "</div>") +
    box(editor()) +
    "</div>" +
    summary()
  );
}
function assignmentName(d,s,id){
 const l=monthRows().find(l=>l.d===d&&l.s===s&&l.who===id);
 if(!l)return name(id);
 const actual=l.a.slice(0,5)+"–"+l.b.slice(0,5);
 return name(id)+(actual===timing(d,s).join("–")?"":' <small class="exceptionTime">'+actual+'</small>');
}
function hoursButton(i,id){
 return btn("시간", "personTime("+i+",'"+id+"')","hourBtn");
}
function timeFields(prefix,i=0,range=timing(D,slots[i])){
 return '<div class="hourPair">'+field("시작",prefix+"A",range[0],"time")+field("종료",prefix+"B",range[1],"time")+'</div>';
}
function resetHours(prefix){
 const [a,b]=timing(D,slots[+$(prefix).value]);
 $(prefix+"A").value=a;$(prefix+"B").value=b;
}
function getHours(prefix){
 const a=$(prefix+"A").value,b=$(prefix+"B").value;
 if(!a||!b||a>=b)throw Error("시작과 종료 시간을 확인해 주세요.");
 return {a,b}
}
function personTime(i,id){
 const l=monthRows().find(l=>l.d===D&&l.who===id&&l.s===slots[i]);
 const range=l?[l.a.slice(0,5),l.b.slice(0,5)]:timing(D,slots[i]);
 pop("<h2>"+name(id)+" · "+D+"일 "+names[i]+"</h2>"+timeFields("one",i,range)+
 btn("기본 시간 적용","resetPerson("+i+")","link")+
 row(btn("취소","shut()"),btn(l?"시간 저장":"배정하기","await assignPerson("+i+",'"+id+"','"+(l?"edit_one":"assign_one")+"','one')","primary")));
}
function resetPerson(i){const [a,b]=timing(D,slots[i]);$("oneA").value=a;$("oneB").value=b}
async function assignPerson(i,id,op,prefix){
 if(!id)throw Error("미신청 파트타이머를 선택해 주세요.");
 const t=getHours(prefix);
 await change(op,{id,d:D,s:slots[i],...t});
 note(nameText(id)+" · "+t.a+"–"+t.b+" 저장됨")
}
function nameText(id){return who(id)?.en||who(id)?.name||""}
async function assignExtra(){await assignPerson(+$("extra").value,$("extraName").value,"assign_one","extra")}
function editor() {
  let html = nav(
    "<h2>" +
      Number(M.slice(5)) +
      "월 " +
      D +
      "일 (" +
      weekday[(dow(first + D - 1) + 1) % 7] +
      ")</h2>",
    "dayMove",
  );
  slots.forEach((s, i) => {
    let ids = assigned(D, s),
      asked = avail(D, s).filter((id) => active(who(id))),
      [a, b] = timing(D, s);
    html +=
      '<div class="slot">' +
      row(
        "<b>" + dot(s) + " " + names[i] + "</b>",
        btn("시간 변경", "timeEdit(" + i + ")", "link"),
      );
    html +=
      asked
        .map((id) => {
          let [n, h] = stats(id, mon(first + D - 1)),
            sel = ids.includes(id),
            other = monthRows().some((l) => l.who === id && l.d === D && !sel),
            disabled = !sel && (other || n >= 5 || h + min(b) - min(a) > 1800);
          return '<div class="assignedRow">'+btn(
            row(
              "<b>" + assignmentName(D,s,id) + "</b>",
              "<small>" +
                n +
                "회 · " +
                hours(h) +
                "h　" +
                (sel
                  ? "배정됨 ✓"
                  : other
                    ? "다른 타임"
                    : disabled
                      ? "한도 도달"
                      : "＋") +
                "</small>",
            ),
            `await toggle(${i},'${id}')`,
            "staffbtn " + (sel ? "chosen" : ""),
          ).replace("<button ", disabled ? "<button disabled " : "<button ")+(other||(!sel&&n>=5)?"":hoursButton(i,id))+"</div>";
        })
        .join("") || "<small>신청자 없음</small>";
    html +=
      ids
        .filter((id) => !asked.includes(id))
        .map((id) =>
          '<div class="assignedRow">'+btn(
            assignmentName(D,s,id) + " · 배정 해제 ×",
            `await toggle(${i},'${id}')`,
            "staffbtn chosen",
          )+hoursButton(i,id)+"</div>",
        )
        .join("") + "</div>";
  });
  let select = (id) =>
    '<select id="' +
    id +
    '">' +
    names.map((n, i) => opt(i, n)).join("") +
    "</select>";
  return (
    '<div class="editor">' +
    html +
    fold(
      "미신청 파트타이머 배정",
      select("extra").replace("<select", '<select onchange="extras();resetHours(\'extra\')"') +
        '<select id="extraName"></select>' + timeFields("extra")+
        btn(
          "배정하기",
          'await assignExtra()',
          "secondary full",
        ),
      "editextra",
    ) +
    fold(
      "직접 입력",
      select("manual").replace("<select",'<select onchange="resetHours(\'manual\')"') +
        '<input id="manualName" placeholder="영어 이름">' +timeFields("manual")+
        btn("직접 배정", "await manualAdd()", "secondary full"),
      "editextra",
    ) +
    "</div>"
  );
}
function extras() {
  let i = +$("extra").value;
  $("extraName").innerHTML =
    opt("", "미신청 파트타이머 선택") +
    R.people
      .filter(
        (p) =>
          active(p) &&
          !avail(D, slots[i]).includes(p.id) &&
          !monthRows().some((l) => l.d === D && l.who === p.id),
      )
      .map((p) => opt(p.id, p.en || p.name))
      .join("");
}
const dayMove = (n) => move(n, true);
async function change(op, p = {}) {
  let el = $("saveState");
  if (el) el.textContent = "저장 중…";
  try {
    await api(op, { ...p, version: R.version });
    shut();
    await load();
    if ($("saveState"))
      $("saveState").textContent = "저장됨 · " + now().slice(11);
  } catch (e) {
    if (el) el.textContent = "저장 상태 확인 필요";
    throw e;
  }
}
async function deadline() {
  let v = $("end").value;
  if (!v) throw Error("마감 일시를 입력하세요.");
  if (confirm(v.replace("T", " ") + " 일본 시간으로 설정할까요?"))
    await change("deadline", { deadline: v + ":00+09:00" });
}
const toggle = (i, id) => change("toggle", { d: D, s: slots[i], id });
async function manualAdd() {
  let nm = $("manualName").value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9 ._-]{0,49}$/.test(nm))
    throw Error("영어 이름을 확인해 주세요.");
  if (monthRows().some((l) => l.d === D && who(l.who).en === nm))
    throw Error("이미 배정된 파트타이머입니다.");
  await change("assign_one", { d: D, s: slots[+$("manual").value], name: nm,...getHours("manual") });note(nm+" 배정 완료");
}
function timeEdit(i) {
  let [a, b] = timing(D, slots[i]);
  pop(
    "<h2>" +
      D +
      "일 " +
      names[i] +
      "</h2>" +
      "<p>개별 시간이 지정된 파트타이머는 그대로 유지됩니다.</p>"+field("시작", "a", a, "time") +
      field("종료", "b", b, "time") +
      row(
        btn("취소", "shut()"),
        btn(
          "변경",
          `await change('time',{d:D,s:slots[${i}],a:$('a').value,b:$('b').value})`,
          "primary",
        ),
      ),
  );
}
async function publish() {
  if (
    confirm(
      monthLabel(M) +
        " 초안을 파트타이머에게 공개하고 구글 연동 대상으로 확정할까요?",
    )
  )
    await change("publish");
}
function published() {
  const cal=grid(d=>'<div class="cell"><b class="num">'+d+'</b>'+slots.map(s=>{
    const labels=R.live.filter(l=>l.d===d && l.s===s).map(l=>{
      const actual=l.a.slice(0,5)+"–"+l.b.slice(0,5);
      return name(l.who)+(actual===baseTimes[s].join("–")?'':' <small class="exceptionTime">'+actual+'</small>');
    });
    return '<span class="line">'+dot(s)+'<span>'+(labels.join('<br>')||'—')+'</span></span>';
  }).join('')+'</div>');
  pop('<h2 class="liveTitle">'+monthLabel(M)+' 확정 시프트</h2><p>마지막 공개　'+deadlineText(R.published)+' (일본 시간) · 파트타이머에게 공개된 일정만 표시됩니다.</p>'+
      legend()+'<div class="scroll">'+cal+'</div>'+
      row(
        btn("닫기", "shut()"),
        btn(
          "확정 취소",
          `if(confirm('파트타이머 공개를 취소할까요? 외부 연동은 마지막 확정본을 유지합니다.'))await change('unpublish')`,
          "link",
        ),
      ),
  );
}
function summary() {
  let rows = [],
    analysis = [],
    req = [];
  for (let p of workers()) {
    let id = p.id,
      pf = R.prefs[id],
      ls = monthRows().filter((l) => l.who === id),
      [n, h] = stats(id),
      total = n + "회 · " + hours(h) + "h";
    let cells = weeks.map((w) => {
      let [a, b] = stats(id, w),
        streak = [-2, -1, 0].some((start) =>
          [0, 1, 2].every((j) => stats(id, w + (start + j) * 7)[0] >= 5),
        );
      return (
        '<span class="work ' +
        (streak ? "streak" : a >= 5 || b >= 1800 ? "limit" : "") +
        '">' +
        (a ? a + "회 " + hours(b) + "h" : "—") +
        "</span>"
      );
    });
    rows.push(
      tr([name(id), ...cells, '<b class="total">' + total + "</b>"]).replace(
        "</tr>",
        '<td class="noteCell">' +
          (pf
            ? "<b>" +
              safe(pf.weekly) +
              (pf.weekly === "협의 가능" ? "" : " 희망") +
              "</b>" +
              safe(pf.notes)
            : "—") +
          "</td></tr>",
      ),
    );
    let sat = ls.filter((l) => dow(first + l.d - 1) === 5).length,
      sun = ls.filter((l) => dow(first + l.d - 1) === 6).length;
    analysis.push(
      tr([
        name(id),
        ...slots.map((s) => ls.filter((l) => l.s === s).length),
        n - sat - sun,
        sat,
        sun,
        total,
      ]),
    );
    let a = R.avail.filter((x) => x.id === id);
    if (!p.removed && !p.manual)
      req.push(
        tr([
          name(id),
          submission(id),
          new Set(a.map((x) => x.d)).size,
          a.length,
          n,
        ]),
      );
  }
  return (
    box(
      row(
        "<h2>근무 현황</h2>",
        group(
          '<span class="work limit">주 5회 또는 30시간</span><span class="work streak">3주 이상 연속 5회</span>',
        ),
      ) +
        table(
          [
            "파트타이머",
            ...weeks.map(
              (w, i) =>
                i +
                1 +
                "주차<small>" +
                fmt(Math.max(first, w)) +
                "~" +
                fmt(Math.min(first + N - 1, w + 6)) +
                "</small>",
            ),
            "월 합계",
            "기타 요청사항",
          ],
          rows,
        ) +
        "<small>월~일 기준 · 매월 1일부터 새로 집계</small>",
    ) +
    fold(
      "시프트 분석",
      table(
        ["파트타이머", ...names, "평일", "토", "일", "월 합계"],
        analysis,
      ),
    ) +
    fold(
      "파트타이머별 신청 현황",
      table(["파트타이머", "신청 상태", "신청일", "신청 시간대", "배정일"], req), "panel applicationStatus",
    )
  );
}
let reportMode="text";
function submission(id){
 const sent=!!R.prefs[id]||R.avail.some(a=>a.id===id);
 return R.saved_ids?.includes(id)?'<span class="savedFlag">'+(sent?'수정중':'저장')+'</span>':sent?'제출 완료':'미제출'
}
function reportText(){
 const month=Number(M.slice(5));
 return R.people.filter(p=>!p.removed&&!p.manual&&!p.is_admin).map(p=>{
   const rows=[];
   for(let d=1;d<=N;d++){
     if(week>=0 && mon(first+d-1)!==weeks[week]) continue;
     const chosen=slots.filter(s=>avail(d,s).includes(p.id));
     if(chosen.length) rows.push('<div><span>'+month+'/'+d+'</span> '+chosen.join(' ')+'</div>');
   }
   return rows.length?'<section class="byPerson"><b>'+name(p.id)+'</b>'+rows.join('')+'</section>':'';
 }).join('') || '<p>선택한 기간에 제출된 신청이 없습니다.</p>';
}
function openRequests() {
  week = -1;
  try {
    win = window.open("", "fj6requests", "popup,width=1100,height=830");
    if (win) {
      win.document.open();
      win.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8">'+
        '<title>FLYING JAPAN 신청 현황</title></head><body></body></html>');
      win.document.close();
      try{
        const sheet=win.document.createElement('style');
        sheet.textContent=Array.from(document.styleSheets[0].cssRules,r=>r.cssText).join("\n");
        win.document.head.append(sheet);
      }catch{}
      win.focus();
    }
  } catch {
    win = null;
  }
  if (!win) $("fallback").hidden = false;
  requests();
}
function requests() {
  if (!$("extra")) return;
  extras();
  let target = win && !win.closed ? win.document.body : $("fallback");
  if (!target || target.hidden) return;
  let html =
    (target === $("fallback") ? "" : '<img class="fjlogo reportlogo" alt="FLYING JAPAN" src="'+'data:image/png;base64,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'+'">') +
    "<h2>" +
    monthLabel(M) +
    ' 전체 신청 현황</h2><div class="weeknav">' +
 ['text','table'].map((mode,j)=>'<button data-mode="'+mode+'" class="'+(mode===reportMode?'active':'')+'">'+(j?'주별 표':'파트타이머별 텍스트')+'</button>').join('')+'<span></span>' +
    [-1, ...weeks.keys()]
      .map(
        (i) =>
          '<button data-w="' +
          i +
          '" class="' +
          (week === i ? "active" : "") +
          '">' +
          (i < 0 ? "전체" : i + 1 + "주차") +
          "</button>",
      )
      .join("") +
    '<button id="closeReq">닫기</button></div>';
  if(reportMode==="text")html+=reportText();else weeks.forEach((w, i) => {
    if (week >= 0 && week !== i) return;
    let ds = seq(7).map((j) => w + j - first + 1);
    html +=
      "<h3>" +
      (i + 1) +
      "주차</h3>" +
      table(
        [
          "시간대",
          ...ds.map((d) =>
            d > 0 && d <= N
              ? fmt(first + d - 1) +
                " (" +
                weekday[(dow(first + d - 1) + 1) % 7] +
                ")"
              : "",
          ),
        ],
        slots.map((s, k) =>
          tr([
            names[k],
            ...ds.map((d) => avail(d, s).filter(id=>!who(id)?.removed).map(name).join("<br>") || "—"),
          ]),
        ),
      );
  });
  target.innerHTML = box('<div class="requests">' + html + "</div>");
  target.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{reportMode=b.dataset.mode;requests()});
  target.querySelectorAll("[data-w]").forEach(
    (b) =>
      (b.onclick = () => {
        week = +b.dataset.w;
        requests();
      }),
  );
  target.querySelector("#closeReq").onclick = () =>
    target === $("fallback") ? (target.hidden = true) : win.close();
}
function accounts() {
  let a = accountRole === "admin",
    ls = R.people.filter((p) => !p.removed && !p.manual && p.is_admin === a),
    status = (p) =>
      !p.is_active || (p.stop && p.stop <= now().slice(0, 7))
        ? "비활성"
        : p.stop
          ? "비활성화 예약"
          : "활성";
  return (
    '<div class="accounttabs">' +
    ["part", "admin"]
      .map((t, i) =>
        btn(
          i ? "관리자" : "파트타이머",
          `accountRole='${t}';filter='전체';render()`,
          accountRole === t ? "active" : "",
        ),
      )
      .join("") +
    "</div>" +
    box(
      "<h3>" +
        (a ? "관리자" : "파트타이머") +
        ' 등록</h3><div class="formgrid ' +
        (a ? "admin" : "") +
        '">' +
        field("로그인 이름", "newName") +
        (a ? "" : field("영어 이름", "english")) +
        field(
          "초기 비밀번호 (숫자 " + (a ? 6 : 4) + "자리 이상)",
          "newPin",
          a ? "" : "1234",
          "password",
        ) +
        btn("등록하기", "await register()", "primary") +
        "</div>",
    ) +
    box(
      row(
        "<h3>" +
          (a ? "관리자" : "파트타이머") +
          " 계정 · " +
          ls.length +
          "명</h3>",
        '<select style="width:auto" onchange="filter=this.value;render()">' +
          ["전체", "활성", "비활성화 예약", "비활성"]
            .map(
              (v) =>
                "<option " +
                (filter === v ? "selected" : "") +
                ">" +
                v +
                "</option>",
            )
            .join("") +
          "</select>",
      ) +
        ls
          .filter((p) => filter === "전체" || status(p) === filter)
          .map(
            (p) =>
              '<div class="person"><div><b>' +
              safe(p.name) +
              "</b> " +
              safe(p.en) +
              "<br><small>" +
              (p.changed
                ? p.reset === "true"
                  ? "관리자 초기화"
                  : "본인 변경"
                : "변경 이력 미확인") +
              '</small></div><div class="memo">' +
              safe(p.memo || "메모 없음") +
              btn("수정", `profile('${p.id}');$('memo').focus()`, "link") +
              "</div><small>" +
              status(p) +
              " " +
              safe(p.stop) +
              "</small>" +
              btn("설정", `profile('${p.id}')`, "setting") +
              "</div>",
          )
          .join(""),
    )
  );
}
async function register() {
  let a = accountRole === "admin",
    p_name = $("newName").value.trim(),
    p_pin = $("newPin").value;
  if (!p_name || !(a ? /^[0-9]{6,}$/ : /^[0-9]{4,}$/).test(p_pin))
    throw Error("이름과 비밀번호 확인 필요");
  if (a && !confirm(p_name + "님에게 관리자 권한을 부여할까요?")) return;
  await api("add", {
    role: accountRole,
    name: p_name,
    pin: p_pin,
    en: $("english")?.value.trim().toUpperCase(),
  });
  await load();
  note("등록 완료");
}
function profile(id) {
  let p = who(id);
  pop(
    row("<h2>" + safe(p.name) + "</h2>", btn("닫기", "shut()", "link")) +
      (p.is_admin ? "" : field("영어 이름", "en", p.en)) +
      '<label>계정 상태<select id="state" onchange="$(&quot;stop&quot;).parentElement.hidden=this.value!==&quot;비활성화 예약&quot;"><option>활성</option><option>비활성화 예약</option><option>즉시 비활성화</option></select></label>' +
      field("비활성화 시작 월", "stop", p.stop, "month") +
      '<label>관리자 메모<textarea rows="4" maxlength="1500" id="memo">' +
      safe(p.memo) +
      "</textarea></label>" +
      (p.is_admin
        ? ""
        : field(
            "비밀번호 재설정 (변경 시에만 입력)",
            "reset",
            "",
            "password",
          )) +
      btn("저장", `await saveProfile('${id}')`, "primary full")+
      (id===R.id?"":btn("계정 삭제",`removeDialog('${id}')`,"removeLink full")),
  );
  $("state").value = !p.is_active
    ? "즉시 비활성화"
    : p.stop
      ? "비활성화 예약"
      : "활성";
  $("stop").parentElement.hidden = $("state").value !== "비활성화 예약";
}
function removeDialog(id){
 const p=who(id);
 pop('<h2>'+safe(p.name)+' 계정을 삭제할까요?</h2><p>로그인이 중단되고 계정 목록과 배정 후보에서 사라집니다. 저장 중인 신청과 관리자 메모도 삭제됩니다.</p><p>이전 캘린더의 이름과 근무시간, 제출 기록은 유지됩니다. 오늘 이후 배정이 남아 있으면 삭제할 수 없습니다.</p>'+
 field("삭제하려면 로그인 이름을 입력해 주세요.","verifyRemoval")+
 row(btn("취소",`profile('${id}')`),btn("계정 삭제",`await removeConfirmed('${id}')`,"removeAction")));
}
async function removeConfirmed(id){
 const confirmName=$("verifyRemoval").value.trim();
 if(confirmName!==who(id).name)throw Error("로그인 이름을 정확히 입력해 주세요.");
 await change("remove_account",{id,confirmName});note("계정을 삭제했습니다.");
}
async function saveProfile(id) {
  let st = $("state").value,
    stop = st === "비활성화 예약" ? $("stop").value : "";
  if (st === "비활성화 예약" && !stop) throw Error("월을 선택하세요.");
  if (
    st !== "활성" &&
    !confirm("비활성화 후에도 이전 배정은 유지됩니다. 저장할까요?")
  )
    return;
  await change("profile", {
    id,
    stop,
    active: st !== "즉시 비활성화",
    memo: $("memo").value,
    en: $("en")?.value.trim().toUpperCase(),
    pin: $("reset")?.value || "",
  });
}
function guide(newLogin = false) {
  const jp = text=>newLogin ? text : "";
  let update = newLogin || M === "2027-02";
  let features = [
    [
      "통합 캘린더",
      "월을 이동하며 시프트 신청과 확정된 근무 일정을 한곳에서 확인할 수 있습니다.",
      "月を切り替えると、シフトの申請と確定した勤務予定の確認ができます。",
    ],
    [
      "일괄 선택",
      "여러 날짜에 동일한 근무 가능 시간을 한 번에 등록할 수 있습니다. 해당 월 전체 또는 원하는 요일과 날짜를 선택한 후, 근무 가능한 시간대를 적용해 주세요.",
      "その月の全日または希望する曜日や日付を選択し、勤務可能な時間帯をまとめて登録できます。",
    ],
    [
      "저장",
      "근무 가능 일정과 희망 조건을 저장하고 나중에 이어서 신청할 수 있습니다.",
      "勤務可能日時や希望条件を保存し、後から申請を再開できます。",
    ],
    [
      "시프트 제출",
      "<b>시프트 제출 버튼을 눌러야 관리자가 신청 내역을 확인할 수 있습니다.</b> 마감 전까지 수정할 수 있습니다. 수정 후에는 반드시 ‘저장’을 누른 뒤 ‘시프트 제출’까지 눌러 주세요.",
      "「시프트 제출（シフト提出）」を押すと、管理者が申請内容を確認できます。 締切までは修正できます。修正後は必ず「저장（保存）」を押し、再度「시프트 제출（シフト提出）」を押してください。",
    ],
  ];
  pop(
    (update
      ? "<small>WHAT’S NEW</small><h2>시프트 신청 기능이 업데이트되었습니다.</h2><p>새롭게 추가된 기능을 확인해 주세요."+jp("<br><small>新しく追加された機能をご確認ください。</small>")+"</p>"
      : "<small>USER GUIDE</small><h2>시프트 이용 안내</h2>") +
      features
        .map(
          ([t, k, j], i) =>
            '<section class="feature"><h3>0' +
            (i + 1) +
            "　" +
            t +
            "</h3><p>" +
            k +
            '</p>'+jp('<p lang="ja">'+j+'</p>')+'</section>',
        )
        .join("") +
      '<div class="bottom">' +
      btn(
        newLogin ? "확인했어요" : "닫기",
        newLogin ? `await api('seen');R.seen=true;shut()` : "shut()",
        "primary full",
      ) +
      "</div>",
  );
}
function choices(d) {
  return draft.slots.filter((x) => x.d === d).map((x) => x.s);
}
function staff() {
  let pub = !!R.published,
    can = !pub && R.open && edit;
  let h =
    row(
      btn("ⓘ 이용 안내", "guide()", "link"),
      btn("이번 달", `await today()`, "link"),
    ) + nav("<h1>" + monthLabel(M) + "</h1>", "move");
  if (pub)
    h +=
      '<div class="bar"><b>확정 시프트</b><p class="tip">확정된 시프트 변경 및 취소는 담당자에게 별도로 문의해 주세요.</p></div>';
  else if (R.open) {
    let delta =
      (Date.parse(deadlineLocal(R.deadline).slice(0, 10)) -
        Date.parse(now().slice(0, 10))) /
      86400000;
    h +=
      '<div class="bar green">' +
      row("<b>시프트 신청기간</b>", "<b>D-" + (delta || "DAY") + "</b>") +
      "<strong>" +
      deadlineText(R.deadline) +
      " 마감</strong><br><small>일본 시간 기준</small></div>";
  }
  let total = R.live.reduce((n, l) => n + len(l), 0),
    stats = pub
      ? [
          ["근무일", R.live.length + "일"],
          ["근무시간", hours(total) + "h"],
          [
            "예상 급여(세전)",
            "¥" + Math.round((total * 1250) / 60).toLocaleString(),
          ],
        ]
      : R.open
        ? [
            ["선택한 날짜", new Set(draft.slots.map((x) => x.d)).size + "일"],
            ["선택한 시간대", draft.slots.length + "개"],
          ]
        : [];
  const statsBox =
    '<div class="stats">' +
    stats
      .map(
        ([l, v]) =>
          "<div><small>" + l + "</small><strong>" + v + "</strong></div>",
      )
      .join("") +
    "</div>";
  if (pub) h += statsBox;
  let cal = grid((d) => {
    let a = choices(d),
      content = pub
        ? R.live
            .filter((l) => l.d === d)
            .map((l) =>
              tag(
                l.s,
                names[slots.indexOf(l.s)] +
                  "<br>" +
                  l.a.slice(0, 5) +
                  "<br>–" +
                  l.b.slice(0, 5),
              ),
            )
            .join("")
        : slots.filter(s=>a.includes(s))
              .map((s) =>
                tag(s, baseTimes[s].map((x) => x.slice(0, 2)).join("–")),
              )
              .join("") || (can ? "<center>＋</center>" : "");
    let t = "<b>" + d + "</b>" + content;
    return can
      ? btn(
          t,
          "chooseDay(" + d + ")",
          "cell " + (batch && pick.has(d) ? "picked" : ""),
        )
      : '<div class="cell">' + t + "</div>";
  });
  h += box(
    row(
      pub || R.open || draft.slots.length ? legend() : "",
      can
        ? btn(
            batch ? "닫기" : "＋ 일괄 선택",
            "batch=!batch;pick.clear();types=new Set();staff()",
            "soft",
          )
        : "",
    ) +
      (batch ? batchUI() : "") +
      cal +
      (can && undo
        ? btn(
            "일괄 적용 되돌리기",
            "draft.slots=undo;undo=null;dirty=true;staff()",
            "link",
          )
        : ""),
  );
  if (pub) {
    const submitted = R.avail.filter(x=>x.id===R.id);
    h += box('<details class="myRequest"><summary>내 신청 시프트</summary>'+
      '<p>신청 내역입니다. 근무할 때는 <b>위의 확정 시프트</b>를 확인해 주세요.</p>'+
      (submitted.length ? legend()+grid(d=>'<div class="cell"><b>'+d+'</b>'+
        slots.filter(s=>submitted.some(x=>x.d===d && x.s===s))
          .map(s=>tag(s,baseTimes[s].map(x=>x.slice(0,2)).join("–"))).join("")+'</div>')
      : '<p>이달에 제출한 신청 내역이 없습니다.</p>')+'</details>');
  }
  if (!pub && R.open) h += statsBox;
  if (can)
    h +=
      box(
        '<h3>희망 근무 조건</h3><label>희망 주간 근무 일수<select onchange="draft.weekly=this.value;dirty=true">' +
          ["협의 가능", ...seq(5).map((i) => "주 " + (i + 1) + "일")]
            .map(
              (x) =>
                "<option " +
                (x === draft.weekly ? "selected" : "") +
                ">" +
                x +
                "</option>",
            )
            .join("") +
          '</select></label><label>기타 요청사항<textarea class="requestsText" rows="3" maxlength="1500" oninput="draft.notes=this.value;dirty=true">' +
          safe(draft.notes) +
          "</textarea></label>",
      ) +
      '<p class="tip"><b>저장</b>　근무 가능 일정과 희망 조건 저장</p><p class="tip"><b>시프트 제출</b>　관리자에게 제출 · 마감 전까지 수정 가능</p><p class="resendTip">수정 후에는 반드시 <b>저장</b>을 누른 뒤 <b>시프트 제출</b>까지 눌러 주세요.</p><div class="actions">' +
      btn("저장", `await send('save')`, "secondary") +
      btn("시프트 제출", "confirmShift()", "primary") +
      "</div>";
  else if (R.open)
    h +=
      box(
        "<b>시프트 제출 완료</b> · " +
          safe(draft.weekly) +
          '<p class="requestsText">' +
          safe(draft.notes) +
          "</p>",
      ) + btn("수정하기", "edit=true;staff()", "full");
  h += btn("비밀번호 변경","passwordDialog()","passwordArea full");
  $("app").innerHTML = '<div class="staff">' + h + "</div>";
}
async function today() {
  if (dirty && !confirm("저장하지 않은 변경사항을 닫을까요?")) return;
  M = now().slice(0, 7);
  D = +now().slice(8, 10);
  await load();
}
function flip(set, x) {
  set.has(x) ? set.delete(x) : set.add(x);
}
function chooseDay(d) {
  if (batch) {
    flip(pick, d);
    staff();
    return;
  }
  pop(
    "<h2>" +
      Number(M.slice(5)) +
      "월 " +
      d +
      "일</h2>" +

      slots
        .map(
          (s, i) =>
            '<label class="box row"><input type="checkbox" style="width:19px;height:19px;margin:0" value="' +
            s +
            '" ' +
            (choices(d).includes(s) ? "checked" : "") +
            ">" +
            names[i] +
            "　" +
            baseTimes[s].join("–") +
            "</label>",
        )
        .join("") +
      btn("전체 선택", "checks(true)", "selectAll full") +
      '<div class="dayActions">' + btn("선택 해제","checks(false)","clearDay")+
      row(
        btn("취소", "shut()"),
        btn("선택 완료", "applyDay(" + d + ")", "primary"),
      )+"</div>",
  );
}
function checks(v) {
  $("modal")
    .querySelectorAll("input")
    .forEach((x) => (x.checked = v));
}
function applyDay(d) {
  draft.slots = draft.slots
    .filter((x) => x.d !== d)
    .concat(
      [...$("modal").querySelectorAll("input:checked")].map((x) => ({
        d,
        s: x.value,
      })),
    );
  undo = null;
  dirty = true;
  shut();
  staff();
}
function dates(i) {
  return seq(N)
    .map((x) => x + 1)
    .filter((d) => dow(first + d - 1) === i);
}
function pickWeek(i) {
  let ds = dates(i),
    off = ds.every((d) => pick.has(d));
  ds.forEach((d) => (off ? pick.delete(d) : pick.add(d)));
  staff();
}
function batchUI() {
  return (
    '<div class="batch">날짜 선택' +
    group(
      btn(
        "전체 선택",
        "pick=new Set(seq(N).map(x=>x+1));staff()",
        pick.size === N ? "active selectDates" : "selectDates",
      ) +
        btn("직접 선택", "pick.clear();staff()", pick.size < N ? "active selectDates" : "selectDates"),
    ) +
    group(
      [..."월화수목금토일"]
        .map((w, i) =>
          btn(
            w,
            "pickWeek(" + i + ")",
            dates(i).every((d) => pick.has(d)) ? "chosen" : "",
          ),
        )
        .join(""),
    ) +
    "시간대 선택" +
    group(
      btn(
        "전체",
        "types=new Set(slots);staff()",
        types.size === 3 ? "active" : "",
      ) +
        slots
          .map((s, i) =>
            btn(
              names[i],
              "flip(types,slots[" + i + "]);staff()",
              types.has(s) ? "chosen" : "",
            ),
          )
          .join(""),
    ) +
    btn(pick.size + "일에 적용", "applyBatch()", "primary full") +
    "</div>"
  );
}
function applyBatch() {
  if (!pick.size || !types.size) throw Error("날짜와 시간대를 선택하세요.");
  undo = draft.slots;
  draft.slots = undo
    .filter((x) => !pick.has(x.d))
    .concat([...pick].flatMap((d) => [...types].map((s) => ({ d, s }))));
  dirty = true;
  batch = false;
  staff();
}
function confirmShift(){
 if(batch)throw Error("일괄 선택을 적용하거나 닫아주세요.");
 const count=new Set(draft.slots.map(x=>x.d)).size;
 pop('<div class="submitDialog"><h2>시프트를 제출할까요?</h2><p>'+monthLabel(M)+' · '+(count?count+'일 / '+draft.slots.length+'개 시간대':'근무 가능 날짜 없음')+'</p><p>확인을 누르면 관리자에게 제출됩니다.<br>마감 전까지 수정할 수 있습니다.</p><div class="actions">'+btn('취소','shut()')+btn('확인',"await send('submit')","primary")+'</div></div>');
}
async function send(op) {
  if (batch) throw Error("일괄 선택을 적용하거나 닫아주세요.");
  $("app").inert = true;
  try {
    await api(op, draft);
    if(op==="submit")shut();
    dirty = false;
    await load();
  } finally {
    $("app").inert = false;
  }
  note(op === "save" ? "저장 완료 · 시프트 제출까지 눌러 주세요." : "제출 완료");
}
$("login").onsubmit = (e) => {
  e.preventDefault();
  act(async () => {
    const loginName = $("username").value.trim();
    token = await rpc("shift_login", {
      p_name: loginName,
      p_password: $("password").value,
    });
    sessionStorage.setItem("shiftLoginName",loginName);
    $("password").value = "";
    await load();
    sessionStorage.setItem("shiftToken", token);
  });
};
window.addEventListener("beforeunload", (e) => {
  if (dirty || busy) {
    e.preventDefault();
    e.returnValue = "";
  }
});
window.addEventListener("pagehide", () => win?.close());
if (token) act(load);
setInterval(() => {
  if (
    !token ||
    !R ||
    busy ||
    dirty ||
    batch ||
    document.hidden ||
    $("modal").open ||
    document.activeElement.matches("input,textarea,select")
  )
    return;
  if (!R.admin && (!edit || !R.open || Date.parse(R.deadline) <= Date.now()))
    act(load);
  if (
    R.admin &&
    page === "shift" &&
    !document.querySelector("details[open]:not(.applicationStatus)") &&
    !$("manualName").value &&
    $("end").value === (R.deadline ? deadlineLocal(R.deadline) : "")
  )
    act(async () => {
      let latest = await api();
      if (
        latest.published !== R.published || latest.version !== R.version ||
        latest.deadline !== R.deadline ||
        JSON.stringify(latest.saved_ids) !== JSON.stringify(R.saved_ids) ||
        JSON.stringify(latest.people) !== JSON.stringify(R.people)
      ) {
        const keepOpen=document.querySelector(".applicationStatus")?.open;latest.displayName=R.displayName;R = latest;
        render();
        if(keepOpen && document.querySelector(".applicationStatus"))document.querySelector(".applicationStatus").open=true;
      }
    });
}, 60000);
