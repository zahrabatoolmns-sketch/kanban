/* STATE */
let tasks         = [];
let activeTimers  = {};
let timerEls      = {};
let draggingId    = null;
let sidebarChart  = null;
let sidebarChartType = 'time'; // 'time' | 'donut'
let panelCharts   = {};
let searchQuery   = '';
let filterPriority= 'all';
let sortMode      = 'default'; // 'default'|'priority'|'duedate'
let isLight       = false;
let editingId     = null;
let analyticsOpen = false;
let activeTab     = 'velocity';

const STORAGE_KEY      = 'flowboard_pro_v1';
const BOTTLENECK_SECS  = 300; // 5 min demo threshold

// history snapshots for velocity / CFD charts
// stored as [{ts, todo, prog, done, added}]
let snapshots = [];
const SNAP_KEY = 'flowboard_snaps_v1';

/*   HELPERS */
const uid  = () => Math.floor(Math.random()*9e6)+1e6;
const pad2 = n  => String(Math.floor(n)).padStart(2,'0');

function formatTime(secs){
  const h=Math.floor(secs/3600),m=Math.floor((secs%3600)/60),s=secs%60;
  return h>0?`${pad2(h)}h ${pad2(m)}m`:`${pad2(m)}:${pad2(s)}`;
}
function formatTimeShort(secs){
  const h=Math.floor(secs/3600),m=Math.floor((secs%3600)/60),s=secs%60;
  return h>0?`${h}h ${pad2(m)}m`:`${pad2(m)}m ${pad2(s)}s`;
}
function escHtml(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function getTask(id){return tasks.find(t=>t.id===id)}

function dueDateStatus(ds){
  if(!ds)return null;
  const today=new Date();today.setHours(0,0,0,0);
  const due=new Date(ds+'T00:00:00');
  const diff=Math.floor((due-today)/86400000);
  if(diff<0)return'overdue';if(diff<=2)return'due-soon';return'ok';
}
function formatDueDate(ds){
  if(!ds)return'';
  return new Date(ds+'T00:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
}

/* PERSISTENCE */
function saveState(){
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(tasks));
      localStorage.setItem(SNAP_KEY,JSON.stringify(snapshots));}
  catch(e){}
}
function loadState(){
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(raw)tasks=JSON.parse(raw);
    const sraw=localStorage.getItem(SNAP_KEY);
    if(sraw)snapshots=JSON.parse(sraw);
  }catch(e){tasks=[];snapshots=[]}
}

/* SNAPSHOT ENGINE (for velocity / CFD)  */
function takeSnapshot(){
  const now=Date.now();
  const last=snapshots[snapshots.length-1];
  // only snapshot max once per 30 seconds
  if(last&&(now-last.ts)<30000)return;
  snapshots.push({
    ts:   now,
    todo: tasks.filter(t=>t.status==='todo').length,
    prog: tasks.filter(t=>t.status==='in-progress').length,
    done: tasks.filter(t=>t.status==='done').length,
    total:tasks.length
  });
  // keep last 50 snaps
  if(snapshots.length>50)snapshots=snapshots.slice(-50);
  saveState();
}

/* TIMER ENGINE */
function startTimer(taskId){
  if(activeTimers[taskId])return;
  const task=getTask(taskId);
  if(!task)return;
  if(!task.cycleStart)task.cycleStart=Date.now();
  activeTimers[taskId]=setInterval(()=>{
    const t=getTask(taskId);
    if(!t){stopTimer(taskId);return;}
    t.timeSpent=(t.timeSpent||0)+1;
    const el=timerEls[taskId];
    if(el)el.querySelector('.timer-val').textContent=formatTimeShort(t.timeSpent);
    // bottleneck border
    const card=document.querySelector(`.task-card[data-id="${taskId}"]`);
    if(card){
      if(t.timeSpent>BOTTLENECK_SECS)card.classList.add('bottleneck');
      else card.classList.remove('bottleneck');
    }
    saveState();
  },1000);
}
function stopTimer(taskId){
  if(activeTimers[taskId]){clearInterval(activeTimers[taskId]);delete activeTimers[taskId];}
}

/* KPI ENGINE */
function computeKPIs(){
  const total   = tasks.length;
  const done    = tasks.filter(t=>t.status==='done');
  const active  = tasks.filter(t=>t.status!=='done');
  const overdue = tasks.filter(t=>t.status!=='done'&&dueDateStatus(t.dueDate)==='overdue');

  // Efficiency: % of done tasks completed before due date
  const doneWithDue=done.filter(t=>t.dueDate);
  let efficiency='—';
  if(doneWithDue.length>0){
    // tasks that were done and not overdue at creation
    // We approximate: if completedAt existed vs dueDate
    // Use a heuristic: tasks with dueDate that are done & due not in past at creation
    const onTime=doneWithDue.filter(t=>{
      const due=new Date(t.dueDate+'T23:59:59').getTime();
      const completedAt=t.completedAt||Date.now();
      return completedAt<=due;
    }).length;
    efficiency=Math.round((onTime/doneWithDue.length)*100)+'%';
  }

  // Throughput: tasks done per hour since board creation
  let throughput='—';
  if(done.length>0&&snapshots.length>1){
    const first=snapshots[0].ts;
    const hrs=(Date.now()-first)/3600000;
    if(hrs>0.001)throughput=(done.length/hrs).toFixed(2)+'/hr';
  }

  // Overdue ratio
  let overdueRatio='—';
  if(total>0)overdueRatio=Math.round((overdue.length/total)*100)+'%';

  // Avg cycle time (in-progress + done with timeSpent)
  const withTime=tasks.filter(t=>t.timeSpent>0);
  let avgCycle='—';
  if(withTime.length>0){
    const avg=withTime.reduce((a,t)=>a+t.timeSpent,0)/withTime.length;
    avgCycle=formatTimeShort(Math.round(avg));
  }

  document.getElementById('kpi-efficiency').textContent  = efficiency;
  document.getElementById('kpi-throughput').textContent  = throughput;
  document.getElementById('kpi-overdue').textContent     = overdueRatio;
  document.getElementById('kpi-avgcycle').textContent    = avgCycle;
}

/* STATS & PROGRESS */
function updateStats(){
  const total=tasks.length;
  const todo=tasks.filter(t=>t.status==='todo').length;
  const prog=tasks.filter(t=>t.status==='in-progress').length;
  const done=tasks.filter(t=>t.status==='done').length;
  const pct=total?Math.round((done/total)*100):0;
  document.getElementById('stat-total').textContent=total;
  document.getElementById('stat-todo').textContent=todo;
  document.getElementById('stat-prog').textContent=prog;
  document.getElementById('stat-done-count').textContent=done;
  document.getElementById('progress-pct').textContent=pct+'%';
  document.getElementById('progress-fill').style.width=pct+'%';
  computeKPIs();
}

/* SIDEBAR CHARTS */
function updateSidebarChart(){
  const empty  = document.getElementById('chart-empty');
  const canvas = document.getElementById('sidebar-chart');

  if(sidebarChart){sidebarChart.destroy();sidebarChart=null;}

  if(sidebarChartType==='time'){
    document.getElementById('sidebar-chart-title').textContent='Time per Task';
    const doneTasks=tasks.filter(t=>t.status==='done'&&t.timeSpent>0).slice(0,8);
    if(doneTasks.length===0){empty.style.display='flex';canvas.style.display='none';return;}
    empty.style.display='none';canvas.style.display='block';
    const gc=isLight?'rgba(0,0,0,.05)':'rgba(255,255,255,.03)';
    const tc=isLight?'#94A3B8':'#344B5E';
    const lc=isLight?'#475569':'#7A9BB5';
    sidebarChart=new Chart(canvas,{
      type:'bar',
      data:{
        labels:doneTasks.map(t=>t.title.length>13?t.title.slice(0,11)+'…':t.title),
        datasets:[{data:doneTasks.map(t=>+(t.timeSpent/60).toFixed(2)),backgroundColor:'rgba(20,184,166,.2)',borderColor:'#14B8A6',borderWidth:1.5,borderRadius:4,borderSkipped:false}]
      },
      options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:8,callbacks:{label:ctx=>` ${ctx.parsed.x.toFixed(2)} min`}}},scales:{x:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:8},maxTicksLimit:4},border:{display:false}},y:{grid:{display:false},ticks:{color:lc,font:{family:"'Syne',sans-serif",size:9.5}},border:{display:false}}}}
    });
  } else {
    // donut priority
    document.getElementById('sidebar-chart-title').textContent='Priority Distribution';
    const h=tasks.filter(t=>t.priority==='High').length;
    const m=tasks.filter(t=>t.priority==='Medium').length;
    const l=tasks.filter(t=>t.priority==='Low').length;
    if(tasks.length===0){empty.style.display='flex';canvas.style.display='none';return;}
    empty.style.display='none';canvas.style.display='block';
    sidebarChart=new Chart(canvas,{
      type:'doughnut',
      data:{
        labels:['High','Medium','Low'],
        datasets:[{data:[h,m,l],backgroundColor:['rgba(224,82,82,.75)','rgba(245,158,11,.75)','rgba(52,211,153,.75)'],borderColor:['#E05252','#F59E0B','#34D399'],borderWidth:1.5,hoverOffset:4}]
      },
      options:{responsive:true,maintainAspectRatio:false,cutout:'65%',plugins:{legend:{position:'bottom',labels:{color:isLight?'#475569':'#7A9BB5',font:{family:"'Syne',sans-serif",size:9.5},padding:10,boxWidth:10}},tooltip:{backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:8}}}
    });
  }
}

/* ANALYTICS PANEL */
function openPanel(){
  analyticsOpen=true;
  document.getElementById('analytics-panel').classList.add('open');
  document.getElementById('btn-analytics').classList.add('active');
  renderPanelTab(activeTab);
}
function closePanel(){
  analyticsOpen=false;
  document.getElementById('analytics-panel').classList.remove('open');
  document.getElementById('btn-analytics').classList.remove('active');
  Object.values(panelCharts).forEach(c=>{try{c.destroy()}catch(e){}});
  panelCharts={};
}

function renderPanelTab(tab){
  activeTab=tab;
  document.querySelectorAll('.panel-tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===tab));
  const body=document.getElementById('panel-body');
  Object.values(panelCharts).forEach(c=>{try{c.destroy()}catch(e){}});
  panelCharts={};

  const gc=isLight?'rgba(0,0,0,.06)':'rgba(255,255,255,.04)';
  const tc=isLight?'#94A3B8':'#344B5E';
  const lc=isLight?'#475569':'#7A9BB5';

  if(tab==='velocity'){
    // Build weekly labels (last 7 days)
    const days=[];
    for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);days.push(d);}
    const dayLabels=days.map(d=>d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}));

    // Count added / completed per day from tasks
    const added=new Array(7).fill(0);
    const completed=new Array(7).fill(0);
    tasks.forEach(t=>{
      const ci=days.findIndex(d=>{
        const tc2=new Date(t.createdAt);
        return tc2.toDateString()===d.toDateString();
      });
      if(ci>=0)added[ci]++;
      if(t.status==='done'&&t.completedAt){
        const di=days.findIndex(d=>new Date(t.completedAt).toDateString()===d.toDateString());
        if(di>=0)completed[di]++;
      }
    });
    // cumulative burnup
    let cumAdded=0,cumDone=0;
    const cumAddedArr=[],cumDoneArr=[];
    for(let i=0;i<7;i++){cumAdded+=added[i];cumDone+=completed[i];cumAddedArr.push(cumAdded);cumDoneArr.push(cumDone);}

    body.innerHTML=`
      <div class="chart-card">
        <div class="chart-card-title">Velocity — Tasks Completed vs. Added (Weekly)</div>
        <div class="chart-card-canvas"><canvas id="pc-velocity"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card-title">Burnup Chart — Cumulative Progress</div>
        <div class="chart-card-canvas"><canvas id="pc-burnup"></canvas></div>
      </div>
    `;

    panelCharts.velocity=new Chart(document.getElementById('pc-velocity'),{
      type:'line',
      data:{
        labels:dayLabels,
        datasets:[
          {label:'Tasks Added',data:added,borderColor:'#C0392B',backgroundColor:'rgba(192,57,43,.1)',tension:.4,pointBackgroundColor:'#C0392B',pointRadius:4,borderWidth:2},
          {label:'Completed',data:completed,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,.1)',tension:.4,pointBackgroundColor:'#10B981',pointRadius:4,borderWidth:2}
        ]
      },
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:lc,font:{family:"'Syne',sans-serif",size:10},boxWidth:12}},tooltip:{backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:10}},scales:{x:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9}},border:{display:false}},y:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9},stepSize:1},border:{display:false},min:0}}}
    });

    panelCharts.burnup=new Chart(document.getElementById('pc-burnup'),{
      type:'line',
      data:{
        labels:dayLabels,
        datasets:[
          {label:'Total Added',data:cumAddedArr,borderColor:'#C0392B',backgroundColor:'rgba(192,57,43,.08)',fill:true,tension:.4,borderWidth:2,pointRadius:3},
          {label:'Total Done',data:cumDoneArr,borderColor:'#14B8A6',backgroundColor:'rgba(20,184,166,.12)',fill:true,tension:.4,borderWidth:2,pointRadius:3}
        ]
      },
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:lc,font:{family:"'Syne',sans-serif",size:10},boxWidth:12}},tooltip:{backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:10}},scales:{x:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9}},border:{display:false}},y:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9},stepSize:1},border:{display:false},min:0}}}
    });

  } else if(tab==='cfd'){
    // Cumulative flow diagram from snapshots
    const snaps = snapshots.length>=2 ? snapshots.slice(-20) : generateDemoSnaps();
    const labels=snaps.map(s=>new Date(s.ts).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}));
    body.innerHTML=`
      <div class="chart-card" style="flex:1">
        <div class="chart-card-title">Cumulative Flow Diagram — Pipeline Distribution Over Time</div>
        <div class="chart-card-canvas" style="height:300px"><canvas id="pc-cfd"></canvas></div>
      </div>
      <div style="font-size:11px;color:var(--text-muted);line-height:1.6;padding:2px 4px">
        <strong style="color:var(--text-secondary)">Reading the CFD:</strong> Widening bands indicate accumulating work in that phase. A bulging "In Progress" band signals a process bottleneck. Ideal flow shows evenly shrinking "To Do" and growing "Done" with a thin, stable "In Progress" band.
      </div>
    `;
    panelCharts.cfd=new Chart(document.getElementById('pc-cfd'),{
      type:'line',
      data:{
        labels,
        datasets:[
          {label:'Done',data:snaps.map(s=>s.done),backgroundColor:'rgba(16,185,129,.45)',borderColor:'#10B981',fill:true,tension:.35,borderWidth:1.5,pointRadius:2},
          {label:'In Progress',data:snaps.map(s=>s.prog),backgroundColor:'rgba(20,184,166,.35)',borderColor:'#14B8A6',fill:true,tension:.35,borderWidth:1.5,pointRadius:2},
          {label:'To Do',data:snaps.map(s=>s.todo),backgroundColor:'rgba(245,158,11,.25)',borderColor:'#F59E0B',fill:true,tension:.35,borderWidth:1.5,pointRadius:2}
        ]
      },
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:lc,font:{family:"'Syne',sans-serif",size:10},boxWidth:12}},tooltip:{mode:'index',intersect:false,backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:10}},scales:{x:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9},maxTicksLimit:8},border:{display:false}},y:{grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9},stepSize:1},border:{display:false},stacked:true,min:0}}}
    });

  } else if(tab==='priority'){
    const h=tasks.filter(t=>t.priority==='High').length;
    const m=tasks.filter(t=>t.priority==='Medium').length;
    const l=tasks.filter(t=>t.priority==='Low').length;
    // by status breakdown
    const statuses=['todo','in-progress','done'];
    const statusLabels=['To Do','In Progress','Done'];
    const hByStatus=statuses.map(s=>tasks.filter(t=>t.priority==='High'&&t.status===s).length);
    const mByStatus=statuses.map(s=>tasks.filter(t=>t.priority==='Medium'&&t.status===s).length);
    const lByStatus=statuses.map(s=>tasks.filter(t=>t.priority==='Low'&&t.status===s).length);

    body.innerHTML=`
      <div class="chart-card">
        <div class="chart-card-title">Priority Distribution — Work Volume by Priority Layer</div>
        <div class="chart-card-canvas" style="height:220px"><canvas id="pc-donut"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card-title">Priority × Status Matrix — Stacked View</div>
        <div class="chart-card-canvas"><canvas id="pc-pstatus"></canvas></div>
      </div>
    `;
    panelCharts.donut=new Chart(document.getElementById('pc-donut'),{
      type:'doughnut',
      data:{labels:['High','Medium','Low'],datasets:[{data:[h,m,l],backgroundColor:['rgba(224,82,82,.8)','rgba(245,158,11,.8)','rgba(52,211,153,.8)'],borderColor:['#E05252','#F59E0B','#34D399'],borderWidth:2,hoverOffset:6}]},
      options:{responsive:true,maintainAspectRatio:false,cutout:'60%',plugins:{legend:{position:'right',labels:{color:lc,font:{family:"'Syne',sans-serif",size:11},padding:12,boxWidth:12}},tooltip:{backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:10}}}
    });
    panelCharts.pstatus=new Chart(document.getElementById('pc-pstatus'),{
      type:'bar',
      data:{labels:statusLabels,datasets:[
        {label:'High',data:hByStatus,backgroundColor:'rgba(224,82,82,.7)',borderColor:'#E05252',borderWidth:1,borderRadius:3},
        {label:'Medium',data:mByStatus,backgroundColor:'rgba(245,158,11,.7)',borderColor:'#F59E0B',borderWidth:1,borderRadius:3},
        {label:'Low',data:lByStatus,backgroundColor:'rgba(52,211,153,.7)',borderColor:'#34D399',borderWidth:1,borderRadius:3}
      ]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:lc,font:{family:"'Syne',sans-serif",size:10},boxWidth:10}},tooltip:{backgroundColor:'#0D1117',titleColor:'#E2EAF0',bodyColor:'#7A9BB5',borderColor:'#1A2C3D',borderWidth:1,padding:10}},scales:{x:{stacked:true,grid:{display:false},ticks:{color:lc,font:{family:"'Syne',sans-serif",size:10}},border:{display:false}},y:{stacked:true,grid:{color:gc},ticks:{color:tc,font:{family:"'DM Mono',monospace",size:9},stepSize:1},border:{display:false},min:0}}}
    });
  }
}

function generateDemoSnaps(){
  // Generate plausible demo CFD data when not enough real snaps exist
  const snaps=[];
  const now=Date.now();
  const todo=tasks.filter(t=>t.status==='todo').length;
  const prog=tasks.filter(t=>t.status==='in-progress').length;
  const done=tasks.filter(t=>t.status==='done').length;
  for(let i=9;i>=0;i--){
    snaps.push({
      ts:now-(i*60000),
      todo: Math.max(0,todo+Math.round((Math.random()-.3)*1)),
      prog: Math.max(0,prog+Math.round((Math.random()-.4)*1)),
      done: Math.max(0,done-Math.round(Math.random()*i*.3))
    });
  }
  snaps.push({ts:now,todo,prog,done});
  return snaps;
}

/* CSV EXPORT  */
function exportCSV(){
  const headers=['ID','Title','Description','Priority','Status','Due Date','Time Spent (sec)','Cycle Time (sec)','Lead Time (sec)','Created At','Completed At','Bottleneck'];
  const rows=tasks.map(t=>{
    const leadTime=t.completedAt?(Math.round((t.completedAt-t.createdAt)/1000)):'';
    const cycleTime=t.timeSpent||0;
    const bottleneck=t.status==='in-progress'&&cycleTime>BOTTLENECK_SECS?'YES':'NO';
    return [
      t.id,
      `"${(t.title||'').replace(/"/g,'""')}"`,
      `"${(t.description||'').replace(/"/g,'""')}"`,
      t.priority,
      t.status,
      t.dueDate||'',
      t.timeSpent||0,
      cycleTime,
      leadTime,
      t.createdAt?new Date(t.createdAt).toISOString():'',
      t.completedAt?new Date(t.completedAt).toISOString():'',
      bottleneck
    ];
  });
  const csv=[headers,...rows].map(r=>r.join(',')).join('\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download='flowboard_transaction_log.csv';
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Transaction log exported','done');
}

/* CARD BUILDER */
function buildCard(task){
  const card=document.createElement('div');
  card.className=`task-card status-${task.status}`;
  card.setAttribute('draggable','true');
  card.dataset.id=task.id;

  // bottleneck
  if(task.status==='in-progress'&&(task.timeSpent||0)>BOTTLENECK_SECS)card.classList.add('bottleneck');

  // cycle time chip
  let timerHtml='';
  if(task.status==='in-progress'){
    timerHtml=`<div class="timer-chip running" id="timer-${task.id}"><div class="timer-dot running"></div><span class="timer-val">${formatTimeShort(task.timeSpent||0)}</span></div>`;
  }else if(task.status==='done'&&task.timeSpent>0){
    timerHtml=`<div class="timer-chip done-time"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg><span class="timer-val">${formatTimeShort(task.timeSpent)}</span></div>`;
  }else if(task.timeSpent>0){
    timerHtml=`<div class="timer-chip"><div class="timer-dot"></div><span class="timer-val">${formatTimeShort(task.timeSpent)}</span></div>`;
  }else{
    timerHtml=`<div class="timer-chip"><div class="timer-dot"></div><span class="timer-val">00:00</span></div>`;
  }

  // due chip
  let dueHtml='';
  if(task.dueDate&&task.status!=='done'){
    const ds=dueDateStatus(task.dueDate);
    dueHtml=`<span class="due-chip ${ds==='overdue'?'overdue':ds==='due-soon'?'due-soon':''}">
      <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
      ${formatDueDate(task.dueDate)}
    </span>`;
  }

  // cycle/lead time rows (only for in-progress or done)
  let timesHtml='';
  if(task.status==='in-progress'||(task.status==='done'&&task.timeSpent>0)){
    const cycleSecs=task.timeSpent||0;
    const leadSecs=task.completedAt?Math.round((task.completedAt-task.createdAt)/1000):Math.round((Date.now()-task.createdAt)/1000);
    timesHtml=`<div class="card-times">
      <div class="time-row"><span class="time-row-label">Cycle</span><span class="time-row-val ${task.status==='in-progress'?'running':''}">${formatTimeShort(cycleSecs)}</span></div>
      <div class="time-row"><span class="time-row-label">Lead</span><span class="time-row-val">${formatTimeShort(leadSecs)}</span></div>
    </div>`;
  }

  card.innerHTML=`
    <div class="card-top">
      <div class="card-title">${escHtml(task.title)}</div>
      <div class="card-actions">
        <button class="card-action-btn edit" data-id="${task.id}" title="Edit" aria-label="Edit task">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="card-action-btn delete" data-id="${task.id}" title="Delete" aria-label="Delete task">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
        </button>
      </div>
    </div>
    ${task.description?`<div class="card-desc">${escHtml(task.description)}</div>`:''}
    ${timesHtml}
    <div class="card-footer">
      <span class="priority-pill ${task.priority}">${task.priority}</span>
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${dueHtml}${timerHtml}</div>
    </div>
  `;

  if(task.status==='in-progress')timerEls[task.id]=card.querySelector(`#timer-${task.id}`);

  card.addEventListener('dragstart',onDragStart);
  card.addEventListener('dragend',onDragEnd);
  card.querySelector('.card-action-btn.edit').addEventListener('click',e=>{e.stopPropagation();openModal(task.id)});
  card.querySelector('.card-action-btn.delete').addEventListener('click',e=>{e.stopPropagation();deleteTask(task.id)});
  return card;
}

/* SORT */
function sortTasks(arr){
  if(sortMode==='priority'){
    const order={High:0,Medium:1,Low:2};
    return [...arr].sort((a,b)=>(order[a.priority]??3)-(order[b.priority]??3));
  }
  if(sortMode==='duedate'){
    return [...arr].sort((a,b)=>{
      if(!a.dueDate&&!b.dueDate)return 0;
      if(!a.dueDate)return 1;if(!b.dueDate)return -1;
      return new Date(a.dueDate)-new Date(b.dueDate);
    });
  }
  return arr;
}

/* RENDER */
function render(){
  const cols={todo:[],  'in-progress':[], done:[]};
  tasks.forEach(task=>{
    const matchSearch   = !searchQuery||task.title.toLowerCase().includes(searchQuery.toLowerCase())||task.description?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchPriority = filterPriority==='all'||task.priority===filterPriority;
    if(matchSearch&&matchPriority)cols[task.status]?.push(task);
  });

  ['todo','in-progress','done'].forEach(status=>{
    const body  = document.getElementById(`body-${status}`);
    const count = document.getElementById(`count-${status}`);
    const ph    = body.querySelector('.col-drop-placeholder');
    const colTasks = sortTasks(cols[status]);

    body.querySelectorAll('.task-card,.col-empty-state').forEach(el=>el.remove());
    count.textContent=colTasks.length;

    if(colTasks.length===0){
      const e=document.createElement('div');e.className='col-empty-state';
      e.innerHTML=`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="9" y1="7" x2="15" y2="7"/><line x1="9" y1="11" x2="15" y2="11"/><line x1="9" y1="15" x2="12" y2="15"/></svg><span>No tasks</span>`;
      body.insertBefore(e,ph);
    }else{
      colTasks.forEach(task=>{
        const card=buildCard(task);
        body.insertBefore(card,ph);
        if(task.status==='in-progress'&&!activeTimers[task.id])startTimer(task.id);
      });
    }
  });

  tasks.forEach(task=>{if(task.status!=='in-progress')stopTimer(task.id)});
  updateStats();
  updateSidebarChart();
  takeSnapshot();
  if(analyticsOpen)renderPanelTab(activeTab);
}

/* DRAG & DROP  */
function onDragStart(e){
  draggingId=parseInt(e.currentTarget.dataset.id,10);
  e.currentTarget.classList.add('dragging');
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',String(draggingId));
}
function onDragEnd(e){
  e.currentTarget.classList.remove('dragging');
  draggingId=null;
  document.querySelectorAll('.kanban-col').forEach(c=>c.classList.remove('drag-over'));
}
function initColDnD(col){
  col.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move';col.classList.add('drag-over')});
  col.addEventListener('dragleave',e=>{if(!col.contains(e.relatedTarget))col.classList.remove('drag-over')});
  col.addEventListener('drop',e=>{
    e.preventDefault();col.classList.remove('drag-over');
    const id=parseInt(e.dataTransfer.getData('text/plain'),10);
    const newStatus=col.dataset.status;
    const task=getTask(id);
    if(!task||task.status===newStatus)return;
    const old=task.status;
    if(old==='in-progress')stopTimer(id);
    if(newStatus==='in-progress'){task.cycleStart=Date.now();startTimer(id);}
    if(newStatus==='done'){stopTimer(id);task.completedAt=Date.now();}
    task.status=newStatus;
    saveState();render();
    const labels={todo:'To Do','in-progress':'In Progress',done:'Done'};
    showToast(newStatus==='done'?`✓ Done in ${formatTimeShort(task.timeSpent)}` : `Moved to ${labels[newStatus]}`,newStatus);
  });
}

/* ADD / EDIT / DELETE */
function addTask(title,description,priority,dueDate){
  tasks.unshift({id:uid(),title:title.trim(),description:description.trim(),priority,dueDate:dueDate||null,status:'todo',timeSpent:0,createdAt:Date.now(),completedAt:null,cycleStart:null});
  saveState();render();
}
function updateTask(id,title,description,priority,dueDate){
  const task=getTask(id);if(!task)return;
  task.title=title.trim();task.description=description.trim();task.priority=priority;task.dueDate=dueDate||null;
  saveState();render();
}
function deleteTask(id){
  stopTimer(id);delete timerEls[id];
  tasks=tasks.filter(t=>t.id!==id);
  saveState();render();showToast('Task removed','delete');
}

/* MODAL */
function openModal(taskId=null){
  editingId=taskId;
  const overlay=document.getElementById('modal-overlay');
  const titleEl=document.getElementById('modal-title');
  const submitEl=document.getElementById('modal-submit');
  const titleInp=document.getElementById('task-title');
  const descInp=document.getElementById('task-desc');
  const dueInp=document.getElementById('task-due');
  if(taskId){
    const task=getTask(taskId);
    titleEl.textContent='Edit Task';submitEl.textContent='Save Changes';
    titleInp.value=task.title;descInp.value=task.description||'';dueInp.value=task.dueDate||'';
    document.querySelector(`input[name="priority"][value="${task.priority}"]`).checked=true;
  }else{
    titleEl.textContent='New Task';submitEl.textContent='Create Task';
    titleInp.value='';descInp.value='';dueInp.value='';
    document.getElementById('p-medium').checked=true;
  }
  overlay.classList.add('open');setTimeout(()=>titleInp.focus(),60);
}
function closeModal(){document.getElementById('modal-overlay').classList.remove('open');editingId=null;}

/* TOAST */
let toastTimer;
function showToast(msg,type){
  const el=document.getElementById('toast');
  const icons={
    done:`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`,
    'in-progress':`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#14B8A6" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
    delete:`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#E05252" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`,
    edit:`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#14B8A6" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
    default:`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`
  };
  el.innerHTML=(icons[type]||icons.default)+`<span>${msg}</span>`;
  el.classList.add('show');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>el.classList.remove('show'),2800);
}

/* THEME */
function toggleTheme(){
  isLight=!isLight;
  document.body.classList.toggle('light',isLight);
  document.getElementById('theme-label').textContent=isLight?'Dark':'Light';
  const icon=document.getElementById('theme-icon');
  icon.innerHTML=isLight
    ?'<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
    :'<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  updateSidebarChart();
  if(analyticsOpen)renderPanelTab(activeTab);
  localStorage.setItem('flowboard_theme',isLight?'light':'dark');
}

/* SEED DATA */
function seedDemoData(){
  const today=new Date();
  const ds=(offset)=>{const d=new Date(today);d.setDate(d.getDate()+offset);return d.toISOString().split('T')[0]};
  const ago=(hrs)=>Date.now()-hrs*3600000;
  tasks=[
    {id:uid(),title:'Design system tokens',      description:'Define spacing, colors, and typography variables.',      priority:'High',   status:'todo',        timeSpent:0,   dueDate:ds(3),  createdAt:ago(48), completedAt:null,cycleStart:null},
    {id:uid(),title:'API rate limit handling',   description:'Implement retry logic and backoff strategy.',            priority:'High',   status:'todo',        timeSpent:0,   dueDate:ds(-1), createdAt:ago(24), completedAt:null,cycleStart:null},
    {id:uid(),title:'Onboarding flow redesign',  description:'Revamp the 4-step user onboarding experience.',          priority:'Medium', status:'in-progress', timeSpent:1420,dueDate:ds(1),  createdAt:ago(36), completedAt:null,cycleStart:ago(2)},
    {id:uid(),title:'Fix mobile nav breakpoint', description:'Hamburger menu breaks below 375px viewport.',            priority:'High',   status:'in-progress', timeSpent:620, dueDate:ds(0),  createdAt:ago(12), completedAt:null,cycleStart:ago(1)},
    {id:uid(),title:'Update dependencies',       description:'Audit and update all outdated npm packages.',            priority:'Low',    status:'done',        timeSpent:1980,dueDate:null,   createdAt:ago(72), completedAt:ago(24)-5000,cycleStart:null},
    {id:uid(),title:'Write unit tests',          description:'Cover auth module with 90%+ test coverage.',             priority:'Medium', status:'done',        timeSpent:3200,dueDate:ds(-3), createdAt:ago(96), completedAt:ago(48),cycleStart:null},
    {id:uid(),title:'SEO meta tags audit',       description:'Add og:title and og:description to all pages.',          priority:'Low',    status:'done',        timeSpent:1100,dueDate:null,   createdAt:ago(120),completedAt:ago(72),cycleStart:null},
  ];
  saveState();
}

/* INIT */
function init(){
  loadState();
  if(tasks.length===0)seedDemoData();

  const savedTheme=localStorage.getItem('flowboard_theme');
  if(savedTheme==='light')toggleTheme();

  document.querySelectorAll('.kanban-col').forEach(initColDnD);

  // Add task
  document.getElementById('btn-add-task').addEventListener('click',()=>openModal());

  // Modal
  document.getElementById('modal-close').addEventListener('click',closeModal);
  document.getElementById('modal-cancel').addEventListener('click',closeModal);
  document.getElementById('modal-overlay').addEventListener('click',e=>{if(e.target===document.getElementById('modal-overlay'))closeModal()});
  document.getElementById('modal-submit').addEventListener('click',()=>{
    const title=document.getElementById('task-title').value.trim();
    const desc=document.getElementById('task-desc').value;
    const due=document.getElementById('task-due').value;
    const priority=document.querySelector('input[name="priority"]:checked')?.value||'Medium';
    if(!title){const inp=document.getElementById('task-title');inp.focus();inp.style.borderColor='#E05252';setTimeout(()=>inp.style.borderColor='',1500);return;}
    if(editingId){updateTask(editingId,title,desc,priority,due);showToast('Task updated','edit');}
    else{addTask(title,desc,priority,due);showToast('Task added to To Do','todo');}
    closeModal();
  });
  document.getElementById('task-title').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('modal-submit').click()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();if(analyticsOpen)closePanel();}});

  // Theme
  document.getElementById('theme-toggle').addEventListener('click',toggleTheme);

  // Mobile sidebar toggle
  const sidebarEl=document.getElementById('sidebar');
  const backdropEl=document.getElementById('sidebar-backdrop');
  function openSidebar(){sidebarEl.classList.add('open');backdropEl.classList.add('show');}
  function closeSidebar(){sidebarEl.classList.remove('open');backdropEl.classList.remove('show');}
  document.getElementById('btn-sidebar-toggle').addEventListener('click',()=>{
    sidebarEl.classList.contains('open')?closeSidebar():openSidebar();
  });
  backdropEl.addEventListener('click',closeSidebar);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar();});

  // Search
  document.getElementById('search-input').addEventListener('input',e=>{searchQuery=e.target.value;render()});

  // Priority filters
  document.querySelectorAll('.filter-pill').forEach(pill=>{
    pill.addEventListener('click',()=>{
      document.querySelectorAll('.filter-pill').forEach(p=>p.classList.remove('active'));
      pill.classList.add('active');filterPriority=pill.dataset.filter;render();
    });
  });

  // Sort pills
  document.querySelectorAll('.sort-pill').forEach(pill=>{
    pill.addEventListener('click',()=>{
      document.querySelectorAll('.sort-pill').forEach(p=>p.classList.remove('active'));
      pill.classList.add('active');sortMode=pill.dataset.sort;render();
    });
  });

  // Sidebar chart tabs
  document.querySelectorAll('.chart-tab').forEach(tab=>{
    tab.addEventListener('click',()=>{
      document.querySelectorAll('.chart-tab').forEach(t=>t.classList.remove('active'));
      tab.classList.add('active');sidebarChartType=tab.dataset.chart;updateSidebarChart();
    });
  });

  // Analytics panel
  document.getElementById('btn-analytics').addEventListener('click',()=>{
    if(analyticsOpen)closePanel();else openPanel();
  });
  document.getElementById('panel-close').addEventListener('click',closePanel);
  document.querySelectorAll('.panel-tab').forEach(tab=>{
    tab.addEventListener('click',()=>renderPanelTab(tab.dataset.tab));
  });

  // Export
  document.getElementById('btn-export').addEventListener('click',exportCSV);

  render();
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
else init();