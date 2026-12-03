import { outreachPriorities } from "../server/outreach-priorities.js";
import { twoFactorAnalysis } from '../shared/two-factor-analysis.js';
import { participationProportion } from '../shared/participation-reliability.js';
import { programmeDiagnostics, programmeRepresentation } from '../shared/programme-diagnostics.js';
import { diagnosticFixture } from './fixtures/programme-diagnostics-state.js';
import {dataQualityReport} from '../server/data-quality.js';
import {registrationContext} from '../shared/registration-context.js';
import {CENTRES} from '../shared/centres.js';
import { participationReport } from "../server/participation.js";
import { participationPatterns } from "../server/patterns.js";
import { locationFixture } from "./fixtures/location-state.js";
import { locationDefaults } from "../server/location-model.js";
import {clientOutreach} from '../server/client-outreach.js';
import {eventTypeReport} from '../server/event-report.js';
import {summariseEngagement} from '../shared/engagement-depth.js';
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { JSDOM } from "jsdom";
import React from "react";
import { tsImport } from "tsx/esm/api";
import {
  analytics,
  defaults,
  parseRows,
  HEADERS,
  inspectImport,
} from "../server/domain.js";
import { openDb, readData, saveImport, passwordHash } from "../server/db.js";
import { operationsReport } from "../server/operations.js";
import { clientReport, CLIENT_SNAPSHOT } from "../server/client-domain.js";
registerHooks({
  load(url, context, next) {
    if (new URL(url).pathname.endsWith(".css"))
      return { format: "module", source: "export {};", shortCircuit: true };
    return next(url, context);
  },
});
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3000",
});
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "HTMLDialogElement",
  "Node",
  "MutationObserver",
  "Event",
  "MouseEvent",
])
  globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute("open", "");
};
const { render, screen, fireEvent, cleanup, waitFor, within } =
  await import("@testing-library/react");
const {Planning}=await tsImport("../src/planning-page.tsx",import.meta.url);
const {Overview,Programmes,Audience}=await tsImport("../src/dashboard-pages.tsx",import.meta.url);
const { FilterBar, App, SettingsDialog } =
  await tsImport("../src/main.tsx", import.meta.url);
const { DemographicBars, TrendChart, TimingMatrix, KpiDeck } = await tsImport(
  "../src/analytics-ui.tsx",
  import.meta.url,
);
const { OperationsPage, ActivityScreening } = await tsImport(
  "../src/operations-ui.tsx",
  import.meta.url,
);
const { DataManagement } = await tsImport(
  "../src/data-management.tsx",
  import.meta.url,
);
const { ClientEngagement } = await tsImport(
  "../src/client-ui.tsx",
  import.meta.url,
);
const { ManagementHome } = await tsImport(
  "../src/management.tsx",
  import.meta.url,
);
const { ParticipationPatterns, Ranking } = await tsImport(
  "../src/patterns-ui.tsx",
  import.meta.url,
);
const { AttendanceQuestions } = await tsImport('../src/attendance-questions-ui.tsx', import.meta.url);
const { OutreachPriorities } = await tsImport(
  "../src/outreach-priorities-ui.tsx",
  import.meta.url,
);
const { TwoFactorPanel } = await tsImport('../src/two-factor-panel.tsx', import.meta.url);
const { ProgrammeDiagnosticLabels, ProgrammeDomainMix } = await tsImport('../src/programme-diagnostic-ui.tsx', import.meta.url);
const { ProgrammeGroupDiagnostics } = await tsImport('../src/programme-group-diagnostics.tsx', import.meta.url);
const { AnalysisTrends } = await tsImport('../src/analysis-trends.tsx', import.meta.url);
const {DataCompleteness}=await tsImport('../src/data-completeness.tsx',import.meta.url);
const {RegistrationRate}=await tsImport('../src/registration-rate.tsx',import.meta.url);
const {AnalysisStamp}=await tsImport('../src/analysis-stamp.tsx',import.meta.url);
const {PlatformApp}=await tsImport('../src/platform.tsx',import.meta.url);
const {CentreImportReview}=await tsImport('../src/centre-import-review.tsx',import.meta.url);
const {api:centreApi,setCentreContext,centreUrl}=await tsImport('../src/api.ts',import.meta.url);

test('centre API keys isolate concurrent requests and discard obsolete responses; export links retain explicit context',async()=>{
 const original=globalThis.fetch,calls=[];let release;
 globalThis.fetch=async url=>{calls.push(String(url));if(String(url).includes('glow_bukit_batok'))return new Promise(r=>{release=r;});return Response.json({scope:'new centre'});};
 try{setCentreContext(CENTRES[0]);const old=centreApi('/api/dashboard');const rejected=assert.rejects(old,e=>e.name==='AbortError');setCentreContext(CENTRES[2]);const current=await centreApi('/api/dashboard');assert.equal(current.scope,'new centre');release(Response.json({scope:'old centre'}));await rejected;assert.equal(calls.length,2);assert.ok(calls[0].includes('centre=glow_bukit_batok'));assert.ok(calls[1].includes('centre=glow_nanyang'));assert.match(centreUrl('/api/export/report?from=2026-05-04'),/centre=glow_nanyang/);assert.equal(centreUrl('/api/centres/compare'),'/api/centres/compare');}finally{setCentreContext(null);globalThis.fetch=original;}
});
test('cancellable identical API reads share one request and one consumer cannot cancel another',async()=>{
 const {api}=await tsImport('../src/api.ts',import.meta.url);const original=globalThis.fetch;let release,requests=0,underlying;
 globalThis.fetch=async(_url,options)=>{requests++;underlying=options.signal;return new Promise(r=>{release=r;});};
 try{
  const first=new AbortController(),second=new AbortController();
  const a=api('/api/dashboard?view=context',{signal:first.signal});const rejected=assert.rejects(a,e=>e.name==='AbortError');
  const b=api('/api/dashboard?view=context',{signal:second.signal});first.abort();await rejected;assert.equal(requests,1);assert.equal(underlying.aborted,false);
  release(Response.json({summary:{unique:12}}));assert.equal((await b).summary.unique,12);
  let releaseRead,readSignal;
  globalThis.fetch=async(_url,options)=>options.method==='POST'?Response.json({ok:true}):new Promise(r=>{releaseRead=r;readSignal=options.signal;});
  const read=api('/api/dashboard?view=context',{signal:second.signal});
  await api('/api/clients/report',{method:'POST',body:'{}'});assert.equal(readSignal.aborted,false,'read-only analysis POST must not cancel another page read');
  releaseRead(Response.json({summary:{unique:12}}));assert.equal((await read).summary.unique,12);
 }finally{cleanup();globalThis.fetch=original;}
});

test('short-lived dashboard reuse is isolated, clone-safe and invalidated by writes, refresh and reporting context',async()=>{
 const {api,setCentreContext,setReportingMode,invalidateReadCache}=await tsImport('../src/api.ts',import.meta.url);
 const original=globalThis.fetch;let reads=0;
 globalThis.fetch=async(_url,options)=>Response.json(options?.method==='POST'?{ok:true}:{summary:{unique:++reads}});
 try{
  setCentreContext(CENTRES[0]);const first=await api('/api/dashboard?view=overview',{reuseForMs:15000});first.summary.unique=999;
  assert.equal((await api('/api/dashboard?view=overview',{reuseForMs:15000})).summary.unique,1);assert.equal(reads,1);
  await api('/api/preferences',{method:'POST',body:'{}'});assert.equal((await api('/api/dashboard?view=overview',{reuseForMs:15000})).summary.unique,2);
  invalidateReadCache();await api('/api/dashboard?view=overview',{reuseForMs:15000});assert.equal(reads,3);
  setReportingMode('exploratory');await api('/api/dashboard?view=overview',{reuseForMs:15000});assert.equal(reads,4);
  setCentreContext(CENTRES[2]);await api('/api/dashboard?view=overview',{reuseForMs:15000});assert.equal(reads,5);
  await api('/api/sppb/members/private',{reuseForMs:15000});await api('/api/sppb/members/private',{reuseForMs:15000});assert.equal(reads,7,'individual histories are never cached');
 }finally{setCentreContext(null);globalThis.fetch=original;}
});

test('global centre selector shows authorised options, resets child views, preserves dates and cannot show a stale old-centre dashboard',async()=>{
 const original=globalThis.fetch,calls=[],empty={...dashboard(),coverage:{from:null,to:null},summary:{...dashboard().summary,attendance:0}};let release;
 const oldResponse=new Promise(resolve=>{release=resolve;});
 globalThis.fetch=async(url)=>{
  const text=String(url);calls.push(text);if(text==='/api/me')return Response.json({id:1,username:'manager',role:'planner',centres:[CENTRES[0],CENTRES[2]],preferredCentre:CENTRES[0].id,canCompare:false});
  if(text==='/api/centres/preference')return Response.json({ok:true});
  if(text.startsWith('/api/preferences'))return Response.json(text.includes('glow_bukit_batok')?{draft:{filters:{from:'2026-05-04',to:'2026-11-03',programme:'old-programme'}}}:{});
  if(text.startsWith('/api/dashboard')&&text.includes('glow_bukit_batok'))return oldResponse;
  return Response.json(empty);
 };
 try{render(React.createElement(PlatformApp));await waitFor(()=>assert.ok(screen.getByLabelText('Selected centre')));assert.equal(screen.getByLabelText('Selected centre').options.length,2);fireEvent.click(screen.getByRole('button',{name:'Collapse navigation'}));assert.ok(document.querySelector('.dashboard-shell.sidebar-collapsed'));fireEvent.click(screen.getByRole('button',{name:'Expand navigation'}));assert.equal(document.querySelector('.dashboard-shell.sidebar-collapsed'),null);await waitFor(()=>assert.ok(calls.some(u=>u.includes('/api/dashboard?')&&u.includes('from=2026-05-04'))));fireEvent.change(screen.getByLabelText('Selected centre'),{target:{value:'glow_nanyang'}});assert.equal(document.querySelector('.selected-centre-name').textContent,'GLOW Nanyang');await waitFor(()=>assert.ok(screen.getByText('No programme attendance data has been imported for this centre.')));release(Response.json({...empty,programmes:[{name:'STALE OLD CENTRE'}]}));await waitFor(()=>assert.ok(calls.some(u=>u.includes('/api/dashboard?')&&u.includes('centre=glow_nanyang')&&u.includes('from=2026-05-04')&&!u.includes('old-programme'))));assert.equal(document.body.textContent.includes('STALE OLD CENTRE'),false);assert.equal(document.title,'GLOW Nanyang | Programme & Outreach Dashboard');}finally{cleanup();setCentreContext(null);globalThis.fetch=original;}
});

test('platform keeps six staff analyses, groups administration and limits viewer navigation',async()=>{
 const original=globalThis.fetch;let role='admin';const calls=[];
 globalThis.fetch=async url=>{calls.push(String(url));return Response.json(String(url)==='/api/me'?{username:'staff',role,centres:[],canCompare:false}:{rows:[]});};
 try{
  render(React.createElement(PlatformApp));
  await waitFor(()=>assert.ok(screen.getByRole('button',{name:'Data & settings'})));
  const nav=document.querySelector('.shell-sidebar nav');
  assert.deepEqual([...nav.querySelectorAll('button')].map(b=>b.textContent.trim()),['Overview','Programme Analysis','Participation Insights','Client Engagement','Participant Needs','SPPB Assessments','Data & settings']);
  fireEvent.click(screen.getByRole('button',{name:'Data & settings'}));
  await waitFor(()=>assert.ok(screen.getByLabelText('Administration workspace')));
  assert.deepEqual([...screen.getByLabelText('Administration workspace').options].map(o=>o.value),['centres']);
  await waitFor(()=>assert.ok(document.querySelector('.centre-overview-grid')));assert.ok(calls.includes('/api/centres/status'));
  cleanup();role='viewer';render(React.createElement(PlatformApp));
  await waitFor(()=>assert.ok(screen.getByRole('button',{name:'Programme Analysis'})));
  assert.deepEqual([...document.querySelector('.shell-sidebar nav').querySelectorAll('button')].map(b=>b.textContent.trim()),['Overview','Programme Analysis']);
 }finally{cleanup();globalThis.fetch=original;}
});

test('centre administration tab switches never render the previous response shape or stale comparison scope',async()=>{
 const original=globalThis.fetch;let release;
 globalThis.fetch=async url=>String(url).includes('/compare')?new Promise(r=>{release=r;}):Response.json({rows:CENTRES.map(c=>({...c,participants:0,sessions:0,attendance:0,lastImport:null,registryComplete:false})),programmes:[],attendance:0,note:'Reviewed source',users:[],grants:[],preferences:[]});
 try{const {CentreTools}=await tsImport('../src/centre-tools.tsx',import.meta.url);render(React.createElement(CentreTools,{staff:{role:'admin',canCompare:true,centres:CENTRES},onChanged:()=>{}}));await waitFor(()=>assert.equal(document.querySelectorAll('.centre-overview-grid article').length,4));fireEvent.click(screen.getByRole('tab',{name:'Historical Data Review'}));await waitFor(()=>assert.ok(screen.getByText('Historical records require reviewed centre allocation')));fireEvent.click(screen.getByRole('tab',{name:'Centre Comparisons'}));assert.equal(screen.queryByText('Historical records require reviewed centre allocation'),null);await waitFor(()=>assert.ok(release));release(Response.json({rows:[],combined:{unique:null},note:'Exact ID verification required'}));await waitFor(()=>assert.ok(screen.getByText('Authorised centre comparison')));fireEvent.change(screen.getByLabelText('Cross-centre comparison scope'),{target:{value:'glow_nanyang,seen_nanyang'}});assert.equal(screen.queryByText('Exact ID verification required'),null);}finally{cleanup();globalThis.fetch=original;}
});

test('centre import review requires provenance and applies an explicit unresolved-row centre override',async()=>{
 const original=globalThis.fetch;let sent,reviewed;const preview={id:'review',centreCounts:Object.fromEntries(CENTRES.map(c=>[c.id,0])),unclassified:1,duplicates:0,classificationReview:[{row:2,activity:'GLOW Movement',location:'',reason:'Missing centre'}],preview:[],deniedCentres:[]};
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/centres/import/review');sent=JSON.parse(options.body);return Response.json({...preview,unclassified:0});};
 try{render(React.createElement(CentreImportReview,{preview,onReviewed:p=>{reviewed=p;}}));const button=screen.getByRole('button',{name:'Apply reviewed centre to all unclassified rows'});assert.equal(button.disabled,true);fireEvent.change(screen.getByLabelText('Source evidence / override reason'),{target:{value:'Source workbook confirms the location and GLOW programme'}});fireEvent.change(screen.getByLabelText('One verified centre for all unresolved rows'),{target:{value:'glow_nanyang'}});fireEvent.click(button);await waitFor(()=>assert.ok(reviewed));assert.equal(sent.unclassifiedCentre,'glow_nanyang');assert.equal(reviewed.unclassified,0);}finally{cleanup();globalThis.fetch=original;}
});

test('centre import cards inspect every centre with pagination and discard delayed rows from another selected centre',async()=>{
 const original=globalThis.fetch;let release;
 const preview={id:'source-inspection',classificationRevision:1,rawRows:50,centreCounts:{glow_bukit_batok:25,seen_bukit_batok:25,glow_nanyang:0,seen_nanyang:0},duplicates:0,exactDuplicates:0,unclassified:0,preview:[],deniedCentres:[]};
 globalThis.fetch=async url=>{if(String(url).includes('centreId=glow_bukit_batok'))return new Promise(r=>{release=r;});return Response.json({page:1,pages:1,total:25,rows:[{row:27,activity:'Current SEEN source programme',location:'Tzu Chi SEEN @ Bukit Batok',domain:'Social',eventType:'Learning',session:'2026-11-01, 09:00 AM - 10:00 AM',status:'insert'}]});};
 try{render(React.createElement(CentreImportReview,{preview,onReviewed:()=>{}}));assert.equal(document.querySelectorAll('.centre-import-summary>section').length,4);assert.equal(screen.getByRole('button',{name:'Inspect GLOW Nanyang rows'}).disabled,true);fireEvent.click(screen.getByRole('button',{name:'Inspect GLOW Bukit Batok rows'}));await waitFor(()=>assert.ok(release));fireEvent.click(screen.getByRole('button',{name:'Inspect SEEN Bukit Batok rows'}));await waitFor(()=>assert.ok(screen.getByText('Current SEEN source programme')));release(Response.json({page:1,pages:1,total:25,rows:[{row:2,activity:'STALE GLOW SOURCE ROW',status:'insert'}]}));await new Promise(r=>setTimeout(r,0));assert.equal(document.body.textContent.includes('STALE GLOW SOURCE ROW'),false);assert.equal(screen.getByRole('table',{name:'Centre import source rows'}).querySelectorAll('tbody tr').length,1);}finally{cleanup();globalThis.fetch=original;}
});

test('data completeness opens only an audited missing-field list, paginates and reuses client review; print omits personal rows',async()=>{
 const original=globalThis.fetch,state=diagnosticFixture(),calls=[];let reviewed;
 state.registry.forEach((r,i)=>{if(i<30){const p=JSON.parse(r.details);p.age=null;r.details=JSON.stringify(p);}});
 const summary=dataQualityReport(state,{asOf:'2026-11-06'},'2026-11-06').summary;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/clients/data-quality');const input=JSON.parse(options.body);calls.push(input);return Response.json(dataQualityReport(state,input,'2026-11-06'));};
 try{const view=render(React.createElement(DataCompleteness,{user:{role:'planner'},asOf:'2026-11-06',summary,onReview:r=>{reviewed=r;},onDistance:()=>{}}));
 assert.equal(calls.length,0);assert.equal(screen.getByRole('progressbar',{name:'Clients with verified addresses'}).value,80);assert.equal(screen.getByRole('button',{name:'Open Distance analysis'}).disabled,false);
 fireEvent.click(screen.getByRole('button',{name:'Review missing age'}));await waitFor(()=>assert.ok(screen.getByRole('table',{name:'Clients missing the selected attribute'})));
 assert.equal(screen.getByRole('table',{name:'Clients missing the selected attribute'}).querySelectorAll('tbody tr').length,25);assert.equal(calls[0].missingField,'age');
 fireEvent.click(screen.getByRole('button',{name:'Next missing clients'}));await waitFor(()=>assert.equal(screen.getByRole('table',{name:'Clients missing the selected attribute'}).querySelectorAll('tbody tr').length,5));
 fireEvent.click(screen.getAllByRole('button',{name:'Review client / plan follow-up'})[0]);assert.ok(reviewed);assert.equal(screen.queryByRole('dialog',{name:'Clients with missing information'}),null);
 view.rerender(React.createElement(DataCompleteness,{user:{role:'planner'},asOf:'2026-11-06',summary,printing:true}));assert.equal(screen.queryByRole('button',{name:/Review missing/}),null);assert.equal(document.body.textContent.includes('MEMBER-'),false);
 view.rerender(React.createElement(DataCompleteness,{user:{role:'viewer'},asOf:'2026-11-06'}));assert.equal(document.body.textContent,'');
 }finally{cleanup();globalThis.fetch=original;}
});

test('registration comparison is optional, names both exclusions and prints its own denominator; update stamp never substitutes generation time',()=>{
 const value=registrationContext([{id:'a',registrationDate:'2026-05-04'},{id:'b',registrationDate:'2026-05-03'},{id:'c'}],p=>p.id==='a','2026-05-04',true);
 try{const view=render(React.createElement(RegistrationRate,{value}));assert.equal(screen.queryByText('Known registered by coverage start'),null);fireEvent.click(screen.getByRole('checkbox',{name:'Show known-registration comparison rate'}));assert.ok(screen.getByText(/50%.*1 \/ 2 clients/));assert.ok(screen.getByText(/Excluded: 1 missing\/invalid dates/));assert.ok(screen.getByText('Info').closest('summary').getAttribute('title').includes('full-registry participation rate remains unchanged'));
 view.rerender(React.createElement(RegistrationRate,{value,printing:true}));assert.equal(screen.queryByRole('checkbox'),null);assert.ok(screen.getByText(/50%.*1 \/ 2 clients/));
 view.rerender(React.createElement(AnalysisStamp,{metadata:{lastUpdatedAt:null,generatedAt:'2026-11-06T10:00:00Z'},coverage:{from:'2026-05-04',to:'2026-11-03'}}));assert.ok(screen.getByText('Data last updated: Unavailable'));assert.ok(screen.getByText('Attendance coverage: 2026-05-04 to 2026-11-03'));
 }finally{cleanup();}
});

test('monthly client trends expose count tables, partial anchors and print definitions without inventing prior comparisons',()=>{
  const state=diagnosticFixture(),report=participationPatterns(state,{scope:'clients',dimension:'age'},'2026-11-06');
  try{const view=render(React.createElement(AnalysisTrends,{value:report.trendAnalysis}));assert.ok(screen.getByRole('table',{name:'Monthly registered-client counts and anchors'}));assert.ok(screen.getByRole('img',{name:/Active clients at month anchor/}));assert.ok(screen.getByText(/previous equivalent period starts before attendance coverage/));fireEvent.change(screen.getByLabelText('Monthly trend measure'),{target:{value:'sessions'}});assert.ok(screen.getByRole('img',{name:/Delivered sessions/}));view.rerender(React.createElement(AnalysisTrends,{value:report.trendAnalysis,printing:true}));assert.equal(screen.queryByLabelText('Monthly trend measure'),null);assert.ok(screen.getByText('Trend definitions and limits').closest('details').open);}finally{cleanup();}
});

test('programme diagnostics show explicit repeat denominators, tiny-sample caveats, representation and overlapping domain mix',()=>{
  try{
    const view=render(React.createElement(ProgrammeDiagnosticLabels,{diagnostics:programmeDiagnostics({unique:1,repeat:0,sessions:1}),representation:programmeRepresentation({groupAttendees:1,programmeAttendees:5,groupRegistered:20,registered:100}),showRepresentation:true}));
    assert.ok(screen.getByText('Repeat attendance: 0%'));assert.ok(screen.getByText(/One delivered session/));assert.ok(screen.getByText(/Small sample/));assert.ok(screen.getByText(/One-off draw signal/));
    assert.match(document.body.textContent,/1 \/ 5 registered-client attendees/);assert.match(document.body.textContent,/20 \/ 100 registered clients/);
    view.rerender(React.createElement(ProgrammeDiagnosticLabels,{diagnostics:programmeDiagnostics({unique:20,repeat:null,sessions:2}),showRepresentation:true}));
    assert.ok(screen.getByText('Repeat attendance: Unavailable'));assert.ok(screen.getByText(/One-off draw diagnostic unavailable/));assert.ok(screen.getByText(/Representation unavailable/));
    const report=participationPatterns(diagnosticFixture(),{scope:'clients',dimension:'age',group:'60 to 69'},'2026-11-06');
    view.rerender(React.createElement(ProgrammeDomainMix,{mix:report.domainMix}));
    const table=screen.getByRole('table',{name:'Programme Domains for the selected group'});assert.ok(within(table).getByText('Cognitive'));assert.match(table.textContent,/Physical/);assert.ok(screen.getByText(/do not add unique counts/));
    const row=report.rankings.rows[0];
    view.rerender(React.createElement(Ranking,{report:{...report,rankings:{...report.rankings,rows:Array.from({length:12},(_,i)=>({...row,id:'p'+i,name:'Programme '+i}))}},printing:true}));
    assert.equal(screen.getByRole('table',{name:/Programme rankings/}).querySelectorAll('tbody tr').length,12,'printing must not silently truncate diagnostic rows at five');
    assert.ok(screen.getAllByText('Representation',{exact:false}).length>=12);
  }finally{cleanup();}
});

test('Programme Analysis keeps search/detail metrics and lazily loads staff-only group diagnostics with current dates and domain',async()=>{
  const original=globalThis.fetch,state=diagnosticFixture(),calls=[];
  const computed=analytics(state.data,state.settings,{},'2026-11-06');
  globalThis.fetch=async(url)=>{
    calls.push(String(url));if(url==='/api/preferences')return Response.json({});
    const q=Object.fromEntries(new URL(String(url),'http://localhost').searchParams);return Response.json(participationPatterns(state,q,'2026-11-06'));
  };
  try{
    const data={...dashboard(),programmes:computed.programmes};
    render(React.createElement(Programmes,{data,user:{role:'admin'},filters:{from:'2026-11-01',to:'2026-11-03',domain:''},onProgramme:()=>{}}));
    assert.ok(screen.getByRole('columnheader',{name:'Programme diagnostics'}));assert.ok(screen.getAllByText(/unique seniors.*entries \(all ages\)/).length>0);
    assert.equal(calls.some(u=>u.includes('/api/participation-patterns?')),false,'group comparison is lazy');
    const details=screen.getByText('Compare programme reach by participant group').closest('details');details.open=true;fireEvent(details,new Event('toggle'));
    await waitFor(()=>assert.ok(screen.getByRole('list',{name:/Programme rankings/})));
    assert.ok(calls.some(u=>u.includes('from=2026-11-01')&&u.includes('to=2026-11-03')&&u.includes('scope=clients')));
    fireEvent.change(screen.getByLabelText('Programme diagnostic group'),{target:{value:'60 to 69'}});
    await waitFor(()=>assert.ok(screen.getByRole('list',{name:'Programme rankings for 60 to 69'})));
    const groupList=screen.getByRole('list',{name:'Programme rankings for 60 to 69'});
    assert.match(groupList.textContent,/10 \/ 70 registered-client attendees/);assert.match(groupList.textContent,/One-off draw signal/);
    assert.ok(screen.getByRole('table',{name:'Programme Domains for the selected group'}));
  }finally{cleanup();globalThis.fetch=original;}
});

test('viewer programme group diagnostics never request protected data',()=>{
  const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('unexpected');};
  try{render(React.createElement(ProgrammeGroupDiagnostics,{user:{role:'viewer'},from:'',to:'',domain:'',revision:'0'}));assert.ok(screen.getByText(/require authorised staff access/));assert.equal(calls,0);}finally{cleanup();globalThis.fetch=original;}
});

test('two-factor matrix labels small and zero cells, paginates both axes, and prints every recorded combination', () => {
  const rows = Array.from({length:14},(_,i)=>({groups:['Row '+i,'Column '+i],registered:i===1?1:20,unique:0,rate:0,supportIndicators:['Recorded living alone']}));
  const report=twoFactorAnalysis({combined:{suppressed:false,rows},dimensions:['cfs','living'],ratesAvailable:true,overall:participationProportion(70,100)});
  try {
    const view=render(React.createElement(TwoFactorPanel,{report}));
    const table=screen.getByRole('table',{name:/client participation rate and n/});
    assert.match(table.textContent,/n=20/);assert.match(table.textContent,/n=0/);assert.match(table.textContent,/0%/);
    assert.match(table.querySelector('.matrix-small').textContent,/Small group/);
    assert.equal(table.querySelector('.matrix-small').style.backgroundColor,'');
    assert.ok(screen.getByText(/not a formal significance test/));
    assert.ok(screen.getByText(/below the comparison floor/));
    assert.equal(within(table).queryByText('Row 13'),null);
    fireEvent.click(screen.getByRole('button',{name:'Next matrix rows'}));
    assert.ok(within(table).getByText('Row 13'));
    fireEvent.click(screen.getByRole('button',{name:'Next matrix columns'}));
    assert.ok(within(table).getByText('Column 6'));
    view.rerender(React.createElement(TwoFactorPanel,{report,printing:true}));
    assert.equal(screen.queryByRole('button',{name:'Next matrix rows'}),null);
    assert.equal(screen.getByRole('table',{name:/all recorded combinations/}).querySelectorAll('tbody tr').length,14);
    view.rerender(React.createElement(TwoFactorPanel,{report:{...report,status:'withheld',cells:[],findings:[],rows:[],columns:[]}}));
    assert.equal(screen.queryByRole('table'),null);assert.ok(screen.getByText(/withheld by the existing privacy rules/));
  } finally { cleanup(); }
});

test('advanced comparison shortcut requests CFS and living, hides stale matrix results and includes cells in the protected presentation', async () => {
  const original=globalThis.fetch, state=locationFixture(), calls=[];
  state.settings.staffAnalysisFull=true;
  globalThis.fetch=async(url)=>{
    if(url==='/api/preferences')return Response.json({patterns:{scope:'clients',dimension:'age',basis:'current'}});
    const q=Object.fromEntries(new URL(String(url),'http://localhost').searchParams);
    calls.push(String(url));return Response.json(participationPatterns(state,q,'2026-11-06'));
  };
  try {
    render(React.createElement(ParticipationPatterns,{user:{role:'admin'},revision:0}));
    await waitFor(()=>assert.equal(document.querySelector('.patterns-page').getAttribute('aria-busy'),'false'));
    const details=screen.getByText('Advanced comparison (optional)').closest('details');details.open=true;fireEvent(details,new Event('toggle'));
    fireEvent.click(screen.getByRole('button',{name:'Compare CFS × living arrangement'}));
    await waitFor(()=>assert.ok(screen.getByRole('table',{name:/CFS × Living arrangement.*client participation/})));
    assert.ok(calls.some(u=>u.includes('dimension=cfs')&&u.includes('second=living')&&u.includes('scope=clients')));
    fireEvent.change(screen.getByLabelText('Second characteristic'),{target:{value:'age'}});
    assert.equal(screen.queryByRole('table',{name:/CFS × Living arrangement.*client participation/}),null);
    await waitFor(()=>assert.ok(screen.getByRole('table',{name:/CFS × Age group.*client participation/})));
    fireEvent.click(screen.getByRole('button',{name:'Presentation / PDF'}));
    await waitFor(()=>assert.ok(document.querySelector('.presentation .two-factor-panel')));
    const presentation=document.querySelector('.presentation');
    assert.ok(within(presentation).getByRole('table',{name:/CFS × Age group.*all recorded combinations/}));
    assert.match(presentation.textContent,/n=100/);assert.match(presentation.textContent,/not a formal significance test/);
    assert.equal(presentation.textContent.includes('MEMBER-'),false);
    assert.ok(calls.some(u=>u.includes('/api/participation-patterns/export?')&&u.includes('second=age')));
  }finally{cleanup();globalThis.fetch=original;}
});
test("definitions load saved admin-only SRF selections before editing and preserve them on unrelated changes", async () => {
  const original = globalThis.fetch;
  const rules = { ...defaults.outreachRules, riskCodes: ["approved"], highCfsFrom: 6 };
  let resolveRules, saved;
  globalThis.fetch = async (url, options = {}) => {
    if (url === "/api/settings/outreach-rules") return new Promise((resolve) => { resolveRules = () => resolve(Response.json(rules)); });
    if (url === "/api/quality") return Response.json({ imports: [], audit: [] });
    assert.equal(url, "/api/settings");
    saved = JSON.parse(options.body);
    return Response.json(saved);
  };
  const data = analytics({ participants: [], programmes: [], sessions: [], attendance: [] }, defaults);
  data.settings = structuredClone(defaults);
  delete data.settings.outreachRules.riskCodes;
  try {
    render(React.createElement(SettingsDialog, { data, onClose: () => {}, refresh: () => {} }));
    assert.equal(screen.getByRole("button", { name: "Save definitions" }).disabled, true);
    resolveRules();
    await waitFor(() => assert.equal(screen.getByLabelText("SRF codes to prioritise (comma-separated)").value, "approved"));
    fireEvent.change(screen.getByLabelText("Recorded CFS indicator: additional points"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save definitions" }));
    await waitFor(() => assert.ok(saved));
    assert.deepEqual(saved.outreachRules.riskCodes, ["approved"]);
    assert.equal(saved.outreachRules.highCfsFrom, 6);
    assert.equal(saved.outreachRules.cfsPoints, 12);
  } finally { cleanup(); globalThis.fetch = original; }
});

test("follow-up priorities show reasons, filter server-side, open existing review and present a disabled personal-export confirmation", async () => {
  const original = globalThis.fetch,
    state = locationFixture(),
    requests = [];
  let reviewed;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/clients/priorities");
    const body = JSON.parse(options.body);
    requests.push(body);
    return Response.json(outreachPriorities(state, body, "2026-11-06"));
  };
  try {
    render(
      React.createElement(OutreachPriorities, {
        user: { role: "planner" },
        dates: { from: "2026-11-01", to: "2026-11-03", asOf: "2026-11-03" },
        revision: 0,
        onDates: () => {},
        onReview: (row) => (reviewed = row),
      }),
    );
    await waitFor(() =>
      assert.equal(
        screen.getAllByRole("button", {
          name: "Review client / plan follow-up",
        }).length,
        25,
      ),
    );
    assert.ok(screen.getAllByText(/No recorded attendance history/).length > 0);
    assert.ok(
      screen.getByRole("heading", {
        name: "Recent registration → recorded attendance",
      }),
    );
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Review client / plan follow-up",
      })[0],
    );
    assert.ok(reviewed.id);
    fireEvent.change(screen.getByLabelText("Priority block"), {
      target: { value: "213" },
    });
    await waitFor(() =>
      assert.equal(
        screen.getAllByRole("button", {
          name: "Review client / plan follow-up",
        }).length,
        10,
      ),
    );
    assert.equal(requests.at(-1).filters.block, "213");
    fireEvent.click(screen.getByRole("button", { name: "Review CSV export" }));
    const dialog = screen.getByRole("dialog", {
      name: "Review personal-data CSV",
    });
    assert.ok(
      within(dialog).getByText(/Member ID, Recorded block, Attendance flag/),
    );
    assert.equal(
      within(dialog).getByRole("button", { name: "Download CSV" }).disabled,
      true,
    );
    fireEvent.click(within(dialog).getByRole("checkbox"));
    assert.equal(
      within(dialog).getByRole("button", { name: "Download CSV" }).disabled,
      true,
      "acknowledgement cannot bypass export policy",
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Close export review" }),
    );
    fireEvent.change(screen.getByLabelText("Priority view"), {
      target: { value: "watch" },
    });
    await waitFor(() =>
      assert.ok(
        screen.getByText("No clients match this priority view and filters."),
      ),
    );
    assert.equal(requests.at(-1).view, "watch");
    assert.ok(requests.every((r) => !r.confirmed && !r.export));
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("viewer never requests follow-up priorities or personal CSV", () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error("No request expected");
  };
  try {
    render(
      React.createElement(OutreachPriorities, {
        user: { role: "viewer" },
        dates: {},
        revision: 0,
        onDates: () => {},
        onReview: () => {},
      }),
    );
    assert.equal(calls, 0);
    assert.ok(
      screen.getByText(/Follow-up priorities require authorised staff access/),
    );
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("Client Engagement priority tab replaces analysis panels and uses only the dedicated audited request", async () => {
  const original = globalThis.fetch,
    state = locationFixture(),
    requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push(String(url));
    if (url === "/api/clients/preferences")
      return Response.json({ views: [], sharedTemplates: [] });
    if (url === "/api/clients/report")
      return Response.json(clientFixtureReport());
    if (url === "/api/clients/priorities")
      return Response.json(
        outreachPriorities(state, JSON.parse(options.body), "2026-11-06"),
      );
    throw Error("Unexpected request " + url);
  };
  try {
    render(
      React.createElement(ClientEngagement, {
        user: { role: "planner" },
        initialFilters: { from: "2026-11-01", to: "2026-11-03" },
        coverageTo: "2026-11-03",
        onChanged: () => {},
      }),
    );
    await waitFor(() => assert.ok(document.querySelector(".client-scope")));
    const before = requests.filter(
      (url) => url === "/api/clients/report",
    ).length;
    fireEvent.change(screen.getByLabelText('Client engagement view'),{target:{value:'priorities'}});
    await waitFor(() =>
      assert.ok(
        screen.getByRole("heading", { name: "Prioritised follow-up list" }),
      ),
    );
    assert.equal(document.querySelector(".client-scope"), null);
    assert.equal(
      requests.filter((url) => url === "/api/clients/report").length,
      before,
    );
    assert.equal(screen.getByLabelText('Client engagement view').value,'priorities');
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
const { EngagementPanel } = await tsImport('../src/engagement-panel.tsx', import.meta.url);
test('engagement panel switches depth/recency, retains zero and withheld groups, and prints both count tables', () => {
  const metadata={regularFrom:6,anchor:'2026-11-06',historyFrom:'2026-05-04'};
  const summary=summariseEngagement([{sessions:0,last:null},{sessions:0,last:'2026-08-01'},{sessions:1,last:'2026-11-06'},{sessions:3,last:'2026-10-01'},{sessions:6,last:'2026-11-06'}],metadata.anchor);
  const groups=[{label:'Block 10',engagement:summariseEngagement([],metadata.anchor)},{label:'Block 9',engagement:summary},{label:'Protected',suppressed:true,engagement:summary}];
  try {
    const view=render(React.createElement(EngagementPanel,{groups,metadata,dimension:'block',populationLabel:'Registered clients'}));
    assert.ok(screen.getByRole('img',{name:/Block 9: No recorded history: 1.*None in this view: 1/}));
    assert.ok(screen.getByText(/No people in this group/));assert.equal(document.querySelectorAll('table').length,0,'count tables are lazy until expanded');
    const headings=[...document.querySelectorAll('.engagement-group h4')].map(el=>el.textContent);assert.match(headings[0],/^Block 9/);assert.match(headings[2],/Unavailable \/ withheld/);
    fireEvent.change(screen.getByLabelText('Engagement breakdown'),{target:{value:'recency'}});
    assert.ok(screen.getByRole('img',{name:/Block 9: Within 30 days: 2.*More than 90 days: 1/}));
    assert.ok(screen.getByText(/Recency anchor: 2026-11-06/));
    const details=screen.getByText('View all counts and percentages').closest('details');details.open=true;fireEvent(details,new Event('toggle'));
    assert.ok(screen.getByRole('table',{name:'Recency by group · counts and percentages'}));
    view.rerender(React.createElement(EngagementPanel,{groups,metadata,dimension:'block',populationLabel:'Registered clients',overlap:true,printing:true}));
    assert.equal(screen.queryByLabelText('Engagement breakdown'),null);
    assert.equal(screen.getAllByRole('table').length,2);
    assert.ok(screen.getByText(/Event Types overlap: do not add/));
    assert.ok(screen.getByRole('table',{name:'Session depth by group · counts and percentages'}));
  }finally{cleanup();}
});
const { ParticipationGroupSummary } = await tsImport('../src/participation-group-summary.tsx', import.meta.url);
test('group KPIs state selected denominators, keep overall context secondary and show median, IQR and histogram', () => {
  const distribution = { participants: 26, median: 2, q1: 1, q3: 3, mean: 8,
    bins: [{ label: '1', count: 8 }, { label: '2–3', count: 12 }, { label: '4–5', count: 4 }, { label: '6–10', count: 1 }, { label: '11–20', count: 0 }, { label: '21+', count: 1 }] };
  const report = { scope: 'clients', group: 'CFS 5', coverage: { from: '2026-05-04', to: '2026-11-06' }, ratesAvailable: true,
    population: 1473, completeness: 100, groups: [{ label: 'CFS 5', registered: 74, unique: 26, rate: 35.1, sessionDistribution: distribution }],
    overallContext: { registered: 1473, unique: 166, rate: 11.3, attendance: 300, programmes: 10, sessionDistribution: { ...distribution, participants: 166, median: 1.5 } } };
  try {
    const view = render(React.createElement(ParticipationGroupSummary, { report }));
    const registered = screen.getByRole('article', { name: 'Group registered clients' });
    assert.equal(registered.querySelector('strong').textContent, '74');
    assert.match(registered.querySelector('small').textContent, /1,473 registered clients/);
    const participants = screen.getByRole('article', { name: 'Group participants' });
    assert.equal(participants.querySelector('strong').textContent, '26');
    const definition=within(participants).getByText(/26 of 74 group registered clients attended at least once/);assert.ok(definition.closest('details'));
    assert.match(participants.querySelector('small').textContent, /166 of 1,473/);
    const rate = screen.getByRole('article', { name: 'Group participation rate' });
    assert.equal(rate.querySelector('strong').textContent, '35.1%'); assert.match(rate.querySelector('small').textContent, /11.3%/);
    const median = screen.getByRole('article', { name: 'Median sessions per participant' });
    assert.equal(median.querySelector('strong').textContent, '2'); assert.match(median.textContent, /IQR\): 1–3 sessions/);
    assert.ok(within(median).getByLabelText('How median sessions per participant is calculated'));
    assert.match(median.querySelector('strong').title, /Mean.*8/);
    const distributionDetails=screen.getByText('Detailed session distribution and median').closest('details');assert.equal(distributionDetails.open,false);distributionDetails.open=true;
    assert.equal(within(screen.getByRole('list', { name: 'Session count distribution' })).getAllByRole('listitem').length, 6);
    assert.ok(screen.getByText('12 participants (46.2%)'));
    view.rerender(React.createElement(ParticipationGroupSummary, { report: { ...report, scope: 'overall', overallContext: { ...report.overallContext, registered: null, rate: null }, groups: [{ ...report.groups[0], registered: null, rate: null }] } }));
    assert.equal(screen.queryByRole('article', { name: 'Group registered clients' }), null);
    assert.equal(screen.queryByRole('article', { name: 'Group participation rate' }), null);
    assert.ok(screen.getByRole('article', { name: 'Group attendance entries' }));
  } finally { cleanup(); }
});
test('missing history and withheld distributions never render fabricated zero medians or histograms', () => {
  const report = { scope: 'clients', group: '60 to 69', coverage: { from: null, to: null }, ratesAvailable: false, population: 74, completeness: 100,
    groups: [{ label: '60 to 69', registered: 74, unique: 0, rate: null, attendance: 0, sessionDistribution: null }] };
  try {
    const view = render(React.createElement(ParticipationGroupSummary, { report }));
    assert.equal(screen.getByRole('article', { name: 'Group participants' }).querySelector('strong').textContent, 'Unavailable');
    assert.equal(screen.getByRole('article', { name: 'Median sessions per participant' }).querySelector('strong').textContent, 'Unavailable');
    assert.equal(screen.queryByRole('list', { name: 'Session count distribution' }), null);
    view.rerender(React.createElement(ParticipationGroupSummary, { report: { ...report, coverage: { from: '2026-11-01', to: '2026-11-03' }, groups: [{ label: '60 to 69', suppressed: true }] } }));
    assert.equal(screen.getByRole('article', { name: 'Group participants' }).querySelector('strong').textContent, 'Withheld');
    assert.equal(screen.queryByRole('list', { name: 'Session count distribution' }), null);
  } finally { cleanup(); }
});
const { ParticipationRateChart } = await tsImport('../src/participation-rate-chart.tsx', import.meta.url);
test('participation ranges keep all groups, sort naturally, pool without replacing originals and retain print evidence', () => {
  const groups = [
    { label: 'Block 100', registered: 40, unique: 20, rate: 50 },
    { label: 'Block 9', registered: 5, unique: 1, rate: 20 },
    { label: 'Block 10', registered: 15, unique: 2, rate: 13.3333 },
    { label: 'Missing', registered: 0, unique: 0, rate: null },
  ];
  const reliability = { cautionMinimum: 20, comparisonFloor: 10, overall: { rate: 38.3333 } };
  let props = { groups, dimension: 'block', reliability, sort: 'label', pool: false };
  let view;
  props.onSort = sort => { props = { ...props, sort }; view.rerender(React.createElement(ParticipationRateChart, props)); };
  props.onPool = pool => { props = { ...props, pool }; view.rerender(React.createElement(ParticipationRateChart, props)); };
  try {
    view = render(React.createElement(ParticipationRateChart, props));
    assert.deepEqual([...document.querySelectorAll('.reliability-row-heading strong')].map(el => el.textContent), ['Block 9', 'Block 10', 'Block 100', 'Missing']);
    assert.equal(screen.getAllByRole('img').length, 3);
    assert.equal(document.querySelectorAll('.reliability-reference').length, 3);
    assert.ok(screen.getByText(/\+11.7 pp vs overall/));
    assert.ok(screen.getByText(/Excluded from automatic highest\/lowest comparisons/));
    fireEvent.change(screen.getByLabelText('Sort participation groups'), { target: { value: 'size' } });
    assert.equal(document.querySelector('.reliability-row-heading strong').textContent, 'Block 100');
    fireEvent.click(screen.getByRole('button', { name: 'Pool small groups' }));
    assert.equal(document.querySelectorAll('.reliability-row').length, 5);
    assert.ok(screen.getByText('Other (small groups combined)'));
    assert.ok(screen.getByRole('img', { name: /Other.*3 of 20, 15%/ }));
    view.rerender(React.createElement(ParticipationRateChart, { ...props, printing: true }));
    assert.equal(screen.queryByLabelText('Sort participation groups'), null);
    assert.equal(document.querySelectorAll('.reliability-row').length, 5);
    assert.ok(screen.getByText(/Pooled comparison:/));
    assert.ok(screen.getAllByText(/plausible range/).length >= 3);
  } finally { cleanup(); }
});
test('registered age view includes younger attendance separately and selecting Below 60 opens their programmes', async () => {
  const original = globalThis.fetch, state = locationFixture(), queries = [];
  state.settings.staffAnalysisFull = true;
  const registered = state.registry.length;
  state.data.participants.push({ id: 'younger-nonclient', age: 59, client: false });
  for (const sessionId of ['s1', 's2', 's2']) state.data.attendance.push({ participantId: 'younger-nonclient', sessionId });
  globalThis.fetch = async input => {
    if (String(input) === '/api/preferences') return Response.json({ patterns: { scope: 'clients', dimension: 'age', from: '2026-11-01', to: '2026-11-03' } });
    const q = Object.fromEntries(new URL(String(input), 'http://local').searchParams); queries.push(q);
    return Response.json(participationPatterns(state, q, '2026-11-05'));
  };
  try {
    render(React.createElement(ParticipationPatterns, { user: { role: 'planner' }, revision: 0 }));
    await waitFor(() => assert.ok(screen.getByRole('button', { name: 'View below-60 attendance and programmes' })), { timeout: 5000 });
    const panel = screen.getByRole('heading', { name: 'Below 60 · attendance participants' }).closest('section');
    assert.ok(within(panel).getByText('1 unique participants'));
    assert.match(panel.textContent, /2 attendance entries/);
    assert.equal(screen.getByLabelText('Analysis population').value, 'clients');
    assert.equal(state.registry.length, registered);
    fireEvent.change(screen.getByLabelText('Specific participant group'), { target: { value: 'Below 60' } });
    await waitFor(() => assert.equal(screen.getByLabelText('Analysis population').value, 'overall'));
    await waitFor(() => assert.equal(screen.getByLabelText('Specific participant group').value, 'Below 60'));
    await waitFor(() => assert.ok(screen.getByRole('list', { name: 'Programme rankings for Below 60' })));
    assert.ok(within(screen.getByRole('list', { name: 'Programme rankings for Below 60' })).getByRole('button', { name: 'Repeated programme' }));
    assert.equal(screen.getByLabelText('Group comparison metric').value, 'unique');
    assert.equal(screen.queryByRole('option', { name: 'Client participation rate (%)' }), null);
    assert.ok(queries.some(q => q.scope === 'overall' && q.group === 'Below 60' && q.from === '2026-11-01' && q.to === '2026-11-03'));
    assert.equal(state.data.participants.find(p => p.id === 'younger-nonclient').client, false);
  } finally { cleanup(); globalThis.fetch = original; }
});
test('attendance Q&A keeps full denominators, follows period changes, hides stale answers and retries failed cards', async () => {
  const original = globalThis.fetch, queries = [], reviewed = [];
  let pending, failRisk = true;
  const makeReport = q => ({ dimension: q.dimension, scope: 'clients', basis: 'current', minimum: 0,
    registryComplete: true, ratesAvailable: true, comparisonSuppressed: false,
    period: { from: q.from, to: q.to }, groups: [
      { label: q.dimension === 'cfs' ? 'CFS 1 to 3' : 'Group A', registered: 20, unique: 10, rate: 50 },
      { label: q.dimension === 'cfs' ? 'CFS 7 to 8' : 'Group B', registered: 20, unique: 5, rate: 25 },
    ] });
  globalThis.fetch = async input => {
    const q = Object.fromEntries(new URL(String(input), 'http://local').searchParams); queries.push(q);
    if (q.dimension === 'risk' && failRisk) return Response.json({ error: 'Try again' }, { status: 503 });
    if (q.from === '2026-11-02' && q.dimension === 'cfs') return new Promise(resolve => { pending = () => resolve(Response.json(makeReport(q))); });
    return Response.json(makeReport(q));
  };
  try {
    const props = { query: { scope: 'overall', group: 'one person', second: 'age', from: '2026-11-01', to: '2026-11-03', domain: 'Physical' }, revision: '1', onReview: d => reviewed.push(d) };
    const view = render(React.createElement(AttendanceQuestions, props));
    await waitFor(() => assert.equal(screen.getAllByText(/25 percentage points lower/).length, 1));
    assert.equal(queries.length, 4);
    assert.ok(queries.every(q => q.scope === 'clients' && q.domain === 'Physical' && !q.group && !q.second));
    assert.ok(screen.getByText(/not a session attendance rate/));
    failRisk = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry answer' }));
    await waitFor(() => assert.equal(screen.queryByRole('alert'), null));
    fireEvent.click(screen.getAllByRole('button', { name: 'Explore this comparison' })[0]);
    assert.deepEqual(reviewed, ['cfs']);
    view.rerender(React.createElement(AttendanceQuestions, { ...props, query: { ...props.query, from: '2026-11-02' } }));
    await waitFor(() => assert.ok(pending));
    assert.equal(screen.queryByText(/25 percentage points lower/), null, 'old-period answers disappear while loading');
    pending();
    await waitFor(() => assert.ok(screen.getByText(/25 percentage points lower/)));
  } finally { cleanup(); globalThis.fetch = original; }
});
const { LocationAdmin } = await tsImport(
  "../src/location-admin.tsx",
  import.meta.url,
);
const {RawClassificationAudit:EventTypeInsights, EventTypePresentation}=await tsImport('../src/event-types-ui.tsx',import.meta.url);
const {ClientOutreach}=await tsImport('../src/client-outreach.tsx',import.meta.url);
test('outreach work list filters block and attendance without shrinking registered denominators, and opens the existing review flow',async()=>{
 const original=globalThis.fetch,state=locationFixture(),requests=[];let reviewed;
 globalThis.fetch=async(_url,init)=>{const body=JSON.parse(init.body);requests.push(body);return Response.json(clientOutreach(state,body,'2026-11-06'));};
 try{render(React.createElement(ClientOutreach,{user:{role:'planner'},dates:{from:'2026-11-01',to:'2026-11-03',asOf:'2026-11-03'},revision:0,onDates:()=>{},onReview:row=>reviewed=row}));await waitFor(()=>assert.equal(screen.getAllByRole('button',{name:'Review client / plan follow-up'}).length,25));assert.ok(screen.getByRole('heading',{name:'Age profile · all registered clients'}));fireEvent.change(screen.getByLabelText('Outreach list attendance'),{target:{value:'attending'}});fireEvent.change(screen.getByLabelText('Outreach block'),{target:{value:'213'}});await waitFor(()=>assert.equal(screen.getAllByRole('button',{name:'Review client / plan follow-up'}).length,10));fireEvent.click(screen.getAllByRole('button',{name:'Review client / plan follow-up'})[0]);assert.equal(reviewed.block,'213');assert.equal(reviewed.cfs,'4');assert.equal(reviewed.risk,'0');assert.equal(reviewed.employment,'Not recorded');assert.ok(reviewed.attendance>0);assert.equal(requests.at(-1).filters.block,'213');assert.equal(requests.at(-1).status,'attending');assert.ok(screen.getByText(/coverage denominators stay intact/));}finally{cleanup();globalThis.fetch=original;}
});
test('legacy Overall Programme Planning preferences normalize and display age attendance for the exact reported dates',async()=>{
 const original=globalThis.fetch,state=locationFixture(),requests=[];globalThis.fetch=async(input)=>{const url=String(input);if(url==='/api/preferences')return Response.json({patterns:{preset:'overall',scope:'overall',dimension:'age',metric:'rate',from:'2026-05-04',to:'2026-11-05',path:['api','participation-patterns']}});const q=Object.fromEntries(new URL(url,'http://local').searchParams);requests.push(q);return Response.json(participationPatterns(state,q,'2026-11-05'));};
 try{render(React.createElement(ParticipationPatterns,{user:{username:'Planner',role:'planner'},revision:0}));await waitFor(()=>assert.equal(document.querySelector('.patterns-page')?.getAttribute('aria-busy'),'false'));assert.equal(screen.getByLabelText('Analysis population').value,'overall');assert.equal(screen.getByLabelText('Analyse by').value,'age');assert.equal(requests[0].from,'2026-05-04');assert.equal(requests[0].to,'2026-11-05');assert.equal(Object.hasOwn(requests[0],'metric'),false);assert.equal(Object.hasOwn(requests[0],'path'),false);assert.equal(screen.queryByRole('alert')===null,true);assert.ok(screen.getByText(/saved view was updated/));fireEvent.click(screen.getByRole('button',{name:'More filters'}));assert.equal(screen.getByLabelText('Patterns from').value,'2026-05-04');fireEvent.change(screen.getByLabelText('Patterns to'),{target:{value:'2026-11-04'}});assert.equal(screen.getByLabelText('Analyse by').value,'age');}finally{cleanup();globalThis.fetch=original;}
});
test('participation API failures offer retry without discarding selected population or dates',async()=>{const original=globalThis.fetch;let calls=0;const state=locationFixture();globalThis.fetch=async input=>{if(String(input)==='/api/preferences')return Response.json({patterns:{scope:'overall',dimension:'gender',from:'2026-11-01',to:'2026-11-05'}});const q=Object.fromEntries(new URL(String(input),'http://local').searchParams);if(q.dimension==='gender'&&++calls===1)return Response.json({error:'Temporary database connection unavailable'},{status:503});return Response.json(participationPatterns(state,q,'2026-11-05'));};try{render(React.createElement(ParticipationPatterns,{user:{role:'planner'},revision:0}));await waitFor(()=>assert.ok(screen.getByRole('heading',{name:'Participation data could not be loaded'})));fireEvent.click(screen.getByRole('button',{name:'Retry participation analysis'}));await waitFor(()=>assert.equal(screen.queryByRole('alert')===null,true));assert.equal(screen.getByLabelText('Analyse by').value,'gender');assert.equal(screen.getByLabelText('Analysis population').value,'overall');assert.ok(document.querySelector('.patterns-main-grid'));assert.equal(calls,2);}finally{cleanup();globalThis.fetch=original;}});
test('programme mix keeps secondary analysis collapsed, switches measures and saves reviewed view preferences',async()=>{
 const original=globalThis.fetch,s=locationFixture();for(const session of s.data.sessions)session.optional={eventTypeRaw:'Learning, Social & Cognitive',eventTypes:['Learning','Social & Cognitive']};const queries=[];let saved;
 globalThis.fetch=async(input,init)=>{const url=String(input);if(url==='/api/preferences')return Response.json({});if(url.startsWith('/api/event-types/report?')){queries.push(url);return Response.json(eventTypeReport(s,Object.fromEntries(new URL(url,'http://local').searchParams)));}if(url==='/api/event-types/preferences'){saved=JSON.parse(init.body);return Response.json({ok:true});}throw Error('Unexpected request '+url);};
 try{render(React.createElement(EventTypeInsights,{user:{username:'Planner',role:'planner'},initial:{from:'2026-11-01',to:'2026-11-03'}}));await waitFor(()=>assert.equal(screen.queryAllByText('How Is Our Programme Mix Distributed?').length,1));assert.equal(document.querySelector('details').open,false);assert.equal(document.querySelector('table caption')===null,true);fireEvent.change(screen.getByLabelText('Programme mix view'),{target:{value:'domain'}});fireEvent.change(screen.getByLabelText('Programme mix measure'),{target:{value:'unique'}});fireEvent.change(screen.getByLabelText('Event programme ranking'),{target:{value:'average'}});await waitFor(()=>assert.ok(queries.some(q=>q.includes('ranking=average'))));fireEvent.click(screen.getByText('Save programme-type view'));await waitFor(()=>assert.equal(saved.ranking,'average'));assert.equal(saved.from,'2026-11-01');assert.equal(screen.queryByText('Administrator Event Type label review')===null,true);assert.equal(JSON.stringify(queries).includes('factor=cfs'),false);}finally{cleanup();globalThis.fetch=original;}
});
test('Event Type viewer never requests protected analysis',()=>{const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('No request expected');};try{render(React.createElement(EventTypeInsights,{user:{username:'Viewer',role:'viewer'}}));assert.equal(calls,0);assert.ok(screen.getByText(/require authorised staff access/));}finally{cleanup();globalThis.fetch=original;}});
test("administrator candidate review requires confirmation and uses the refreshed cache revision", async () => {
  const original = globalThis.fetch;
  let store = {
      ...locationDefaults(),
      revision: 0,
      serviceConfigured: true,
      sessionVenues: [],
    },
    saved,
    changed = 0;
  const candidate = {
    block: "212",
    street: "BUKIT BATOK STREET 21",
    postal: "650212",
    address: "212 BUKIT BATOK STREET 21 SINGAPORE 650212",
    lat: 1.35,
    lon: 103.75,
    source: "Synthetic OneMap candidate",
    status: "Awaiting verification",
  };
  globalThis.fetch = async (url, options) => {
    if (url === "/api/locations" && !options?.method)
      return Response.json(store);
    if (url === "/api/locations/search") {
      store = { ...store, revision: 1 };
      return Response.json({
        revision: 1,
        status: "Awaiting verification",
        candidates: [candidate],
      });
    }
    if (url === "/api/locations/settings") {
      saved = JSON.parse(options.body);
      store = { ...store, revision: 2, centre: saved.centre };
      return Response.json({ ok: true, revision: 2 });
    }
    return Response.json({ rows: [], total: 0, revision: store.revision });
  };
  try {
    render(React.createElement(LocationAdmin, { onChanged: () => changed++ }));
    await waitFor(() =>
      assert.ok(screen.getByText("Centre coordinates and reporting bands")),
    );
    fireEvent.click(screen.getByText("Centre coordinates and reporting bands"));
    const form = screen.getByLabelText("Building latitude").closest("form");
    fireEvent.change(
      within(form).getByLabelText("Location verification status"),
      { target: { value: "Verified" } },
    );
    await waitFor(()=>assert.equal(
      within(form).getByRole("button", { name: "Save reviewed location" })
        .disabled,
      true,
    ));
    fireEvent.click(
      within(form).getByRole("button", { name: "Find building candidates" }),
    );
    await waitFor(() =>
      assert.ok(screen.getByRole("button", { name: "Review this candidate" })),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Review this candidate" }),
    );
    fireEvent.change(
      within(form).getByLabelText("Location verification status"),
      { target: { value: "Verified" } },
    );
    fireEvent.click(within(form).getByRole("checkbox"));
    fireEvent.click(
      within(form).getByRole("button", { name: "Save reviewed location" }),
    );
    await waitFor(() => assert.equal(changed, 1));
    assert.equal(saved.revision, 1);
    assert.equal(saved.centre.lat, 1.35);
    assert.equal(saved.centre.confirm, true);
    assert.match(saved.centre.address, /#01-237/);
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("location analysis separates distance measures, supports CFS strata and opens a reviewed outreach draft", async () => {
  const original = globalThis.fetch,
    calls = [],
    fixture = locationFixture();
  let writes = 0;
  globalThis.fetch = async (url, options) => {
    calls.push(String(url));
    if (options?.method && options.method !== "GET") writes++;
    if (url === "/api/preferences") return Response.json({ views: [] });
    const q = Object.fromEntries(
      new URL(String(url), "http://localhost").searchParams,
    );
    return Response.json(participationPatterns(fixture, q, "2026-11-05"));
  };
  try {
    render(
      React.createElement(ParticipationPatterns, {
        user: { role: "planner" },
        revision: 0,
        initialDimension: "distance",
      }),
    );
    await waitFor(() =>
      assert.ok(
        screen.getByRole("heading", { name: "Participation by Distance" }),
      ),
    );
    assert.ok(screen.getByText("Verified residential locations"));
    assert.equal(
      screen.queryByText("Administrator location verification"),
      null,
    );
    fireEvent.click(screen.getByRole('button',{name:'More filters'}));
    assert.equal(screen.getByLabelText("Distance measure").value, "walking");
    fireEvent.change(screen.getByLabelText("Distance measure"), {
      target: { value: "straight" },
    });
    await waitFor(() =>
      assert.ok(calls.some((url) => url.includes("distanceMetric=straight"))),
    );
    await waitFor(() =>
      assert.equal(
        document.querySelector(".patterns-page").getAttribute("aria-busy"),
        "false",
      ),
    );
    fireEvent.click(screen.getByText("Explore Distance and Other Factors"));
    await waitFor(() =>
      assert.ok(calls.some((url) => url.includes("second=cfs"))),
    );
    await waitFor(() =>
      assert.equal(
        document.querySelector(".patterns-page").getAttribute("aria-busy"),
        "false",
      ),
    );
    assert.ok(screen.getByLabelText("Focus secondary group"));
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Record proposed location follow-up",
      })[0],
    );
    await waitFor(() =>
      assert.ok(screen.getByRole("dialog", { name: "Review planning action" })),
    );
    assert.equal(
      writes,
      0,
      "opening an outreach draft does not save or send anything",
    );
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});

test("participation patterns loads one dimension, saves the staff view and prints a protected snapshot", async () => {
  const original = globalThis.fetch,
    calls = [];
  let saved;
  const group = {
    label: "60 to 69",
    registered: 20,
    unique: 10,
    noAttendance: 10,
    rate: 50,
    attendance: 20,
    programmes: 1,
    domains: 1,
    averageSessions: 2,
    sessionDistribution: { participants: 10, median: 2, q1: 2, q3: 2, mean: 2,
      bins: [{ label: '1', count: 0 }, { label: '2–3', count: 10 }, { label: '4–5', count: 0 }, { label: '6–10', count: 0 }, { label: '11–20', count: 0 }, { label: '21+', count: 0 }] },
    engagement: summariseEngagement([...Array.from({length:10},()=>({sessions:2,last:'2026-11-03'})),...Array.from({length:10},()=>({sessions:0,last:null}))],'2026-11-03'),
    repeat: 5,
    opportunity: 10,
    repeatRate: 50,
    firstObserved: 5,
    returning: 5,
  };
  const report = {
    dimension: "age",
    scope: "clients",
    basis: "current",
    group: group.label,
    ranking: "unique",
    period: { from: "2026-11-01", to: "2026-11-03" },
    coverage: { from: "2026-10-01", to: "2026-11-03" },
    minimum: 5,
    ratesAvailable: true,
    registryComplete: true,
    population: 20,
    overallContext: { registered: 20, unique: 10, attendance: 20, programmes: 1, rate: 50, sessionDistribution: group.sessionDistribution },
    engagement: {regularFrom:6,anchor:'2026-11-03',historyFrom:'2026-10-01'},
    completeness: 100,
    comparisonSuppressed: false,
    groups: [group],
    rankings: {
      suppressed: false,
      rows: [
        {
          id: "p",
          name: "Weekly movement",
          domain: "Physical",
          sessions: 2,
          unique: 10,
          attendance: 20,
          repeat: 5,
          repeatRate: 50,
        },
      ],
      total: 1,
      page: 0,
      limit: 5,
    },
    domainsAvailable: ["Physical"],
    domains: { suppressed: false, rows: [] },
    combined: null,
    programmeDetail: null,
    minority: null,
    reportedBarriers: { suppressed: false, rows: [] },
    findings: [
      {
        title: "Observed participation",
        evidence: "10 of 20 clients attended",
        interpretation: "Association only",
        investigate: "Review availability",
        action: "Ask for voluntary feedback",
      },
    ],
    limitations: ["Current attributes are not historical assessments"],
    metricsDefinition: { rate: "Participating clients / registered clients" },
  };
  globalThis.fetch = async (url, options) => {
    calls.push(String(url));
    if (url === "/api/preferences") return Response.json({ views: [] });
    if (options?.method === "PUT") {
      saved = JSON.parse(options.body);
      return Response.json({ ok: true });
    }
    const q = new URL(String(url), "http://localhost").searchParams;
    return Response.json({ ...report, dimension: q.get("dimension") || "age" });
  };
  try {
    render(
      React.createElement(ParticipationPatterns, {
        user: { role: "admin" },
        revision: 0,
      }),
    );
    await waitFor(() =>
      assert.equal(
        document.querySelector(".patterns-page").getAttribute("aria-busy"),
        "false",
      ),
    );
    await waitFor(() => assert.equal(
      calls.filter((url) => url.startsWith("/api/participation-patterns?"))
        .length,
      5,
    ));
    assert.ok(
      screen.getByRole("heading", { name: "Which groups participate most?" }),
    );
    assert.equal(document.querySelectorAll(".patterns-kpis article").length, 4);
    assert.equal(document.querySelector(".patterns-page details").open, false);
    fireEvent.change(screen.getByLabelText('Analyse by'),{target:{value:'cfs'}});
    await waitFor(() =>
      assert.ok(calls.some((url) => url.includes("dimension=cfs"))),
    );
    await waitFor(() =>
      assert.equal(
        document.querySelector(".patterns-page").getAttribute("aria-busy"),
        "false",
      ),
    );
    fireEvent.click(screen.getByRole('button',{name:'More filters'}));
    fireEvent.click(screen.getByRole("button", { name: "Save preferred view" }));
    await waitFor(() => assert.equal(saved.dimension, "cfs"));
    fireEvent.click(screen.getByRole("button", { name: "Presentation / PDF" }));
    await waitFor(() =>
      assert.equal(
        document.querySelectorAll(".presentation .report-slide").length,
        5,
      ),
    );
    assert.equal(
      document
        .querySelector(".presentation")
        .textContent.includes("participant_id"),
      false,
    );
    assert.ok(document.querySelector('.presentation .reliability-interval'));
    assert.match(document.querySelector('.presentation').textContent, /n=20/);
    assert.match(document.querySelector('.presentation').textContent, /95% plausible range/);
    assert.ok(document.querySelector('.presentation .session-histogram'));
    assert.equal(document.querySelector('.presentation [aria-label="Median sessions per participant"] strong').textContent, '2');
    assert.match(document.querySelector('.presentation').textContent, /Middle 50% \(IQR\): 2–2 sessions/);
    assert.ok(within(document.querySelector('.presentation')).getByRole('table',{name:'Session depth by group · counts and percentages'}));
    assert.ok(within(document.querySelector('.presentation')).getByRole('table',{name:'Recency by group · counts and percentages'}));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      assert.equal(document.querySelectorAll(".presentation").length, 0),
    );
    cleanup();
    calls.length = 0;
    render(
      React.createElement(ParticipationPatterns, {
        user: { role: "viewer" },
        revision: 0,
      }),
    );
    assert.ok(screen.getByRole("heading", { name: "Authorised staff access" }));
    assert.equal(calls.length, 0);
  } finally {
    globalThis.fetch = original;
  }
});
const { PresentationView } = await tsImport(
  "../src/presentation.tsx",
  import.meta.url,
);
test('report builder selects only relevant sections and loads assessment coverage on demand without individual results',async()=>{
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{calls.push(String(url));return Response.json({summary:{eligible:10,assessed:6,coverage:60,repeated:3,latest:'2026-10-28'}});};
 try{
  render(React.createElement(PresentationView,{data:dashboard(),filters:{...filters,target:'all',gender:'',race:'',ageBand:'',client:'',boundary:''},revision:0,briefing:{clients:null,needs:null,actions:null},user:{username:'planner',role:'planner'},close:()=>{}}));
  assert.equal(calls.length,0);
  fireEvent.change(screen.getByLabelText('Management report focus'),{target:{value:'programme'}});
  assert.equal(document.getElementById('report-1').hidden,true);assert.equal(document.getElementById('report-2').hidden,false);
  fireEvent.change(screen.getByLabelText('Management report focus'),{target:{value:'outreach'}});
  assert.ok(screen.getByRole('heading',{name:'Male senior participation over time'}));
  fireEvent.change(screen.getByLabelText('Management report focus'),{target:{value:'sppb'}});
  await waitFor(()=>assert.ok(screen.getByText(/6 members with dated assessments of 10 current verified clients/)));
  assert.equal(calls.length,1);assert.ok(calls[0].includes('/api/sppb/overview?'));
  assert.equal(document.getElementById('report-3').hidden,true);
  assert.equal(document.querySelector('.presentation').textContent.includes('memberId'),false);
 }finally{cleanup();globalThis.fetch=original;}
});

test("management overview has four headline cards and presentation preserves the same figures without private records", async () => {
  const original = globalThis.fetch;
  const brief = {
    clients: {
      available: true,
      attendanceAvailable: true,
      summary: { registered: 100, attending: 30, noAttendance: 70, rate: 30 },
      populationNote: "Current registered clients",
    },
    needs: {
      respondents: 0,
      eligible: 100,
      note: "Missing responses remain unknown",
      interests: { suppressed: false, values: [], denominator: 0 },
    },
    actions: { total: 0, stages: {} },
  };
  let briefingCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("/api/reporting/participation"))
      return Response.json(
        participationReport(readData(db), defaults, filters),
      );
    briefingCalls++;
    return Response.json(brief);
  };
  const filters = {
    from: "2026-10-01",
    to: "2026-10-31",
    domain: "",
    programme: "",
    target: "all",
    interval: "month",
    gender: "",
    race: "",
    client: "",
    boundary: "",
    ageBand: "",
  };
  try {
    render(
      React.createElement(ManagementHome, {
        data: dashboard(),
        filters,
        revision: 0,
        navigate: () => {},
        present: () => {},
      }),
    );
    await waitFor(() =>
      assert.equal(
        document.querySelector(".management-kpis").dataset.ready,
        "true",
      ),
    );
    assert.equal(document.querySelectorAll(".management-kpi").length, 4);
    const totalCard = screen
      .getByText("Total unique participants")
      .closest("article");
    assert.equal(
      totalCard.querySelector("strong").textContent,
      String(dashboard().summary.allAges),
    );
    assert.match(
      totalCard.querySelector("small").textContent,
      /All recorded ages/,
    );

    assert.equal(screen.queryByText("Registered clients"), null);
    assert.equal(screen.queryByText("No recorded attendance"), null);
    const attendanceRegister=document.querySelector('.participation-summary');assert.equal(attendanceRegister.open,true);
    await waitFor(() => assert.ok(screen.getByRole("columnheader", { name: "IB (%)" })));
    assert.ok(screen.getByText("Review target-group outreach"));
    assert.ok(screen.getByRole("button", { name: "Print summary" }));
    assert.equal(
      screen.getAllByRole("combobox", { name: "Chart focus" }).length,
      1,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Chart focus" }), {
      target: { value: "male" },
    });
    assert.ok(
      screen.getByRole("img", { name: /male participation over time/ }),
    );
    assert.deepEqual(
      [...document.querySelectorAll(".management-chart-grid .ranking-row")].map(
        (row) => [
          row.querySelector("span").textContent,
          Number(row.querySelector("strong").textContent),
        ],
      ),
      [...dashboard().programmes]
        .sort((a, b) => b.male - a.male)
        .slice(0, 5)
        .map((p) => [p.name, p.male]),
    );
    cleanup();
    let closed = false;
    const privateData = {
      ...dashboard(),
      decisions: [
        { id: "private-id", notes: "PRIVATE NOTE", assigned: "PRIVATE OWNER" },
      ],
    };
    render(
      React.createElement(PresentationView, {
        data: privateData,
        briefing: brief,
        filters,
        revision: 0,
        close: () => {
          closed = true;
        },
      }),
    );
    await waitFor(() =>
      assert.equal(
        screen.getByRole("button", { name: "Print / Save as PDF" }).disabled,
        false,
      ),
    );
    assert.equal(document.querySelectorAll(".report-slide").length, 6);
    assert.equal(document.querySelector(".presentation").parentElement,document.body);
    assert.equal(document.querySelector(".presentation").closest("[inert]"),null);
    assert.equal(briefingCalls, 1);
    assert.equal(screen.queryByText("Registered clients"), null);
    assert.ok(screen.getAllByText("70").length);
    assert.equal(
      document
        .querySelector(".presentation")
        .textContent.includes("PRIVATE NOTE"),
      false,
    );
    assert.equal(
      document
        .querySelector(".presentation")
        .textContent.includes("PRIVATE OWNER"),
      false,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    assert.equal(closed, true);
    cleanup();
    assert.equal(document.body.classList.contains("presenting"), false);
    render(
      React.createElement(PresentationView, {
        data: dashboard(),
        filters: { ...filters, gender: "MALE" },
        revision: 0,
        close: () => {},
      }),
    );
    await waitFor(() => assert.ok(screen.getByText(/Reset audience filters/)));
    assert.equal(document.querySelectorAll(".report-slide").length, 0);
    assert.equal(
      screen.getByRole("button", { name: "Print / Save as PDF" }).disabled,
      true,
    );
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
const { ClientRegistryImport } = await tsImport(
  "../src/client-import.tsx",
  import.meta.url,
);
const db = openDb(":memory:");
db.prepare("INSERT INTO users VALUES(1,?,?,?)").run(
  "admin",
  passwordHash("test-password-long"),
  "admin",
);
const fields = (id, gender, race, programme, domain, detail) => [
  id,
  gender,
  "65",
  race,
  "CFS-value",
  "YES",
  "YES",
  programme,
  domain,
  detail,
];
const parsed = parseRows([
  HEADERS,
  fields(
    "one",
    "MALE",
    "MALAY",
    "Movement",
    "Physical",
    "2026-05-04, 09:00 AM - 10:00 AM",
  ),
  fields(
    "two",
    "FEMALE",
    "CHINESE",
    "A very long programme title that should wrap naturally without truncating important staff information",
    "Social",
    "2026-06-04, 01:00 PM - 02:00 PM",
  ),
]);
saveImport(db, parsed, inspectImport(parsed, readData(db)), 1);
function dashboard(filters = {}) {
  return {
    ...analytics(readData(db), defaults, filters, "2026-10-26"),
    settings: defaults,
    targets: [],
    decisions: [],
  };
}
const filters = {
  from: "",
  to: "2026-10-26",
  domain: "",
  programme: "",
  target: "all",
  interval: "month",
  gender: "",
  race: "",
  client: "",
  boundary: "",
  ageBand: "",
};
test.after(() => {
  db.close();
  dom.window.close();
});
test.afterEach(() => cleanup());
test("overview uses observed fixture counts, selectable accessible trends and programme details", () => {
  let selected = null;
  render(
    React.createElement(Overview, {
      data: dashboard(),
      filters,
      setFilters: () => {},
      onProgramme: (p) => {
        selected = p;
      },
    }),
  );
  assert.ok(screen.getByText("Unique seniors reached"));
  assert.ok(
    screen.getByText(
      "First observed does not mean new to the centre. Repeat engagement can include first-observed seniors.",
    ),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Male seniors", exact: true }),
  );
  assert.equal(
    screen
      .getByRole("button", { name: "Male seniors", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Explore the leading programme" }),
  );
  assert.ok(selected);
  assert.ok(screen.getByRole("img", { name: /male participation over time/ }));
});
test("programme search and sorting preserve details affordance", () => {
  let chosen = null;
  render(
    React.createElement(Programmes, {
      data: dashboard(),
      onProgramme: (p) => {
        chosen = p;
      },
    }),
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Search programme names" }),
    { target: { value: "Movement" } },
  );
  assert.equal(screen.queryByText(/A very long programme title/), null);
  fireEvent.click(within(document.querySelector(".programme-table")).getByRole("button", { name: /Movement/ }));
  assert.equal(chosen.name, "Movement");
  fireEvent.change(
    screen.getByRole("textbox", { name: "Search programme names" }),
    { target: { value: "No match" } },
  );
  assert.ok(screen.getByText("No programmes match your search."));
});
test("audience shows missing-field and small-sample explanations", () => {
  render(React.createElement(Audience, { data: dashboard() }));
  assert.ok(screen.getByText(/Counts below five are small samples/));
  assert.ok(screen.getByText(/At least 3 recorded sessions/));
  assert.ok(screen.getByText(/No assumptions are made about isolation/));
});
test("planning uses role-specific actions and 3/6-month planning horizon", () => {
  render(
    React.createElement(Planning, {
      data: dashboard(),
      user: { username: "viewer", role: "viewer" },
      refresh: () => {},
      onTarget: () => {},
    }),
  );
  assert.equal(screen.queryByRole("button", { name: "Set target" }), null);
  assert.equal(
    screen.queryByRole("button", { name: "Update planning decision" }),
    null,
  );
  fireEvent.click(screen.getByRole("button", { name: "6 months" }));
  assert.ok(screen.getByText("A thoughtful plan for the next 6 months"));
  fireEvent.click(screen.getByRole("button", { name: /Pilot/ }));
  assert.ok(screen.getByText(/No pilot recommendations/));
});
test("simple planning limits suggestions, supports search and preserves saved plans outside the attendance period", async () => {
  const original = globalThis.fetch;
  let savedRequest;
  globalThis.fetch = async (url, options) => {
    savedRequest = { url, body: JSON.parse(options.body) };
    return Response.json({ ok: true });
  };
  const data = dashboard();
  const example = data.recommendations[0];
  data.recommendations = Array.from({ length: 8 }, (_, i) => ({
    ...example,
    id: "suggestion-" + i,
    programme: "Programme " + i,
  }));
  const saved = {
    id: data.options.programmes[0].id,
    status: "In progress",
    assigned: "Staff owner",
    targetDate: "2026-12-01",
    plannedAction: "Contact facilitator",
    outcome: "Existing outcome",
    notes: "Existing resource assumptions",
  };
  data.decisions = [saved];
  let refreshed = false;
  try {
    render(
      React.createElement(Planning, {
        data,
        simple: true,
        user: { role: "admin" },
        refresh: () => {
          refreshed = true;
        },
        onTarget: () => {},
      }),
    );
    assert.equal(
      document.querySelectorAll(".recommendation-list article").length,
      5,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Show 5 more programmes" }),
    );
    assert.equal(
      document.querySelectorAll(".recommendation-list article").length,
      8,
    );
    fireEvent.change(
      screen.getByRole("textbox", { name: "Find a programme or saved plan" }),
      { target: { value: "Programme 7" } },
    );
    assert.equal(
      document.querySelectorAll(".recommendation-list article").length,
      1,
    );
    fireEvent.change(
      screen.getByRole("textbox", { name: "Find a programme or saved plan" }),
      { target: { value: "Staff owner" } },
    );
    assert.ok(screen.getByText("Contact facilitator"));
    fireEvent.click(screen.getByRole("button", { name: "Review saved plan" }));
    assert.equal(
      screen.getByLabelText("Assigned staff member").value,
      saved.assigned,
    );
    assert.equal(screen.getByLabelText("Target date").value, saved.targetDate);
    fireEvent.click(
      screen.getByRole("button", { name: "Save planning decision" }),
    );
    await waitFor(() => assert.equal(refreshed, true));
    assert.equal(savedRequest.url, "/api/decisions/" + saved.id);
    const expected = { ...saved };
    delete expected.id;
    assert.deepEqual(savedRequest.body, expected);
  } finally {
    globalThis.fetch = original;
  }
});

test("global filters expand, submit exact filter changes and reset", () => {
  let next;
  render(
    React.createElement(FilterBar, {
      data: dashboard(),
      filters,
      setFilters: (f) => {
        next = f;
      },
    }),
  );
  assert.equal(screen.queryByLabelText("From"), null);
  fireEvent.change(screen.getByLabelText("Reporting period"), {
    target: { value: "Custom range" },
  });
  assert.equal(screen.getByLabelText("Reporting period").value, "Custom range");
  assert.ok(screen.getByLabelText("From"));
  assert.ok(screen.getByLabelText("To"));
  fireEvent.click(screen.getByRole("button", { name: "More filters" }));
  assert.equal(
    screen
      .getByRole("button", { name: "More filters" })
      .getAttribute("aria-expanded"),
    "true",
  );
  fireEvent.change(screen.getByLabelText("Recorded race"), {
    target: { value: "MALAY" },
  });
  assert.equal(next.race, "MALAY");
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  assert.equal(next.race, "");
});
test("administrator gets six core analyses and grouped data tools", async () => {
  const original = globalThis.fetch;
  const empty = {...dashboard(),coverage:{from:null,to:null},summary:{...dashboard().summary,attendance:0}};
  globalThis.fetch=async url=>new Response(JSON.stringify(String(url)==="/api/me"?{username:"administrator",role:"admin"}:empty),{status:200,headers:{"content-type":"application/json"}});
  try {
    render(React.createElement(App));
    await waitFor(()=>assert.ok(screen.getByText("Make every connection count.")));
    assert.ok(screen.getByRole("button",{name:"Import attendance"}));
    const nav=document.querySelector("nav");
    assert.deepEqual([...nav.querySelectorAll(":scope > button")].map(b=>b.textContent.trim()),["Overview","Programme Analysis","Participation Insights","Client Engagement","Participant Needs","SPPB Assessments"]);
    assert.equal(screen.queryByText("Custom Analysis")===null,true);
    assert.equal(screen.queryByRole("button",{name:"Planning",exact:true})===null,true);
    fireEvent.click(screen.getByText("Data & settings"));
    assert.ok(screen.getByRole("button",{name:"Import and manage data"}));
    assert.ok(screen.getByRole("button",{name:"Download reports"}));
    assert.ok(screen.getByRole("button",{name:"Sign out"}));
  } finally {cleanup();globalThis.fetch=original;}
});

test("application displays a useful hosting error and retry instead of a raw JSON parser exception", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response("The page could not be found\nNOT_FOUND", {
      status: 404,
      headers: { "content-type": "text/plain" },
    });
  try {
    render(React.createElement(App));
    await waitFor(() => assert.ok(screen.getByRole("alert")));
    assert.match(
      screen.getByRole("alert").textContent,
      /data service is not deployed or connected/,
    );
    assert.equal(
      screen.getByRole("alert").textContent.includes("Unexpected token"),
      false,
    );
    assert.ok(screen.getByRole("button", { name: "Try again" }));
    assert.equal(screen.queryByText("Make every connection count."), null);
  } finally {
    globalThis.fetch = original;
  }
});

test("demographic shares include unknown people and drill-down keeps the chosen category", () => {
  let chosen;
  render(
    React.createElement(DemographicBars, {
      items: [
        { label: "MALE", value: 1 },
        { label: "UNKNOWN", value: 1 },
      ],
      denominator: 2,
      onSelect: (label) => {
        chosen = label;
      },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Show percentages" }));
  assert.equal(
    screen
      .getByRole("button", { name: "Show counts" })
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.match(
    screen.getByText(/Percentages use all/).textContent,
    /including missing\/unknown/,
  );
  fireEvent.click(screen.getByRole("button", { name: "Filter UNKNOWN" }));
  assert.equal(chosen, "UNKNOWN");
});
test("daily trends and domain portfolio drill-down update the global filters", () => {
  let next;
  render(
    React.createElement(Overview, {
      data: dashboard(),
      filters,
      setFilters: (value) => {
        next = value;
      },
      onProgramme: () => {},
    }),
  );
  fireEvent.change(screen.getByLabelText("Trend interval"), {
    target: { value: "day" },
  });
  assert.equal(next.interval, "day");
  fireEvent.click(screen.getByRole("button", { name: "Physical" }));
  assert.equal(next.domain, "Physical");
  fireEvent.click(
    screen.getByRole("button", { name: "First observed", exact: true }),
  );
  assert.ok(
    screen.getByRole("img", { name: /firstObserved participation over time/ }),
  );
});
test("charts and timing comparisons show explanations instead of single-point trends or sparse heatmaps", () => {
  const data = dashboard();
  render(React.createElement(TrendChart, { rows: data.trends.slice(0, 1) }));
  assert.ok(
    screen.getByText("Not enough historical data to show a meaningful trend."),
  );
  assert.equal(screen.queryByRole("img"), null);
  cleanup();
  render(React.createElement(TimingMatrix, { data }));
  assert.ok(screen.getByText("Not enough comparable time slots yet."));
  assert.equal(screen.queryByRole("table"), null);
});
test("KPI definitions are reachable by keyboard-native disclosures", () => {
  render(React.createElement(KpiDeck, { data: dashboard() }));
  const explanation = screen.getByLabelText(
    "How unique seniors reached is calculated",
  );
  fireEvent.click(explanation);
  assert.ok(explanation.parentElement.hasAttribute("open"));
  assert.ok(screen.getByText(/Distinct participants aged 60/));
});

test("age-band drill-down sends the numeric range expected by the shared API filter", () => {
  let next;
  render(
    React.createElement(Audience, {
      data: dashboard(),
      filters,
      setFilters: (value) => {
        next = value;
      },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: /^Filter 60/ }));
  assert.equal(next.ageBand, "60-69");
});

function operationFixture() {
  return {
    ...operationsReport(
      readData(db),
      defaults,
      filters,
      [],
      { inactivityDays: null },
      "month",
      "2026-10-26",
    ),
    targets: [],
  };
}
test("operations screening uses reported totals and clearly leaves person-level metrics unavailable", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json(operationFixture());
  try {
    render(
      React.createElement(OperationsPage, {
        filters,
        data: dashboard(),
        user: { username: "staff", role: "admin" },
        onProgramme: () => {},
      }),
    );
    await waitFor(() => assert.ok(screen.getByText(/IB = clients/)));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Health Screening Overview",
        exact: true,
      }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Reported monthly totals",
        exact: true,
      }),
    );
    assert.ok(screen.getByText("SPPB Assessment"));
    assert.ok(screen.getByText("Tanita Assessment"));
    assert.equal(screen.getAllByText("Unique people assessed").length, 2);
    assert.ok(screen.getByText(/No assessment totals have been recorded/));
    fireEvent.click(
      screen.getByRole("button", { name: "Record monthly totals" }),
    );
    assert.ok(screen.getByLabelText("SPPB completed assessments"));
    assert.ok(screen.getByLabelText("Reported as of"));
    assert.ok(screen.getByText(/Leave unavailable values blank/));
  } finally {
    globalThis.fetch = original;
  }
});
test("operational report intervals refetch the shared filtered dataset and viewer controls stay read-only", async () => {
  const original = globalThis.fetch,
    requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return Response.json(operationFixture());
  };
  try {
    render(
      React.createElement(OperationsPage, {
        filters: { ...filters, client: "true" },
        data: dashboard(),
        user: { username: "viewer", role: "viewer" },
        onProgramme: () => {},
      }),
    );
    await waitFor(() => assert.ok(screen.getByText(/IB = clients/)));
    assert.equal(
      screen.queryByRole("button", { name: "Set operational target" }),
      null,
    );
    assert.equal(
      screen.queryByRole("button", { name: "Configure inactivity definition" }),
      null,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Operational report", exact: true }),
    );
    fireEvent.change(screen.getByLabelText("Report interval"), {
      target: { value: "week" },
    });
    await waitFor(() =>
      assert.ok(
        requested.some(
          (url) => url.includes("grain=week") && url.includes("client=true"),
        ),
      ),
    );
    assert.ok(screen.getByText(/Reset audience filters to export/));
    assert.equal(
      screen.queryByRole("link", { name: "Export aggregate CSV" }),
      null,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Health Screening Overview",
        exact: true,
      }),
    );
    assert.equal(
      screen.queryByRole("button", { name: "Record monthly totals" }),
      null,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("retired operations navigation returns to Overview without loading specialist data", async () => {
 const original=globalThis.fetch,calls=[];
 const core={...dashboard(),coverage:{from:null,to:null},summary:{...dashboard().summary,attendance:0}};
 globalThis.fetch=async url=>{calls.push(String(url));return Response.json(String(url)==='/api/me'?{username:'Local workspace',role:'admin'}:core);};
 try{render(React.createElement(App,{page:'Operations & Screening'}));await waitFor(()=>assert.ok(screen.getByText('Make every connection count.')));assert.equal(calls.some(u=>u.startsWith('/api/operations')),false);assert.equal(screen.queryByRole('button',{name:'Operations & Screening'})===null,true);}finally{cleanup();globalThis.fetch=original;}
});

test("screening participation switches between daily and monthly unique people without IB/OB columns", () => {
  const report = operationFixture();
  report.activityScreening = {
    activityNames: {
      sppb: "GLOW - SPPB Assessment",
      tanita: "GLOW - Tanita Body Measurements",
    },
    sppb: { people: 2, attendance: 3 },
    tanita: { people: 1, attendance: 1 },
    daily: [
      { label: "2026-05-01", sppbPeople: 2, tanitaPeople: 0 },
      { label: "2026-05-02", sppbPeople: 1, tanitaPeople: 1 },
    ],
    monthly: [{ label: "2026-05", sppbPeople: 2, tanitaPeople: 1 }],
  };
  render(React.createElement(ActivityScreening, { report }));
  const monthly = screen.getByRole("table", {
    name: "Screening activity unique people by month",
  });
  assert.ok(within(monthly).getByRole("row", { name: "2026-05 2 1" }));
  assert.equal(within(monthly).getAllByRole("columnheader").length, 3);
  fireEvent.change(screen.getByLabelText("Screening interval"), {
    target: { value: "day" },
  });
  const daily = screen.getByRole("table", {
    name: "Screening activity unique people by day",
  });
  assert.ok(within(daily).getByRole("row", { name: "2026-05-01 2 0" }));
  assert.ok(within(daily).getByRole("row", { name: "2026-05-02 1 1" }));
  assert.ok(
    screen.getByRole("img", {
      name: "Daily unique SPPB and Tanita participants",
    }),
  );
});

const { PersonalWorkspace, SocialRisk, validTypes } = await tsImport(
  "../src/workspace.tsx",
  import.meta.url,
);
test("personal dashboard saves selected KPIs, chart settings, order and filters and reloads them from the staff account", async () => {
  const original = globalThis.fetch;
  let prefs = { views: [], active: "", template: "Overview" };
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "/api/preferences");
    if (options?.method === "PUT") {
      prefs = JSON.parse(options.body);
      return Response.json({ ok: true });
    }
    return Response.json(prefs);
  };
  const props = {
    data: dashboard(),
    filters,
    setFilters: () => {},
    user: { username: "staff-one", role: "planner" },
  };
  try {
    const first = render(React.createElement(PersonalWorkspace, props));
    fireEvent.click(
      screen.getByRole("button", { name: "Customise My Dashboard" }),
    );
    await waitFor(() =>
      assert.equal(
        screen.getByRole("button", { name: "Save as New View" }).disabled,
        false,
      ),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Male seniors reached" }),
    );
    fireEvent.change(screen.getByLabelText("View name"), {
      target: { value: "Monthly team discussion" },
    });
    fireEvent.change(
      screen.getByRole("combobox", { name: "Chart 1 grouping" }),
      { target: { value: "domain" } },
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "Chart 1 display" }),
      { target: { value: "table" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save as New View" }));
    await waitFor(() => assert.equal(prefs.views.length, 1));
    assert.equal(prefs.views[0].name, "Monthly team discussion");
    assert.equal(prefs.views[0].kpis.includes("male"), false);
    assert.equal(prefs.views[0].charts[0].group, "domain");
    assert.equal(prefs.views[0].charts[0].type, "table");
    assert.deepEqual(prefs.views[0].filters, filters);
    first.unmount();
    render(React.createElement(PersonalWorkspace, props));
    await waitFor(() =>
      assert.ok(
        screen.getByRole("heading", { name: "Monthly team discussion" }),
      ),
    );
    assert.equal(
      screen.getByRole("combobox", { name: "Chart 1 display" }).value,
      "table",
    );
    assert.equal(validTypes("programme").includes("donut"), false);
    assert.equal(validTypes("month").includes("line"), true);
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("viewer risk page never requests sensitive data and protected pages show suppression explanations", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({
      suppressed: true,
      limited: true,
      threshold: 5,
      note: "Protected full cohort",
      categories: [],
      states: [],
    });
  };
  try {
    const viewer = render(
      React.createElement(SocialRisk, {
        user: { username: "viewer", role: "viewer" },
      }),
    );
    assert.match(
      screen.getByText(/restricted to authorised/).textContent,
      /planners/,
    );
    assert.equal(calls, 0);
    viewer.unmount();
    render(
      React.createElement(SocialRisk, {
        user: { username: "planner", role: "planner" },
      }),
    );
    await waitFor(() => assert.ok(screen.getByText(/Breakdown withheld/)));
    assert.ok(screen.getByText(/Raw value 0 does not establish/));
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});

const { NeedsPage, ParticipantEditor } = await tsImport(
  "../src/needs-ui.tsx",
  import.meta.url,
);
const needsDomain = await import("../server/needs-domain.js");
const catalogue = {
  interests: needsDomain.interests,
  needs: needsDomain.needs,
  barriers: needsDomain.barriers,
  informationSources: needsDomain.informationSources,
  needStates: needsDomain.needStates,
  actionStates: needsDomain.actionStates,
};
test("the needs dashboard restricts viewer access and keeps one needs entry without attendance", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({});
  };
  try {
    render(
      React.createElement(NeedsPage, {
        level: "profile",
        filters,
        user: { username: "viewer", role: "viewer" },
        onRefresh: () => {},
      }),
    );
    assert.ok(screen.getByText(/restricted to planners and administrators/));
    assert.equal(calls, 0);
    cleanup();
    const empty = { ...dashboard(), coverage: { from: null, to: null } };
    globalThis.fetch = async (url) =>
      Response.json(
        String(url) === "/api/me"
          ? { username: "Local workspace", role: "admin" }
          : String(url) === "/api/preferences"
            ? { views: [], active: "", template: "Overview" }
            : empty,
      );
    render(React.createElement(App));
    await waitFor(() =>
      assert.ok(screen.getByText("Make every connection count.")),
    );
    assert.ok(screen.getByRole("button",{name:"Participant Needs",exact:true}));
    for(const label of ["Who Are We Serving?","Gaps and Participation Barriers","Detailed action tracker","Programme Alignment","Data Quality and Administration"])
      assert.equal(screen.queryByRole("button",{name:label})===null,true);
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("staff can edit profile sections alongside SPPB history without losing drafts and feedback requires voluntary consent", async () => {
  const original = globalThis.fetch;
  const data = readData(db),
    base = {
      ...data.participants[0],
      livingRaw: "Alone",
      maritalRaw: "SINGLE",
      riskRaw: "0",
    };
  let savedProfile, feedback;
  let revision = 0;
  const detail = () => ({
    base,
    current: base,
    revision,
    details: savedProfile?.details || {},
    updated: null,
    notice: "Latest-known fixture profile.",
    history: needsDomain.participantHistory(data, base.id, "2026-10-26"),
    feedback: [],
  });
  globalThis.fetch = async (url, options) => {
    const path = String(url);
    if (path === "/api/needs/catalogue") return Response.json(catalogue);
    if (path === "/api/participants/lookup")
      return Response.json({ id: base.id });
    if (path.endsWith("/profile")) {
      savedProfile = JSON.parse(options.body);
      revision++;
      return Response.json({ revision });
    }
    if (path.endsWith("/feedback")) {
      feedback = JSON.parse(options.body);
      return Response.json({ id: "saved" });
    }
    if (path === "/api/participants/" + base.id) return Response.json(detail());
    throw Error("Unexpected request " + path);
  };
  try {
    render(React.createElement(ParticipantEditor, { onSaved: () => {} }));
    fireEvent.change(screen.getByLabelText("Exact Member ID"), {
      target: { value: "fixture-member" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find participant" }));
    await waitFor(() => assert.equal(screen.getAllByRole("tab").length, 9));
    fireEvent.click(
      screen.getByRole("tab", { name: "Health and Functional Profile" }),
    );
    fireEvent.change(screen.getByLabelText("Mobility support information"), {
      target: { value: "Participant requested a seated option" },
    });
    fireEvent.click(screen.getByRole('tab',{name:'SPPB Assessments'}));
    assert.ok(screen.getByRole('button',{name:'Open SPPB assessment history'}));
    fireEvent.click(
      screen.getByRole("tab", { name: "Care and Support Needs" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add support need" }));
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Transport assistance" },
    });
    fireEvent.change(screen.getByLabelText("Information state"), {
      target: { value: "Not assessed" },
    });
    fireEvent.click(
      screen.getByRole("tab", { name: "Interests and Programme Preferences" }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Games" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Arts and crafts" }));
    fireEvent.click(screen.getByRole("tab", { name: "Staff Follow-Up" }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Follow-up required" }),
    );
    fireEvent.change(screen.getByLabelText("Assigned staff member"), {
      target: { value: "Assigned planner" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Review and save profile" }),
    );
    await waitFor(() => assert.ok(savedProfile));
    assert.equal(
      savedProfile.details.health.mobility,
      "Participant requested a seated option",
    );
    assert.equal(savedProfile.details.needs[0].status, "Not assessed");
    assert.deepEqual(savedProfile.details.preferences.interests, [
      "Games",
      "Arts and crafts",
    ]);
    assert.equal(savedProfile.details.followUp.assigned, "Assigned planner");
    assert.equal(savedProfile.effectiveDate, "");
    assert.equal(savedProfile.revision, 0);
    await waitFor(() =>
      assert.equal(
        screen.getByRole("button", { name: "Review and save profile" })
          .disabled,
        false,
      ),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Collect voluntary survey / staff feedback",
      }),
    );
    assert.equal(
      screen.getByRole("button", { name: "Review and save feedback" }).disabled,
      true,
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Responses are voluntary/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Review and save feedback" }),
    );
    await waitFor(() => assert.ok(feedback));
    assert.equal(feedback.consent, true);
    assert.equal(feedback.method, "survey");
    assert.deepEqual(feedback.preferences, {});
    assert.deepEqual(feedback.barriers, []);
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("data management requires a preview and typed confirmation, supports cancel and offers a reviewed undo", async () => {
  const original = globalThis.fetch;
  const counts = {
    attendance: 12,
    participants: 5,
    programmes: 2,
    sessions: 3,
    profiles: 2,
    feedback: 1,
    actions: 1,
    registryRows: 0,
    assessments: 0,
    targets: 0,
  };
  const calls = [],
    changes = [];
  const inventory = {
    counts,
    imports: [
      { id: 1, created: "2026-11-03T02:00:00Z", imported: 12, remaining: 12 },
    ],
    backups: [],
  };
  globalThis.fetch = async (url, options) => {
    const path = String(url),
      body = options?.body ? JSON.parse(options.body) : null;
    calls.push({ path, body });
    if (path === "/api/data-management") return Response.json(inventory);
    if (path.endsWith("/preview"))
      return Response.json({
        id: "review",
        operation: body.operation || "delete",
        selection: body,
        counts: {
          ...counts,
          ...(body.operation === "restore"
            ? {}
            : {
                participants: 0,
                profiles: 0,
                programmes: 0,
                feedback: 0,
                actions: 0,
              }),
        },
        current: counts,
        affectedPeople: 5,
        confirmation:
          body.operation === "restore" ? "RESTORE DATA" : "DELETE ATTENDANCE",
      });
    if (path.endsWith("/confirm"))
      return Response.json({ operation: "delete", backupId: "saved-recovery" });
    throw Error("Unexpected request " + path);
  };
  try {
    render(
      React.createElement(DataManagement, {
        onImport: () => {},
        onDefinitions: () => {},
        onReporting: () => {},
        onChanged: (message) => changes.push(message),
      }),
    );
    await waitFor(() =>
      assert.ok(screen.getByRole("button", { name: "Choose data to delete" })),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Choose data to delete" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: /All attendance/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review deletion" }));
    await waitFor(() =>
      assert.ok(screen.getByRole("dialog", { name: "Review data deletion" })),
    );
    assert.equal(
      screen.getByRole("button", { name: "Delete selected data" }).disabled,
      true,
    );
    assert.equal(
      calls.some((c) => c.path.endsWith("/confirm")),
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    assert.equal(screen.queryByRole("dialog"), null);
    assert.equal(
      calls.some((c) => c.path.endsWith("/confirm")),
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Review deletion" }));
    await waitFor(() => assert.ok(screen.getByRole("dialog")));
    fireEvent.change(
      screen.getByLabelText("Type DELETE ATTENDANCE to confirm"),
      { target: { value: "DELETE ATTENDANCE" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Delete selected data" }),
    );
    await waitFor(() => assert.ok(changes.length));
    assert.equal(
      calls.find((c) => c.path.endsWith("/confirm")).body.confirmation,
      "DELETE ATTENDANCE",
    );
    assert.equal(screen.queryByRole("dialog"), null);
    fireEvent.click(screen.getByRole("button", { name: "Review undo" }));
    await waitFor(() =>
      assert.ok(screen.getByRole("dialog", { name: "Review data restore" })),
    );
    assert.equal(
      screen.getByRole("button", { name: "Restore data" }).disabled,
      true,
    );
    assert.equal(
      calls.findLast(
        (c) => c.path.endsWith("/preview") && c.body?.operation === "restore",
      ).body.backupId,
      "saved-recovery",
    );
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("data management shows an empty state and requires a separate confirmation to permanently delete a backup", async () => {
  const original = globalThis.fetch;
  let deletion;
  const emptyCounts = {
    attendance: 0,
    participants: 0,
    programmes: 0,
    sessions: 0,
    profiles: 0,
    feedback: 0,
    actions: 0,
    registryRows: 0,
    assessments: 0,
    targets: 0,
  };
  globalThis.fetch = async (url, options) => {
    if (options?.method === "DELETE") {
      deletion = JSON.parse(options.body);
      return Response.json({ ok: true });
    }
    return Response.json({
      counts: emptyCounts,
      imports: [],
      backups: [
        {
          id: "backup",
          created: "2026-11-03T02:00:00Z",
          reason: "Before deleting attendance",
          attendance: 12,
          restorable: true,
        },
      ],
    });
  };
  try {
    render(
      React.createElement(DataManagement, {
        onImport: () => {},
        onDefinitions: () => {},
        onReporting: () => {},
        onChanged: () => {},
      }),
    );
    await waitFor(() =>
      assert.ok(screen.getByText("No attendance imports yet")),
    );
    fireEvent.click(screen.getByRole("button", { name: /Backups/ }));
    assert.equal(
      screen.getByRole("link", { name: "Download" }).getAttribute("href"),
      "/api/backups/backup",
    );
    fireEvent.click(screen.getByRole("button", { name: /Delete backup from/ }));
    assert.equal(
      screen.getByRole("button", { name: "Delete backup permanently" })
        .disabled,
      true,
    );
    fireEvent.change(screen.getByLabelText("Type DELETE BACKUP to confirm"), {
      target: { value: "DELETE BACKUP" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Delete backup permanently" }),
    );
    await waitFor(() => assert.ok(deletion));
    assert.equal(deletion.confirmation, "DELETE BACKUP");
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
function clientFixtureReport() {
  const people = Array.from({ length: 20 }, (_, i) => ({
    id: "client-" + i,
    memberId: "C" + i,
    age: 75,
    gender: "MALE",
    race: "MALAY",
    cfs: "1-3",
    riskRaw: "0",
    livingRaw: "Alone",
    blockRaw: "101",
    client: true,
    membershipStatus: "Active",
  }));
  return clientReport(
    {
      data: {
        participants: people,
        programmes: [],
        sessions: [],
        attendance: [],
      },
      profiles: [],
      feedback: [],
      registry: people.map((p) => ({
        participant_id: p.id,
        snapshot: CLIENT_SNAPSHOT,
        details: JSON.stringify(p),
      })),
      settings: {
        ...defaults,
        registry: {
          type: "clients",
          complete: true,
          snapshot: CLIENT_SNAPSHOT,
          asOf: "2026-11-03",
        },
      },
    },
    {},
    "2026-11-03",
  );
}
test("client engagement denies viewers without requesting client data and saves selected cards and comparisons independently", async () => {
  const original = globalThis.fetch;
  let requests = 0,
    reportRequests = 0,
    saved;
  globalThis.fetch = async (url, options) => {
    requests++;
    if (String(url) === "/api/clients/preferences") {
      if (options?.method === "PUT") {
        saved = JSON.parse(options.body);
        return Response.json({ ok: true });
      }
      return Response.json({ views: [], sharedTemplates: [] });
    }
    if (String(url) === "/api/clients/report") {
      reportRequests++;
      return Response.json(clientFixtureReport());
    }
    throw Error("Unexpected request " + url);
  };
  try {
    const viewer = render(
      React.createElement(ClientEngagement, {
        user: { username: "viewer", role: "viewer" },
        initialFilters: filters,
        onChanged: () => {},
      }),
    );
    assert.ok(screen.getByText(/restricted to authorised planners/));
    assert.equal(requests, 0);
    viewer.unmount();
    const planner = render(
      React.createElement(ClientEngagement, {
        user: { username: "planner", role: "planner" },
        initialFilters: filters,
        onChanged: () => {},
      }),
    );
    await waitFor(() =>
      assert.ok(screen.getAllByText("Registered clients").length > 0),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Customise client view" }),
    );
    fireEvent.change(screen.getByLabelText("Ready-made client view"), {
      target: { value: "Living Arrangement Analysis" },
    });
    fireEvent.change(screen.getByLabelText("New client view name"), {
      target: { value: "Weekly living review" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save as new client view" }),
    );
    await waitFor(() => assert.ok(saved));
    assert.equal(saved.views[0].name, "Weekly living review");
    assert.deepEqual(saved.views[0].charts, ["living"]);
    assert.ok(saved.views[0].kpis.includes("livingAloneNoAttendance"));
    await waitFor(() =>
      assert.equal(
        screen.queryByText("Calculating linked client participation…"),
        null,
      ),
    );
    const beforeRefresh = reportRequests;
    planner.rerender(
      React.createElement(ClientEngagement, {
        user: { username: "planner", role: "planner" },
        initialFilters: filters,
        dataRevision: 1,
        onChanged: () => {},
      }),
    );
    await waitFor(() => assert.ok(reportRequests > beforeRefresh));
    assert.equal(
      screen.queryByRole("button", {
        name: "Share administrator client template",
      }),
      null,
    );
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test('client summary removes recency cards from legacy drafts, saved views and customisation',async()=>{
 const original=globalThis.fetch,legacy={id:'legacy',name:'Legacy client view',filters:{...filters,asOf:'2026-11-19'},kpis:['registered','attending','active','inactive'],charts:[],display:{}};
 globalThis.fetch=async url=>String(url)==='/api/clients/preferences'?Response.json({draft:legacy,views:[legacy],sharedTemplates:[{...legacy,id:'shared'}]}):Response.json(clientFixtureReport());
 try{
  render(React.createElement(ClientEngagement,{user:{username:'planner',role:'planner'},initialFilters:filters,onChanged:()=>{}}));
  await waitFor(()=>assert.equal(document.querySelectorAll('.client-kpis article').length,2));
  const cards=()=>[...document.querySelectorAll('.client-kpis article > span')].map(e=>e.textContent);
  assert.deepEqual(cards(),['Registered clients','Clients who attended']);
  fireEvent.click(screen.getByRole('button',{name:'Customise client view'}));
  assert.equal(screen.queryByRole('checkbox',{name:'Active clients'})===null,true);assert.equal(screen.queryByRole('checkbox',{name:'Previously observed, now inactive'})===null,true);
  fireEvent.change(screen.getByLabelText('Saved client views'),{target:{value:'legacy'}});assert.deepEqual(cards(),['Registered clients','Clients who attended']);
  fireEvent.change(screen.getByLabelText('Shared administrator client templates'),{target:{value:'shared'}});assert.deepEqual(cards(),['Registered clients','Clients who attended']);
 }finally{cleanup();globalThis.fetch=original;}
});

test("client registry UI reviews conflicts and requires staff review before confirmation", async () => {
  const original = globalThis.fetch,
    originalFormData = globalThis.FormData;
  let confirmed;
  globalThis.FormData = dom.window.FormData;
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith("/preview"))
      return Response.json({
        id: "registry-preview",
        rows: 2,
        matched: 1,
        newProfiles: 1,
        clients: 2,
        withinBoundary: 2,
        missingLiving: 0,
        enrichments: 1,
        omitted: 1,
        duplicates: 0,
        issues: [],
        conflicts: [
          {
            key: "gender-key",
            memberId: "C1",
            label: "Gender",
            existing: "MALE",
            incoming: "FEMALE",
            protectedReview: false,
            source: "Attendance profile",
          },
        ],
        note: "Attendance preserved",
      });
    confirmed = JSON.parse(options.body);
    return Response.json({ created: 1, changed: 1, conflictsKept: 0 });
  };
  try {
    render(React.createElement(ClientRegistryImport, { onSaved: () => {} }));
    assert.ok(screen.getByText(/updated client registry layout/));
    assert.ok(screen.getByText(/Is Client and Within Boundary are no longer required/));
    assert.ok(screen.getByText(/Date of Admission \(A\)/));
    const file = new dom.window.File(["fixture"], "registry.xlsx");
    fireEvent.change(screen.getByLabelText("Client registry file"), {
      target: { files: [file] },
    });
    fireEvent.submit(
      screen.getByLabelText("Client registry file").closest("form"),
    );
    await waitFor(() =>
      assert.ok(
        screen.getByRole("button", { name: "Confirm client registry" }),
      ),
    );
    assert.equal(
      screen.getByRole("button", { name: "Confirm client registry" }).disabled,
      true,
    );
    assert.ok(screen.getByText(/previously registered clients are absent/));
    assert.ok(screen.getByText(/2 client records/));
    assert.equal(screen.queryByText(/2 within boundary/), null);
    fireEvent.click(screen.getByLabelText("Approve Gender for C1"));
    fireEvent.click(screen.getByLabelText(/I reviewed the matches/));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm client registry" }),
    );
    await waitFor(() => assert.ok(confirmed));
    assert.deepEqual(confirmed.approvedFields, ["gender-key"]);
    assert.equal(confirmed.complete, false);
  } finally {
    cleanup();
    globalThis.fetch = original;
    globalThis.FormData = originalFormData;
  }
});
test('SPPB UI keeps imported out-of-range scores pending and loads a member history only after selection', async () => {
  const { SppbAssessments } = await tsImport('../src/sppb-ui.tsx', import.meta.url);
  const original = globalThis.fetch;
  const requested = [];
  const assessment = { id:'assessment', date:'2026-10-28', original:{balance:4,gait:8,chair:4,total:16}, standard:null, scoringVersion:null, validation:'Imported SPPB score, scoring validation pending', sourceDefinition:'caritahub-export-unverified', location:'Unknown', source:'sppb.xlsx', sourceRow:2, warnings:['Recorded scores do not meet standard SPPB ranges or sum'], raw:[], review:{revision:0,disposition:'unresolved'} };
  const member = { id:'member',memberId:'SPPB-TEST-001',centres:['glow_bukit_batok'],count:1,distinctDates:1,latestDate:assessment.date,latest:assessment,previous:null,delta:null,change:'Validation required',followup:{status:'Follow-up interval not configured',due:null,days:22},followupTask:null };
  globalThis.fetch = async url => {
    requested.push(String(url));
    if(String(url).includes('/api/sppb/members/'))return Response.json({...member,records:[assessment],participation:{from:null,to:null,sessions:0,programmes:[],domains:[],eventTypes:[]}});
    return Response.json({recordedScores:[{sourceDefinition:'caritahub-export-unverified',total:16,members:1}],summary:{eligible:1,assessed:1,coverage:null,repeated:0,latest:assessment.date,due:0,comparable:0,increased:0,unchanged:0,decreased:0,review:1},rows:[member],total:1,page:1,monthly:[],intervalMonths:null,note:'Verified client population only.'});
  };
  try {
    render(React.createElement(SppbAssessments,{user:{username:'Planner',role:'planner'}}));
    fireEvent.change(screen.getByLabelText('SPPB view'),{target:{value:'Latest assessments'}});
    await waitFor(()=>assert.ok(screen.getByRole('button',{name:'SPPB-TEST-001'})));
    assert.equal(requested.some(url=>url.includes('/members/')),false);
    assert.ok(screen.getByText('Recorded score analysis'));
    assert.ok(screen.getByText('Imported score'));
    assert.equal(screen.queryByText('Validated difference'),null);
    fireEvent.click(screen.getByRole('button',{name:'SPPB-TEST-001'}));
    await waitFor(()=>assert.ok(screen.getByRole('dialog',{name:'Member SPPB assessment history'})));
    await waitFor(()=>assert.ok(screen.getByRole('img',{name:'Original imported SPPB scores over time'})));
    assert.equal(screen.queryByRole('img',{name:/Validated SPPB total scores/}),null);
    fireEvent.click(screen.getByRole('button',{name:'Close history'}));
    assert.equal(screen.queryByRole('dialog'),null);
  } finally { cleanup(); globalThis.fetch=original; }
});
test('SPPB import requires only preview and confirm, keeps settings optional and opens analysis after saving',async()=>{
  const {SppbAssessments}=await tsImport('../src/sppb-ui.tsx',import.meta.url);
  const original=globalThis.fetch,originalFormData=globalThis.FormData;
  let savedConfig,confirmed;
  globalThis.FormData=dom.window.FormData;
  globalThis.fetch=async(url,options={})=>{
    const path=String(url);
    if(path.includes('/configuration')){savedConfig=JSON.parse(options.body);return Response.json({ok:true});}
    if(path.includes('/review'))return Response.json({rows:[],total:0,unmatchedMembers:0,conflicts:0,config:{revision:1,intervalMonths:6,approachDays:30,definitions:[]},batches:[]});
    if(path.includes('/import/preview'))return Response.json({id:'simple-import',rows:2,matchedMembers:1,unmatchedMembers:1,newRecords:2,scoringWarnings:1,conflicts:0,missingDates:0,matchedMemberIds:['MATCHED'],unmatchedMemberIds:['UNMATCHED']});
    if(path.includes('/import/confirm')){confirmed=JSON.parse(options.body);return Response.json({inserted:2,matchedMembers:1,unmatchedMembers:1});}
    return Response.json({summary:null,rows:[],total:0,monthly:[],intervalMonths:6});
  };
  try{
    render(React.createElement(SppbAssessments,{user:{username:'Admin',role:'admin'},initialSection:'Data quality & import'}));
    await waitFor(()=>assert.ok(screen.getByText('Optional settings')));
    const settings=screen.getByText('Optional settings').closest('details');
    assert.equal(settings.open,false);
    settings.open=true;
    assert.equal(screen.getByLabelText('Scoring approval evidence').required,false);
    fireEvent.change(screen.getByLabelText('Reassessment interval (months)'),{target:{value:'12'}});
    fireEvent.submit(screen.getByRole('button',{name:'Save settings'}).closest('form'));
    await waitFor(()=>assert.ok(savedConfig));
    assert.equal(savedConfig.intervalMonths,12);assert.deepEqual(savedConfig.definitions,[]);
    const file=new dom.window.File(['fixture'],'sppb.xlsx');
    fireEvent.change(screen.getByLabelText('SPPB workbook'),{target:{files:[file]}});
    fireEvent.submit(screen.getByRole('button',{name:'Preview SPPB assessments'}).closest('form'));
    await waitFor(()=>assert.ok(screen.getByRole('button',{name:'Confirm SPPB import'})));
    assert.equal(screen.getByRole('button',{name:'Confirm SPPB import'}).disabled,false);
    fireEvent.click(screen.getByRole('button',{name:'Confirm SPPB import'}));
    await waitFor(()=>assert.ok(confirmed));
    assert.deepEqual(confirmed,{id:'simple-import',confirmed:true});
    await waitFor(()=>assert.equal(screen.getByLabelText('SPPB view').value,'Overview'));
    assert.ok(screen.getByText(/Imported 2 new assessment records/));
  }finally{cleanup();globalThis.fetch=original;globalThis.FormData=originalFormData;}
});

test('SPPB review timeout does not block import and a timed-out confirmation retries the same preview',async()=>{
 const {SppbAssessments}=await tsImport('../src/sppb-ui.tsx',import.meta.url);
 const original=globalThis.fetch,originalFormData=globalThis.FormData;globalThis.FormData=dom.window.FormData;
 let previews=0;const confirmations=[];
 globalThis.fetch=async(url,options={})=>{
  const path=String(url);
  if(path.includes('/review'))return Response.json({error:'Review unavailable'},{status:504});
  if(path.includes('/import/preview')){previews++;return Response.json({id:'recover-sppb',rows:666,matchedMembers:284,unmatchedMembers:113,newRecords:666,scoringWarnings:139,conflicts:69,missingDates:1,matchedMemberIds:[],unmatchedMemberIds:[]});}
  if(path.includes('/import/confirm')){confirmations.push(JSON.parse(options.body));return confirmations.length===1?Response.json({error:'Save response unavailable'},{status:504}):Response.json({inserted:666,matchedMembers:284,unmatchedMembers:113,replayed:true});}
  return Response.json({summary:null,rows:[],total:0,monthly:[],intervalMonths:6});
 };
 try{
  render(React.createElement(SppbAssessments,{user:{username:'Admin',role:'admin'},initialSection:'Data quality & import'}));
  await waitFor(()=>assert.ok(screen.getByText(/Assessment review could not be loaded/)));assert.equal(screen.queryByRole('alert'),null);
  fireEvent.change(screen.getByLabelText('SPPB workbook'),{target:{files:[new dom.window.File(['fixture'],'sppb.xlsx')]}});
  fireEvent.submit(screen.getByRole('button',{name:'Preview SPPB assessments'}).closest('form'));
  await waitFor(()=>assert.ok(screen.getByRole('button',{name:'Confirm SPPB import'})));fireEvent.click(screen.getByRole('button',{name:'Confirm SPPB import'}));
  await waitFor(()=>assert.match(screen.getByRole('alert').textContent,/Keep this preview/));
  fireEvent.click(screen.getByRole('button',{name:'Confirm SPPB import'}));await waitFor(()=>assert.equal(confirmations.length,2));
  await waitFor(()=>assert.equal(screen.queryByRole('button',{name:'Confirm SPPB import'}),null));assert.equal(previews,1);assert.deepEqual(confirmations,[{id:'recover-sppb',confirmed:true},{id:'recover-sppb',confirmed:true}]);assert.equal(screen.queryByRole('alert'),null);
 }finally{cleanup();globalThis.fetch=original;globalThis.FormData=originalFormData;}
});
test("client follow-up keeps clinical classifications out of the default table and records sourced voluntary feedback without sending messages", async () => {
  const original = globalThis.fetch;
  let contact;
  const followupQueries = [];
  const row = {
    id: "client-0",
    memberId: "C0",
    age: 75,
    living: "Alone",
    block: "101",
    last: null,
    status: "no-history",
    attendance: 0,
    followUp: "Not contacted",
    assigned: "",
    lastContact: null,
    profileRevision: 0,
    membershipRevision: 1,
  };
  globalThis.fetch = async (url, options) => {
    const path = String(url);
    if (path === "/api/clients/preferences")
      return Response.json({ views: [] });
    if (path === "/api/clients/report")
      return Response.json(clientFixtureReport());
    if (path === "/api/clients/followups") {
      followupQueries.push(JSON.parse(options.body));
      return Response.json({
        rows: [row],
        total: 1,
        notice: "Authorised staff only",
      });
    }
    if (path.endsWith("/source"))
      return Response.json({
        current: { membershipStatus: "Active", revision: 1, fieldSources: {} },
        contacts: [],
      });
    if (path === "/api/needs/catalogue")
      return Response.json({
        interests: [],
        needs: [],
        barriers: [],
        informationSources: ["Staff-observed", "Participant-reported"],
        needStates: [],
        actionStates: [],
      });
    if (path === "/api/participants/client-0")
      return Response.json({
        base: {
          id: row.id,
          age: 75,
          gender: "MALE",
          race: "MALAY",
          client: true,
          boundary: true,
        },
        current: {},
        details: {},
        revision: 0,
        history: {
          attendance: 0,
          programmes: 0,
          domains: 0,
          sessions: 0,
          first: null,
          last: null,
          status: "No recorded attendance",
          rows: [],
        },
        feedback: [],
      });
    if (path.endsWith("/contact")) {
      contact = JSON.parse(options.body);
      return Response.json({ ok: true });
    }
    throw Error("Unexpected request " + path);
  };
  try {
    render(
      React.createElement(ClientEngagement, {
        user: { username: "planner", role: "planner" },
        initialFilters: filters,
        onChanged: () => {},
      }),
    );
    await waitFor(() =>
      assert.ok(screen.getAllByText("Registered clients").length > 0),
    );
    fireEvent.change(screen.getByLabelText('Client engagement view'),{target:{value:'followups'}});
    await waitFor(() =>
      assert.ok(screen.getByRole("button", { name: "Open follow-up" })),
    );
    const requestsBeforeSearch = followupQueries.length;
    const search = screen.getByPlaceholderText("Search saved client records");
    fireEvent.change(search, { target: { value: "C" } });
    fireEvent.change(search, { target: { value: "C00" } });
    fireEvent.change(search, { target: { value: "C0" } });
    assert.ok(
      screen.getByRole("button", { name: "Open follow-up" }),
      "Existing rows should remain visible during search",
    );
    await waitFor(() => assert.equal(followupQueries.at(-1).search, "C0"));
    assert.equal(
      followupQueries.length,
      requestsBeforeSearch + 1,
      "Typing should produce only the final search request",
    );
    assert.equal(screen.queryByRole("columnheader", { name: "CFS" }), null);
    assert.equal(screen.queryByRole("columnheader", { name: "SRF" }), null);
    fireEvent.click(screen.getByRole("button", { name: "Open follow-up" }));
    await waitFor(() =>
      assert.ok(screen.getByRole("dialog", { name: "Client follow-up · C0" })),
    );
    fireEvent.change(screen.getByLabelText("Contact outcome"), {
      target: { value: "Follow-up required" },
    });
    fireEvent.change(screen.getByLabelText("Information source"), {
      target: { value: "Participant-reported" },
    });
    fireEvent.click(screen.getByLabelText("Lack of programme awareness"));
    fireEvent.click(screen.getByLabelText(/I have permission to record/));
    fireEvent.click(
      screen.getByRole("button", { name: "Save reviewed contact" }),
    );
    await waitFor(() => assert.ok(contact));
    assert.equal(contact.source, "Participant-reported");
    assert.deepEqual(contact.barriers, ["Lack of programme awareness"]);
    assert.equal(contact.profileRevision, 0);
    assert.equal(contact.permission, true);
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});
test("outreach action forms keep missing stage counts blank and save staff-reviewed planning rather than sending messages", async () => {
  const original = globalThis.fetch;
  const report = needsDomain.needsAnalysis(
    readData(db),
    [],
    [],
    [],
    defaults,
    {},
    "2026-10-26",
  );
  let saved;
  globalThis.fetch = async (url, options) => {
    const path = String(url);
    if (path.startsWith("/api/needs/overview")) return Response.json(report);
    if (path === "/api/needs/actions") return Response.json([]);
    if (path.startsWith("/api/needs/actions/") && options?.method === "PUT") {
      saved = JSON.parse(options.body);
      return Response.json({ revision: 1 });
    }
    throw Error("Unexpected request " + path);
  };
  try {
    render(
      React.createElement(NeedsPage, {
        level: "actions",
        filters,
        user: { username: "planner", role: "planner" },
        onRefresh: () => {},
      }),
    );
    await waitFor(() =>
      assert.ok(
        screen.getByRole("button", { name: "Create targeted outreach plan" }),
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Create targeted outreach plan" }),
    );
    assert.ok(screen.getByRole("dialog", { name: "Review planning action" }));
    fireEvent.change(screen.getByLabelText("Action title"), {
      target: { value: "Review stated language preferences" },
    });
    fireEvent.change(screen.getByLabelText("Staff owner"), {
      target: { value: "Planner" },
    });
    assert.equal(screen.getByLabelText("Number attended").value, "");
    fireEvent.click(
      screen.getByRole("button", { name: "Save reviewed action" }),
    );
    await waitFor(() => assert.ok(saved));
    assert.equal(saved.kind, "outreach");
    assert.equal(saved.owner, "Planner");
    assert.equal(saved.attended, null);
    assert.equal(saved.contacted, null);
    assert.equal(saved.status, "Proposed");
  } finally {
    cleanup();
    globalThis.fetch = original;
  }
});


test("programme classification table keeps secondary labels on one metric row and paginates without losing programmes", async () => {
  const {ProgrammeClassificationTable} = await tsImport('../src/programme-classification-table.tsx', import.meta.url);
  const rows = Array.from({length:25}, (_, i) => ({id:String(i),name:`Programme ${String(i).padStart(2,'0')}`,primaryDomain:'Physical',subDomains:['Learning','Social & Cognitive'],sessions:2,unique:10,repeat:10,averageSessions:2}));
  try {
    render(React.createElement(ProgrammeClassificationTable,{rows}));
    const table = screen.getByRole('table',{name:'Programme Domains'});
    assert.ok(within(table).getByRole('columnheader',{name:'Domains'}));
    assert.equal(within(table).queryByRole('columnheader',{name:'Primary Domain'}),null);
    assert.equal(within(table).getAllByRole('row').length,21);
    const first = within(table).getByRole('rowheader',{name:'Programme 00'}).closest('tr');
    assert.deepEqual([...first.querySelectorAll('.badge')].map(b=>b.textContent),['Physical','Cognitive','Learning','Social']);
    assert.equal(within(first).getAllByRole('cell').length,5);
    fireEvent.click(screen.getByRole('button',{name:'Next classifications'}));
    assert.equal(within(table).getAllByRole('row').length,6);
    assert.ok(screen.getByText('Programme 24'));
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Programme 03'}});
    assert.equal(within(table).getAllByRole('row').length,2);
    assert.ok(screen.getByText('Programme 03'));
    cleanup();
    render(React.createElement(EventTypePresentation,{report:{period:{from:'2026-10-01',to:'2026-10-31'},target:'seniors',programmeClassifications:rows,findings:[],alignment:'Feedback needed',limitations:[]}}));
    assert.equal(screen.getAllByRole('table').length,4);
    assert.equal(screen.getAllByRole('rowheader').length,25);
    assert.equal(screen.queryByRole('searchbox'),null);
    assert.ok(screen.getByText('Programme 24'));
  } finally {cleanup();}
});

const {ConfigurationCentre}=await tsImport('../src/configuration-centre.tsx',import.meta.url);
test('configuration requires review and confirmation, invalidates changed forms, and labels disconnected sync honestly',async()=>{
 const original=globalThis.fetch;let confirmed=0;
 const configuration={settings:{...defaults,cfsMappings:{},livingGroups:{},domainGroups:{}},configuration:{version:1,rules:[],qualityWarnings:{cfs:true},sync:{categories:['attendance'],mode:'all',from:'',to:''}},personal:{},templates:['Monthly Centre Performance'],caritaHub:{connected:false,note:'Not connected'}};
 globalThis.fetch=async(url,options)=>{const path=new URL(String(url),'http://localhost').pathname;let value;
  if(path==='/api/configuration')value=configuration;
  else if(path.endsWith('/activities'))value={rows:[{id:'a',name:'GLOW Admin',domain:'Others',eventTypes:[],sessions:1,attendance:3,unique:2,status:'Included',rules:[],pending:[]}],total:1,pages:1};
  else if(path.endsWith('/preview'))value={id:'preview',version:1,nextVersion:2,matched:[{id:'a',name:'GLOW Admin'}],impact:{before:{summary:{unique:3,attendance:4},rankings:[],clientMetrics:null},after:{summary:{unique:2,attendance:2},rankings:[],clientMetrics:null,note:'Source retained'}},note:'Only approved IDs.'};
  else if(path.endsWith('/confirm')){confirmed++;value={status:'Approved'};}
  else throw Error('Unexpected '+path+' '+options?.method);
  return new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
 };
 try{
  setCentreContext(CENTRES[0]);
  render(React.createElement(ConfigurationCentre,{centre:CENTRES[0],centres:CENTRES,user:{username:'admin',role:'admin'},onChanged:()=>{},onReturn:()=>{}}));
  await screen.findByRole('checkbox',{name:'Select GLOW Admin'});
  fireEvent.click(screen.getByRole('checkbox',{name:'Select GLOW Admin'}));
  fireEvent.click(screen.getByRole('button',{name:'Preview Matches & Impact'}));
  const approve=await screen.findByRole('button',{name:'Approve reporting configuration'});
  assert.equal(approve.disabled,true);
  fireEvent.click(screen.getByRole('checkbox',{name:/I reviewed the impact/}));
  assert.equal(approve.disabled,false);
  fireEvent.change(screen.getByLabelText('Additional explanation (optional)'),{target:{value:'Changed after preview'}});
  assert.equal(approve.disabled,true);
  assert.equal(confirmed,0);
  fireEvent.click(screen.getByRole('tab',{name:'CaritaHub Sync Settings'}));
  assert.ok(screen.getByText('Not connected'));
  assert.equal(screen.queryByRole('button',{name:/sync now/i}),null);
 }finally{cleanup();globalThis.fetch=original;setCentreContext(null);}
});

test('large attendance previews show total warning counts and download every issue page',async()=>{
 const {ImportDialog}=await tsImport('../src/main.tsx',import.meta.url);
 const original=globalThis.fetch,originalForm=globalThis.FormData,originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalClick=dom.window.HTMLAnchorElement.prototype.click;
 let blob;const pages=[];
 globalThis.FormData=dom.window.FormData;URL.createObjectURL=b=>{blob=b;return 'blob:test-download';};URL.revokeObjectURL=()=>{};dom.window.HTMLAnchorElement.prototype.click=()=>{};
 const preview={id:'large',classificationRevision:2,centreCounts:{glow_bukit_batok:3},rawRows:3,ready:3,duplicates:0,invalid:0,skipped:0,issues:[{row:2,message:'First issue'}],issueCount:3,preview:[],reference:{},expectedReference:{},variants:[]};
 globalThis.fetch=async url=>{const u=new URL(String(url),'http://localhost');if(u.pathname==='/api/import/preview')return Response.json(preview);assert.equal(u.pathname,'/api/centres/import/issues');assert.equal(u.searchParams.get('revision'),'2');const page=Number(u.searchParams.get('page'));pages.push(page);return Response.json({issues:page===1?[{row:2,message:'First issue'},{row:3,message:'Second issue'}]:[{row:4,message:'Final issue'}],pages:2});};
 try{
  setCentreContext(CENTRES[0]);render(React.createElement(ImportDialog,{onClose:()=>{},onDone:()=>{}}));
  fireEvent.submit(screen.getByRole('button',{name:'Preview import'}).closest('form'));
  await screen.findByText(/3 issues & warnings/);
  fireEvent.click(screen.getByRole('button',{name:'Download row issues'}));
  await waitFor(()=>assert.ok(blob));assert.deepEqual(pages,[1,2]);const text=await blob.text();assert.match(text,/First issue/);assert.match(text,/Final issue/);assert.equal(text.split('\r\n').length,4);
 }finally{cleanup();setCentreContext(null);globalThis.fetch=original;globalThis.FormData=originalForm;URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;dom.window.HTMLAnchorElement.prototype.click=originalClick;}
});

test('large confirmation reports progress, preserves the reviewed preview on timeout, and resumes to the final receipt',async()=>{
 const {ImportDialog}=await tsImport('../src/main.tsx',import.meta.url);
 const original=globalThis.fetch,originalForm=globalThis.FormData;globalThis.FormData=dom.window.FormData;let step=0;const sent=[];
 const preview={id:'reviewed-batch',classificationRevision:1,centreCounts:{glow_bukit_batok:4501},rawRows:4501,ready:4501,duplicates:0,invalid:0,skipped:0,issues:[],preview:[],reference:{},expectedReference:{},variants:[]};
 globalThis.fetch=async(url,options)=>{
  const u=new URL(String(url),'http://localhost');if(u.pathname==='/api/import/preview')return Response.json(preview);
  assert.equal(u.pathname,'/api/import/confirm');const body=JSON.parse(options.body);sent.push(body);step++;
  if(step===1)return Response.json({pending:true,centreId:'glow_bukit_batok',processedRows:2000,totalRows:4501});
  if(step===2)return Response.json({error:'timeout'},{status:504});
  if(step===3)return Response.json({pending:true,centreId:'glow_bukit_batok',processedRows:4000,totalRows:4501});
  return Response.json({imported:4501,centres:{glow_bukit_batok:{imported:4501}}});
 };
 try{
  setCentreContext(CENTRES[0]);render(React.createElement(ImportDialog,{onClose:()=>{},onDone:()=>{}}));
  fireEvent.submit(screen.getByRole('button',{name:'Preview import'}).closest('form'));
  fireEvent.click(await screen.findByRole('checkbox',{name:/I reviewed the preview/}));
  fireEvent.click(screen.getByRole('button',{name:/Confirm 4501 entries/}));
  await screen.findByText(/The import response timed out/);
  assert.match(screen.getByRole('status').textContent,/2,000 of 4,501/);
  fireEvent.click(screen.getByRole('button',{name:'Resume remaining import batches'}));
  await screen.findByText('Attendance imported');assert.ok(screen.getByText(/4501 entries imported/));
  assert.equal(sent.length,4);assert.ok(sent.every(b=>b.id==='reviewed-batch'&&b.step===true&&b.confirmed===true));
 }finally{cleanup();setCentreContext(null);globalThis.fetch=original;globalThis.FormData=originalForm;}
});

test('shared ranking keeps zero, missing and negative values distinct and reveals every category',async()=>{
 const {HorizontalRankingChart}=await tsImport('../src/chart-system.tsx',import.meta.url);
 try{render(React.createElement(HorizontalRankingChart,{rows:[{label:'No attendance',value:0},{label:'Unknown',value:null},{label:'Decrease',value:-4},{label:'Increase',value:8}],limit:2}));
 assert.ok(screen.getByRole('img',{name:'No attendance: 0'}));assert.ok(screen.getByRole('img',{name:'Unknown: Unavailable'}));assert.equal(document.querySelectorAll('.ranking-extra').length,2);
 fireEvent.click(screen.getByRole('button',{name:'View all 4 categories'}));assert.equal(document.querySelectorAll('.ranking-extra').length,0);const negative=screen.getByRole('img',{name:'Decrease: -4'});assert.ok(parseFloat(negative.querySelector('i').style.width)>0);assert.equal(negative.querySelector('i').style.left,'0%');
 }finally{cleanup();}
});
test('shared trend preserves observed zero, breaks missing periods and exposes keyboard values',async()=>{
 const {CompactTrend}=await tsImport('../src/chart-system.tsx',import.meta.url);
 try{render(React.createElement(CompactTrend,{title:'Recorded attendance',rows:[{label:'Jan',value:0},{label:'Feb',value:4},{label:'Mar',value:null},{label:'Apr',value:8},{label:'May',value:9}]}));
 assert.equal(document.querySelectorAll('polyline').length,2);assert.equal(document.querySelectorAll('circle').length,4);assert.ok(screen.getByLabelText('Jan: 0'));assert.equal(screen.queryByLabelText('Mar: 0'),null);fireEvent.focus(screen.getByLabelText('Apr: 8'));assert.equal(document.querySelector('.chart-readout').textContent,'Apr: 8');assert.equal(document.querySelector('tbody tr:nth-child(3) td').textContent,'Unavailable');
 }finally{cleanup();}
});
test('operational trends never bridge a missing observation or draw it as zero',async()=>{
 const {OperationalChart}=await tsImport('../src/operations-ui.tsx',import.meta.url);
 try{render(React.createElement(OperationalChart,{title:'Screening observations',mode:'line',series:[{key:'count',label:'Recorded',color:'#0f766e'}],rows:[{label:'Jan',count:0},{label:'Feb',count:null},{label:'Mar',count:5}]}));
 const path=document.querySelector('svg path').getAttribute('d');assert.equal((path.match(/M /g)||[]).length,2);assert.equal(path.includes('L '),false);assert.equal(document.querySelectorAll('circle').length,2);assert.ok(screen.getByLabelText('Jan: Recorded 0'));
 }finally{cleanup();}
});

const {ProgrammeDomainAnalysis}=await tsImport('../src/programme-domains-ui.tsx',import.meta.url);
const {programmeDomainReport}=await import('../server/event-report.js');
test('combined domain view defaults to five categories and one ranking, saves scoped preferences and opens programme detail',async()=>{
 const original=globalThis.fetch,s=locationFixture();s.settings.staffAnalysisFull=true;for(const session of s.data.sessions)session.optional={eventTypes:['Learning','Social & Cognitive']};let saved,opened;const queries=[];
 globalThis.fetch=async(input,init)=>{const url=String(input);if(url==='/api/preferences')return Response.json({});if(url.startsWith('/api/programme-domains/report?')){queries.push(url);return Response.json(programmeDomainReport(s,Object.fromEntries(new URL(url,'http://local').searchParams),'2026-11-05'));}if(url==='/api/programme-domains/preferences'){saved=JSON.parse(init.body);return Response.json({ok:true});}throw Error('Unexpected request '+url);};
 try{render(React.createElement(ProgrammeDomainAnalysis,{user:{role:'planner'},initial:{from:'2026-11-01',to:'2026-11-03'},onProgramme:id=>opened=id}));await waitFor(()=>assert.ok(screen.getByRole('heading',{name:'What Types of Programmes Are We Offering?'})));assert.equal(document.querySelectorAll('.horizontal-ranking').length,1);assert.equal(screen.getByLabelText('Programme Domain').options.length,5);assert.equal(document.querySelector('details').open,false);assert.equal(screen.queryByText('AAP Domain ? Event Type')===null,true);fireEvent.change(screen.getByLabelText('Programme Domain'),{target:{value:'Cognitive'}});await waitFor(()=>assert.ok(screen.getByRole('heading',{name:'Which Cognitive Programmes Attract the Most Seniors?'})));fireEvent.change(screen.getByLabelText('Programme ranking'),{target:{value:'repeat'}});await waitFor(()=>assert.ok(queries.at(-1).includes('ranking=repeat')));fireEvent.click(screen.getByText('Report options'));fireEvent.click(screen.getByRole('button',{name:'Save domain view'}));await waitFor(()=>assert.equal(saved.selectedDomain,'Cognitive'));assert.equal(saved.from,'2026-11-01');const programme=document.querySelector('.domain-programme-ranking button');assert.ok(programme);fireEvent.click(programme);assert.ok(opened);assert.ok(screen.getByText(/Rows do not add to the total/));}finally{cleanup();globalThis.fetch=original;}
});

const {sppbParticipationAnalysis}=await import('../server/sppb-analysis.js');
test('SPPB overview shows linked analysis with few actions and switches comparisons without extra requests',async()=>{
 const {SppbAssessments,setCentreContext}=await tsImport('./fixtures/sppb-workspace.ts',import.meta.url);setCentreContext(null);
 const original=globalThis.fetch,state=locationFixture();let calls=0;
 const members=state.data.participants.slice(0,2).map((p,i)=>({id:p.id,centres:['glow_bukit_batok'],age:i?85:65,cfs:i?'5':'4',latestDate:'2026-11-03',latest:{date:'2026-11-03',sourceDefinition:'unverified',original:{total:i?16:6},standard:null},previous:null,delta:null}));
 const analysis=sppbParticipationAnalysis(members,[{id:'glow_bukit_batok',data:state.data,settings:state.settings}],'2026-11-19');
 globalThis.fetch=async()=>{calls++;return Response.json({summary:{eligible:2,assessed:2,coverage:100,repeated:0,latest:'2026-11-03',due:0,comparable:0,review:2},analysis,rows:[],recordedScores:[],total:0,monthly:[],intervalMonths:null});};
 try{
  const view=render(React.createElement(SppbAssessments,{user:{role:'admin'}}));await waitFor(()=>assert.ok(screen.getByRole('heading',{name:'SPPB scores and programme participation'})));
  assert.equal(screen.getByLabelText('SPPB view').value,'Overview');assert.equal(screen.queryByRole('tablist'),null);const visibleButtons=screen.getAllByRole('button').filter(button=>{for(let parent=button.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS'&&!parent.open&&!parent.querySelector(':scope > summary')?.contains(button))return false;return true;});assert.ok(visibleButtons.length<=2,visibleButtons.map(b=>b.textContent).join(' | '));assert.equal(screen.getByText('Filter assessments').closest('details').open,false);
  fireEvent.change(screen.getByLabelText('Compare scores by'),{target:{value:'age'}});assert.ok(screen.getByText('80+ (n=1)'));assert.equal(calls,1);
  fireEvent.change(screen.getByLabelText('Compare scores by'),{target:{value:'cfs'}});assert.ok(screen.getByText('5 (n=1)'));assert.equal(calls,1);
  fireEvent.change(screen.getByLabelText('SPPB view'),{target:{value:'Assessment activity'}});assert.ok(screen.getByRole('heading',{name:'Assessment activity over time'}));assert.equal(calls,1);
  fireEvent.change(screen.getByLabelText('SPPB view'),{target:{value:'Overview'}});assert.ok(screen.getByRole('heading',{name:'SPPB scores and programme participation'}));assert.equal(calls,1);
  fireEvent.change(screen.getByLabelText('Compare scores by'),{target:{value:'cfs'}});
  screen.getByText('Filter assessments').closest('details').open=true;screen.getByText('More filters').closest('details').open=true;
  for(const value of ['1','4','5'])fireEvent.change(screen.getByLabelText('Recorded CFS'),{target:{value}});
  assert.equal(calls,1);await waitFor(()=>assert.equal(calls,2));await waitFor(()=>assert.equal(document.querySelector('.sppb-page').getAttribute('aria-busy'),'false'));assert.equal(screen.getByLabelText('Compare scores by').value,'cfs');
  globalThis.fetch=async()=>Response.json({summary:null,suppressed:true});
  setCentreContext(CENTRES[2]);view.rerender(React.createElement(SppbAssessments,{user:{role:'admin'}}));assert.equal(screen.queryByRole('heading',{name:'SPPB scores and programme participation'})===null,true,'Previous-centre analysis must be cleared');
  view.rerender(React.createElement(SppbAssessments,{user:{role:'viewer'}}));assert.equal(screen.queryByLabelText('Compare scores by')===null,true);assert.equal(screen.queryByText('Members with dated assessments')===null,true);


 }finally{cleanup();setCentreContext(null);globalThis.fetch=original;}
});

test("chart display settings preserve the supplied denominator, withheld values, and individual override", async () => {
  const {HorizontalRankingChart}=await tsImport("../src/chart-system.tsx",import.meta.url);
  const {DisplaySettings}=await tsImport("../src/display-settings.tsx",import.meta.url);
  const rows=[{label:"Physical",value:25},{label:"Cognitive",value:null}];
  try {
    render(React.createElement(React.Fragment,null,React.createElement(DisplaySettings),
      React.createElement(HorizontalRankingChart,{rows,denominator:80,label:"Domain measures",chartId:"test-domain"})));
    fireEvent.click(screen.getByText("Display"));
    fireEvent.change(screen.getByLabelText("Chart values"),{target:{value:"percentage"}});
    assert.match(screen.getByRole("img",{name:/Physical:/}).getAttribute("aria-label"),/31.3%/);
    assert.match(screen.getByRole("img",{name:/Cognitive:/}).getAttribute("aria-label"),/Unavailable/);
    fireEvent.change(screen.getByLabelText("Domain measures display"),{target:{value:"number"}});
    assert.equal(screen.getByRole("img",{name:/Physical:/}).getAttribute("aria-label"),"Physical: 25");
    fireEvent.change(screen.getByLabelText("Theme"),{target:{value:"dark"}});
    assert.equal(document.documentElement.dataset.theme,"dark");
  } finally {
    cleanup();
    for(const key of ["values","chart.test-domain","theme"])window.localStorage.removeItem("glow.display."+key);
    delete document.documentElement.dataset.theme;
  }
});

test("enhanced presentation entry is available only for SEEN Nanyang", async () => {
  const original=globalThis.fetch;
  const empty={...dashboard(),coverage:{from:null,to:null}};
  globalThis.fetch=async url=>Response.json(String(url)==="/api/me"
    ? {id:1,username:"staff",role:"planner",centres:CENTRES,preferredCentre:"seen_nanyang"}
    : String(url)==="/api/centres/preference" ? {ok:true} : empty);
  try {
    render(React.createElement(PlatformApp));
    await waitFor(()=>assert.ok(screen.getByRole("button",{name:"Present",exact:true})));
    for(const id of ["glow_nanyang","glow_bukit_batok","seen_bukit_batok"]){
      fireEvent.change(screen.getByLabelText("Selected centre"),{target:{value:id}});
      assert.equal(screen.queryByRole("button",{name:"Present",exact:true})===null,true);
    }
    fireEvent.change(screen.getByLabelText("Selected centre"),{target:{value:"seen_nanyang"}});
    assert.ok(screen.getByRole("button",{name:"Present",exact:true}));
  } finally {cleanup();setCentreContext(null);globalThis.fetch=original;}
});

test("canonical totals strip names delivered and attended separately and explains the chart/table gap", async () => {
  const { CanonicalTotalsStrip } = await tsImport("../src/canonical-totals.tsx", import.meta.url);
  const canonical = {
    scope: { from: "2026-04-01", to: "2026-11-30", seniorAge: 60 },
    coverage: { from: "2026-04-01", to: "2026-11-30" },
    entries: 59536,
    seniorEntries: 58008,
    sessionsAttended: 4534,
    sessionsDelivered: 4578,
    sessionsWithNoAttendance: 44,
    programmesAttended: 237,
    programmesDelivered: 239,
    programmesCatalogue: 239,
    participantRecords: 2728,
    uniqueAllAges: 2634,
    uniqueSeniors: 2494,
    uniqueUnder60OrMissingAge: 140,
    unclassifiedSessionsAttended: 81,
    unclassifiedSessionsDelivered: 81,
    countingRule: "Canonical totals for this centre and period, official reporting.",
  };
  try {
    const view = render(
      React.createElement(CanonicalTotalsStrip, { canonical, centreName: "SEEN Bukit Batok" }),
    );
    assert.ok(screen.getByText("Canonical totals"));
    assert.ok(screen.getByText("Sessions delivered"));
    assert.ok(screen.getByText("Sessions with attendance"));
    assert.ok(screen.getByText("Unique participants (all ages)"));
    assert.match(document.body.textContent, /44 with no recorded attendance/);
    assert.match(document.body.textContent, /140 people under 60 or with/);
    view.rerender(React.createElement(CanonicalTotalsStrip, { canonical: null }));
    assert.equal(document.body.textContent, "");
  } finally {
    cleanup();
  }
});

test("ranking chart shows a loading skeleton, not a false empty state, and names its Expand button", async () => {
  const { HorizontalRankingChart } = await tsImport("../src/chart-system.tsx", import.meta.url);
  try {
    render(React.createElement(HorizontalRankingChart, { rows: [], label: "Domain measures", loading: true }));
    assert.equal(screen.queryByText("No recorded values in this view."), null);
    assert.ok(document.querySelector(".chart-skeleton"));
    cleanup();
    render(React.createElement(HorizontalRankingChart, { rows: [{ label: "Physical", value: 3 }], label: "Domain measures" }));
    assert.ok(screen.getByRole("button", { name: "Expand Domain measures chart" }));
    cleanup();
    render(React.createElement(HorizontalRankingChart, { rows: [] }));
    assert.ok(screen.getByText("No recorded values in this view."));
  } finally {
    cleanup();
  }
});

test("programme classification table shows loading instead of a false no-match, and flags delivered programmes with no attendance", async () => {
  const { ProgrammeClassificationTable } = await tsImport("../src/programme-classification-table.tsx", import.meta.url);
  const rows = [
    { id: "1", name: "Music Unplugged", primaryDomain: "Social", subDomains: [], sessions: 14, attendance: 0, unique: 0, repeat: 0, averageSessions: null },
    { id: "2", name: "Gym Tonic", primaryDomain: "Physical", subDomains: [], sessions: 10, attendance: 50, unique: 20, repeat: 5, averageSessions: 2 },
  ];
  try {
    render(React.createElement(ProgrammeClassificationTable, { rows: [], loading: true }));
    assert.ok(screen.getByText("Loading programme classifications…"));
    assert.equal(screen.queryByText("No programmes match the selected period and filters."), null);
    cleanup();
    render(React.createElement(ProgrammeClassificationTable, { rows }));
    assert.ok(screen.getByText("Delivered — no recorded attendance"));
  } finally {
    cleanup();
  }
});
test("trend keeps the final month label clear and identifies zero attendance and partial periods", () => {
  const base = dashboard().trends[0];
  const rows = Array.from({ length: 14 }, (_, index) => ({
    ...base,
    label: new Date(Date.UTC(2025, 10 + index, 1)).toISOString().slice(0, 7),
    unique: index < 5 ? 0 : 300,
    attendance: index < 5 ? 0 : 400,
    partial: index === 13,
  }));
  const view = render(React.createElement(TrendChart, { rows }));
  const monthLabels = [...view.container.querySelectorAll(".axis")].map(label => label.textContent);
  assert.ok(monthLabels.includes("2025-11"));
  assert.ok(monthLabels.includes("2026-12"));
  assert.ok(!monthLabels.includes("2026-11"));
  fireEvent.change(screen.getByLabelText("Explore chart period"), { target: { value: "2" } });
  assert.match(view.container.querySelector(".chart-readout").textContent, /0 unique seniors.*no recorded attendance/);
  fireEvent.change(screen.getByLabelText("Explore chart period"), { target: { value: "13" } });
  assert.match(view.container.querySelector(".chart-readout").textContent, /300 unique seniors.*period in progress/);
});
test("Overview percentage mode formats demographic cards and trends with explicit denominators", async () => {
  const { Cards } = await tsImport("../src/management.tsx", import.meta.url);
  const { DisplaySettings } = await tsImport("../src/display-settings.tsx", import.meta.url);
  const data = dashboard();
  data.summary = { ...data.summary, male: 25, malePct: 25, knownGender: 100, minorityPct: null };
  const rows = [{ ...data.summary, label: "2026-10", unique: 25 }, { ...data.summary, label: "2026-11", unique: 50 }];
  try {
    render(React.createElement(React.Fragment, null, React.createElement(DisplaySettings),
      React.createElement(Cards, { data, briefing: null, compact: true }),
      React.createElement(TrendChart, { rows, denominator: 100 })));
    const value = label => screen.getByText(label, { exact: true }).closest("article").querySelector("strong").textContent;
    const entryCount = value("Attendance entries");
    assert.equal(value("Male seniors"), "25");
    fireEvent.click(screen.getByText("Display"));
    fireEvent.change(screen.getByLabelText("Chart values"), { target: { value: "percentage" } });
    assert.equal(value("Male seniors"), "25%");
    assert.equal(value("Minority seniors"), "Unavailable");
    assert.equal(value("Attendance entries"), entryCount);
    assert.ok(screen.getByRole("button", { name: /2026-11: 50% of selected-period unique seniors/ }));
  } finally {
    cleanup();
    window.localStorage.removeItem("glow.display.values");
  }
});
