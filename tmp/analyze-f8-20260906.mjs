import { readFileSync, writeFileSync } from 'node:fs';
const ids = ['144db56999804677', 'a6f381ae2aa74262', 'eec18e0c2876419b'];
const mean = a => a.length ? a.reduce((s,x)=>s+x,0)/a.length : 0;
const percentile = (a,q) => [...a].sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*q)-1)] ?? 0;
const round = x => Math.round(x*100)/100;
const reports = ids.map(id => {
  const capture = JSON.parse(readFileSync(`tmp/editor-f8-perf_${id}.json`, 'utf8')).capture;
  const p = capture.payload, f = p.frames, e = p.events;
  const tasks = e.filter(e=>e.type==='browser-long-task');
  const gpu = e.filter(e=>e.type==='gpu-render' && e.phase==='elapsed');
  const input = e.filter(e=>e.type==='browser-input-event');
  const context = e.filter(e=>e.type==='capture-context');
  const taskRows = tasks.map(t=>{
    const start=t.detail.startTimeMs, end=start+t.durationMs;
    const frames=f.filter(f=>f.timing.callbackStartedAtMs<end && f.timing.callbackStartedAtMs+f.phases.cpuTotalMs>start);
    const measuredEvents=e.filter(e=>e.type!=='browser-long-task' && e.type!=='browser-input-event' && e.type!=='gpu-render' && e.durationMs>0 && e.atMs>start && e.atMs-e.durationMs<end);
    return {start, duration:t.durationMs, cpuInTask:round(frames.reduce((s,f)=>s+Math.max(0,Math.min(end,f.timing.callbackStartedAtMs+f.phases.cpuTotalMs)-Math.max(start,f.timing.callbackStartedAtMs)),0)),
      measured:measuredEvents.map(e=>`${e.type}:${e.phase}:${round(e.durationMs)}`)};
  });
  return {id:capture.captureId, receivedAt:capture.receivedAt, fps:p.summary.averageFps, frames:f.length,
    frameP95:p.summary.p95FrameMs, maxFrame:p.summary.maxFrameMs, phases:p.summary.phaseAverageMs,
    tools:[...new Set(f.map(f=>f.worldEdit?.active?f.worldEdit.tool:'inactive'))],
    firstWorld:f[0].world, lastWorld:f.at(-1).world,
    draws:{mean:round(mean(f.map(f=>f.renderer.drawCalls))),max:Math.max(...f.map(f=>f.renderer.drawCalls))},
    gpu:{samples:gpu.length,mean:round(mean(gpu.map(e=>e.durationMs))),p95:round(percentile(gpu.map(e=>e.durationMs),.95)),max:round(Math.max(...gpu.map(e=>e.durationMs)))},
    input:{count:input.length, handlerP95:round(percentile(input.map(e=>e.detail.handlerDurationMs ?? 0),.95)),longestEvent:Math.max(...input.map(e=>e.durationMs))},
    context:context.map(e=>e.detail),
    longTasks:{count:tasks.length,total:p.summary.longTaskTotalMs, measuredFrameCpu:round(taskRows.reduce((s,t)=>s+t.cpuInTask,0)), rows:taskRows},
    phaseEvents:p.summary.eventPhaseSummary};
});
writeFileSync('tmp/editor-f8-analysis-20260906.json',JSON.stringify(reports,null,2));
console.log(JSON.stringify(reports.map(({phaseEvents,context,longTasks,...rest})=>({...rest,heap:context.map(c=>c.usedJsHeapBytes),longTasks:{...longTasks,rows:longTasks.rows.filter(t=>t.duration>350)}})),null,2));
