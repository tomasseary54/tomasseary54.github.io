'use strict';

const APP_VERSION='0.9.11';
const START_DATE='2025-06-09';
const SHARE_URL='https://controldle.com';
const RESULTS_KEY='controldle2.results';
const UNLOCKS_KEY='controldle2.unlocks';
const DAILY_KEY_PREFIX='controldle2.daily.';
const SCORE_ENDPOINT='https://script.google.com/macros/s/AKfycbyRsgWrplcPex4jcZXh0zYqEuo2dfdfwicfafEX3m_ll27HfQv3HC0PGL0BpaOiBt-GRw/exec';
const parties=['Conservative','Labour','Liberal Democrat','Green','Reform','SNP','Plaid','Other'];
const partyColours=['#0087DC','#E4003B','#FDBB30','#02A95B','#12B6CF','#FDF38E','#3F8428','#DCDCDC'];
const achievements=[
  {id:'first-past-post',emoji:'🚩',name:'First Past the Post',requirement:'Solve a daily puzzle in one guess.'},
  {id:'landslide',emoji:'🏆',name:'Landslide',requirement:'Score a 1 for seven consecutive days.'},
  {id:'long-campaign',emoji:'📣',name:'The Long Campaign',requirement:'Play for 35 consecutive days.'},
  {id:'safe-seat',emoji:'🛡️',name:'Safe Seat',requirement:'Avoid unitarisation for 30 consecutive days.'},
  {id:'council-anorak',emoji:'🎓',name:'Council Anorak',requirement:'Complete 100 daily puzzles.'},
  {id:'career-politician',emoji:'🏛️',name:'Career Politician',requirement:'Complete 365 daily puzzles.'},
  {id:'narrow-majority',emoji:'⚖️',name:'Narrow Majority',requirement:'Identify a council on the sixth guess.'},
  {id:'no-overall-control',emoji:'🔀',name:'No Overall Control',requirement:'Be unitarised four times within a rolling seven-day period.'},
  {id:'political-comeback',emoji:'📈',name:'Political Comeback',requirement:'Score a 1 the day after being unitarised.'},
  {id:'swing-voter',emoji:'↔️',name:'Swing Voter',requirement:'Record every possible score: 1, 2, 3, 4, 5, 6 and X.'},
  {id:'local-government-reorganisation',emoji:'🔨',name:'Local Government Reorganisation',requirement:'Be unitarised for the first time.'},
  {id:'council-leader',emoji:'👑',name:'Council Leader',requirement:'Average 2 or better across 30 consecutive daily puzzles.'}
];
let answer=null,allCouncils=[],round=0,chart=null,finalScore=null,gameFinished=false,newlyUnlocked=[];
let currentDay=getLondonDay();

function el(id){return document.getElementById(id)}
function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function writeJSON(key,value){localStorage.setItem(key,JSON.stringify(value))}
function normaliseName(name){return name.trim().replace(/\s+/g,' ').toLocaleLowerCase('en-GB')}
function getLondonDay(date=new Date()){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).reduce((acc,part)=>({...acc,[part.type]:part.value}),{});
  const iso=`${parts.year}-${parts.month}-${parts.day}`;
  const puzzle=Math.floor((Date.UTC(+parts.year,+parts.month-1,+parts.day)-Date.parse(`${START_DATE}T00:00:00Z`))/86400000)+1;
  return{iso,puzzle,dataDate:`${parts.month}/${parts.day}/${parts.year}`};
}
function getPlayerName(){return localStorage.getItem('username')?.trim()||''}
function getPlayerResults(name=getPlayerName()){
  const player=normaliseName(name);if(!player)return[];
  const firstByPuzzle=new Map();
  readJSON(RESULTS_KEY,[]).forEach(result=>{if(result.player===player&&!firstByPuzzle.has(result.puzzle))firstByPuzzle.set(result.puzzle,result)});
  return[...firstByPuzzle.values()].sort((a,b)=>a.puzzle-b.puzzle);
}
function getUnlockStore(){return readJSON(UNLOCKS_KEY,{})}
function getPlayerUnlocks(name=getPlayerName()){return getUnlockStore()[normaliseName(name)]||{}}

function calculateAchievementState(results){
  const earned={},seenScores=new Set();
  let participationRun=0,safeRun=0,onesRun=0,bestParticipation=0,bestSafe=0,bestOnes=0,bestNoc=0,leaderProgress=0;
  const award=(id,result)=>{if(!earned[id])earned[id]=result.date};
  results.forEach((result,index)=>{
    const previous=results[index-1],consecutive=previous&&result.puzzle===previous.puzzle+1,score=result.score;
    seenScores.add(String(score));
    participationRun=consecutive?participationRun+1:1;
    safeRun=score!=='X'?(consecutive?safeRun+1:1):0;
    onesRun=score===1?(consecutive?onesRun+1:1):0;
    bestParticipation=Math.max(bestParticipation,participationRun);bestSafe=Math.max(bestSafe,safeRun);bestOnes=Math.max(bestOnes,onesRun);
    if(score===1)award('first-past-post',result);
    if(onesRun>=7)award('landslide',result);
    if(participationRun>=35)award('long-campaign',result);
    if(safeRun>=30)award('safe-seat',result);
    if(index+1>=100)award('council-anorak',result);
    if(index+1>=365)award('career-politician',result);
    if(score===6)award('narrow-majority',result);
    if(score===1&&consecutive&&previous.score==='X')award('political-comeback',result);
    if(seenScores.size===7)award('swing-voter',result);
    if(score==='X')award('local-government-reorganisation',result);
    const rolling=results.slice(0,index+1).filter(item=>item.puzzle>=result.puzzle-6&&item.score==='X').length;
    bestNoc=Math.max(bestNoc,rolling);if(rolling>=4)award('no-overall-control',result);
    if(index>=29){
      const window=results.slice(index-29,index+1),isConsecutive=window[29].puzzle-window[0].puzzle===29;
      if(isConsecutive){leaderProgress=30;const average=window.reduce((sum,item)=>sum+(item.score==='X'?7:Number(item.score)),0)/30;if(average<=2)award('council-leader',result)}
    }else leaderProgress=Math.max(leaderProgress,participationRun);
  });
  const progress={
    'first-past-post':{value:earned['first-past-post']?1:0,target:1},landslide:{value:Math.min(bestOnes,7),target:7},
    'long-campaign':{value:Math.min(bestParticipation,35),target:35},'safe-seat':{value:Math.min(bestSafe,30),target:30},
    'council-anorak':{value:Math.min(results.length,100),target:100},'career-politician':{value:Math.min(results.length,365),target:365},
    'narrow-majority':{value:earned['narrow-majority']?1:0,target:1},'no-overall-control':{value:Math.min(bestNoc,4),target:4},
    'political-comeback':{value:earned['political-comeback']?1:0,target:1},'swing-voter':{value:seenScores.size,target:7},
    'local-government-reorganisation':{value:earned['local-government-reorganisation']?1:0,target:1},'council-leader':{value:Math.min(leaderProgress,30),target:30}
  };
  return{earned,progress};
}

function syncPermanentUnlocks(name){
  const player=normaliseName(name);if(!player)return[];
  const store=getUnlockStore(),existing=store[player]||{},calculated=calculateAchievementState(getPlayerResults(name)).earned;
  const fresh=achievements.filter(item=>calculated[item.id]&&!existing[item.id]);
  store[player]={...calculated,...existing};writeJSON(UNLOCKS_KEY,store);return fresh;
}
function saveResult(score,name){
  const cleanName=name.trim().replace(/\s+/g,' '),player=normaliseName(cleanName);if(!player)return{saved:false,fresh:[]};
  const results=readJSON(RESULTS_KEY,[]);
  if(results.some(item=>item.player===player&&item.puzzle===currentDay.puzzle))return{saved:false,fresh:syncPermanentUnlocks(cleanName)};
  results.push({player,displayName:cleanName,puzzle:currentDay.puzzle,date:currentDay.iso,score,completedAt:new Date().toISOString()});writeJSON(RESULTS_KEY,results);
  const fresh=syncPermanentUnlocks(cleanName),legacy=readJSON('controldleScore',[]);legacy.push(score);writeJSON('controldleScore',legacy);
  fetch(SCORE_ENDPOINT,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain'},body:JSON.stringify({username:cleanName,normalizedUsername:player,score,puzzle:currentDay.puzzle,puzzleDate:currentDay.iso})}).catch(()=>console.info('Remote score upload failed; the local result is safe.'));
  return{saved:true,fresh};
}

function appendResult(html){const div=document.createElement('div');div.innerHTML=html;el('result').appendChild(div)}
function resultSquares(score){return score==='X'?'🟥🟥🟥🟥🟥🟥':`${'🟥'.repeat(Number(score)-1)}🟩${'⬜'.repeat(6-Number(score))}`}
function buildShareText(){
  const lines=[`Controldle #${currentDay.puzzle} · ${finalScore}/6`,'',resultSquares(finalScore)];
  newlyUnlocked.forEach(item=>lines.push('',`${item.emoji} Achievement unlocked: ${item.name}`));
  if(finalScore==='X')lines.push('',"🏛️ I've been unitarised!");
  lines.push('',SHARE_URL);return lines.join('\n');
}
async function shareResult(){
  const text=buildShareText();el('shareMessage').textContent='';
  if(navigator.share){try{await navigator.share({text});return}catch(error){if(error.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(text);el('shareMessage').textContent='Result copied to your clipboard.'}
  catch{const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();document.execCommand('copy');area.remove();el('shareMessage').textContent='Result copied to your clipboard.'}
}
function finishGame(score,restored=false){
  finalScore=score;round=score==='X'?6:Number(score);gameFinished=true;el('guessInput').disabled=true;el('submitButton').disabled=true;hideSuggestions();el('finishPanel').hidden=false;
  if(score==='X')el('finishCopy').innerHTML=`<h2 class="h5 fw-bold mb-1">You've been unitarised!</h2><div class="fs-5 text-nowrap">${resultSquares(score)}</div><p class="small mb-1">Following a review of your performance, the Secretary of State has abolished your council.<br>Return tomorrow to contest a new shadow authority.</p>`;
  else el('finishCopy').innerHTML=`<h2 class="h5 fw-bold mb-1">Correct in ${score}/6</h2><div class="fs-5 text-nowrap">${resultSquares(score)}</div>`;
  const daily=readJSON(`${DAILY_KEY_PREFIX}${currentDay.puzzle}`,null);
  if(!restored||!daily)writeJSON(`${DAILY_KEY_PREFIX}${currentDay.puzzle}`,{score,round,completedAt:new Date().toISOString()});
  const name=getPlayerName();
  if(name&&!hasRecordedDailyResult()){
    const outcome=saveResult(score,name);
    newlyUnlocked=outcome.fresh;
    renderNewAchievements();
  }else if(!name){
    bootstrap.Collapse.getOrCreateInstance(el('profileStats'),{toggle:false}).show();
  }
  updateProfileUI();
}
function renderNewAchievements(){el('newAchievements').innerHTML=newlyUnlocked.map(item=>`<div class="alert alert-warning small py-2 mt-2 mb-0 unlocked-banner">${item.emoji} <strong>Achievement unlocked: ${item.name}</strong></div>`).join('')}
function hasRecordedDailyResult(){
  return readJSON(RESULTS_KEY,[]).some(result=>result.puzzle===currentDay.puzzle);
}
function submitUsername(event){
  event.preventDefault();
  const name=el('usernameInput').value.trim().replace(/\s+/g,' ');if(!name){el('usernameMessage').textContent='Please enter a player name.';return}
  localStorage.setItem('username',name);
  if(finalScore!==null&&!hasRecordedDailyResult()){const outcome=saveResult(finalScore,name);newlyUnlocked=outcome.fresh;renderNewAchievements();el('usernameMessage').textContent='Name and result saved.'}
  else{syncPermanentUnlocks(name);el('usernameMessage').textContent='Name saved.'}
  updateProfileUI();
}
function updateProfileUI(){
  const name=getPlayerName();el('controldleUsername').textContent=`Welcome back, ${name || 'Guest'} - v${APP_VERSION}`;el('usernameInput').value=name;
  const results=getPlayerResults(name),unlocks=getPlayerUnlocks(name),wins=results.filter(item=>item.score!=='X');
  const currentStreak=(()=>{if(!results.length)return 0;let streak=1;for(let i=results.length-1;i>0&&results[i].puzzle===results[i-1].puzzle+1;i-=1)streak+=1;return streak})();
  const average=wins.length?(wins.reduce((sum,item)=>sum+Number(item.score),0)/wins.length).toFixed(1):'—';
  el('statsGrid').innerHTML=[[results.length,'Played'],[wins.length,'Solved'],[currentStreak,'Day streak'],[average,'Win average']].map(([value,label])=>`<div class="col"><strong class="d-block">${value}</strong><span class="text-muted">${label}</span></div>`).join('');
  const datedHistory=results.slice(-12).map(item=>item.score).join(', '),legacy=readJSON('controldleScore',[]);
  el('controldleScoreHistory').textContent=datedHistory?`Recent results: ${datedHistory}`:(legacy.length?`Legacy score history retained: ${legacy.join(', ')}`:'No saved results yet.');
  el('headerAchievementCount').textContent=`${Object.keys(unlocks).length}/12`;renderAchievements();
}
function renderAchievements(){
  const name=getPlayerName(),unlocks=getPlayerUnlocks(name),state=calculateAchievementState(getPlayerResults(name)),count=Object.keys(unlocks).length;
  el('achievementCount').textContent=`${count}/12`;
  el('achievementProgress').style.width=`${count/12*100}%`;
  el('achievementMeter').setAttribute('aria-valuenow',count);
  el('achievementGrid').innerHTML='';
  el('achievementDetail').hidden=true;
  achievements.forEach(item=>{
    const unlocked=Boolean(unlocks[item.id]),progress=state.progress[item.id];
    const button=document.createElement('button');
    button.type='button';
    button.className=`btn btn-outline-secondary d-flex align-items-start gap-2 text-start achievement-card${unlocked?'':' locked'}`;
    button.innerHTML=`<span class="achievement-icon fs-4" aria-hidden="true">${item.emoji}</span><span><strong class="d-block">${item.name}</strong><span class="d-block small">${item.requirement}</span><span class="d-block small mt-1">${unlocked?'Unlocked':`${progress.value}/${progress.target}`}</span></span>`;
    button.addEventListener('click',()=>showAchievementDetail(item,unlocks[item.id],progress));
    el('achievementGrid').appendChild(button);
  });
}
function showAchievementDetail(item,unlockDate,progress){
  el('achievementDetailTitle').textContent=item.name;
  el('achievementDetailBody').innerHTML=`<p>${item.requirement}</p><p class="mb-0"><strong>Progress: ${unlockDate ? progress.target : progress.value}/${progress.target}</strong>${unlockDate ? ` · Unlocked ${formatDate(unlockDate)}` : ''}</p>`;
  el('achievementDetail').hidden=false;
  el('achievementDetail').focus();
}
function formatDate(iso){const[year,month,day]=iso.split('-').map(Number);return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'}).format(new Date(Date.UTC(year,month-1,day,12)))}

function haversineDistance(lat1,lon1,lat2,lon2){const toRad=degree=>degree*Math.PI/180,dLat=toRad(lat2-lat1),dLon=toRad(lon2-lon1),a=Math.sin(dLat/2)**2+Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;return 3958.8*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a))}
function getDirection(fromLat,fromLon,toLat,toLon){const toRad=angle=>angle*Math.PI/180,toDeg=radian=>radian*180/Math.PI,dLon=toRad(toLon-fromLon),lat1=toRad(fromLat),lat2=toRad(toLat),angle=(toDeg(Math.atan2(Math.sin(dLon)*Math.cos(lat2),Math.cos(lat1)*Math.sin(lat2)-Math.sin(lat1)*Math.cos(lat2)*Math.cos(dLon)))+360)%360;return['⬆️','↗️','➡️','↘️','⬇️','↙️','⬅️','↖️'][Math.floor((angle+22.5)%360/45)]}
function createChart(showDetails=false){
  if(!answer)return;if(chart)chart.destroy();const values=parties.map(party=>Number(answer[party])||0);
  chart=new Chart(el('compositionChart'),{type:'pie',data:{labels:showDetails?parties:values.map(()=>''),datasets:[{data:values,backgroundColor:partyColours,borderColor:'#fff',borderWidth:2}]},options:{responsive:false,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{enabled:showDetails}}}});
}
function revealClues(){if(round===1){el('clueText').textContent=`Composition: ${parties.map(p=>Number(answer[p])||0).join(', ')}`;createChart(true)}if(round===2)el('typeText').textContent=`Type: ${answer.Type||''}`;if(round===3)el('spacingText').textContent=`Spacing: ${answer.Spacing||''}`}
function checkGuess(){
  if(gameFinished)return;hideSuggestions();const raw=el('guessInput').value.trim(),input=raw.toLocaleLowerCase('en-GB');
  if(!raw){appendResult('Please enter a council name.');return}if(!answer){appendResult('Still loading data…');return}
  const guessed=allCouncils.find(entry=>entry.Council?.toLocaleLowerCase('en-GB')===input);
  if(!guessed){appendResult(`❌ <strong>${escapeHTML(raw)}</strong> — not found.`);return}
  round+=1;revealClues();
  if(input===answer.Council.toLocaleLowerCase('en-GB')){appendResult(`✅ <strong>${escapeHTML(raw)}</strong> — correct!`);finishGame(round);return}
  const distance=haversineDistance(+guessed.Lat,+guessed.Long,+answer.Lat,+answer.Long).toFixed(0);
  appendResult(`❌ <strong>${escapeHTML(raw)}</strong> — ${distance} miles away ${getDirection(+guessed.Lat,+guessed.Long,+answer.Lat,+answer.Long)}`);
  if(round>=6)finishGame('X');el('guessInput').value='';
}
function escapeHTML(value){const div=document.createElement('div');div.textContent=value;return div.innerHTML}
function showSuggestions(value){
  const query=value.trim().toLocaleLowerCase('en-GB');if(!query){hideSuggestions();return}
  const matches=allCouncils.filter(item=>item.Council?.toLocaleLowerCase('en-GB').includes(query)).slice(0,20);if(!matches.length){hideSuggestions();return}
  el('suggestionsBox').innerHTML='';matches.forEach(item=>{const button=document.createElement('button');button.type='button';button.className='list-group-item list-group-item-action';button.textContent=item.Council;button.addEventListener('click',()=>{el('guessInput').value=item.Council;el('guessInput').focus();hideSuggestions()});el('suggestionsBox').appendChild(button)});el('suggestionsBox').style.display='block';
}
function hideSuggestions(){el('suggestionsBox').style.display='none';el('suggestionsBox').innerHTML=''}
function initGame(data){
  allCouncils=data;const choices=data.filter(entry=>entry.Date===currentDay.dataDate);
  if(!choices.length){el('clueText').textContent="Today's council has not been published yet.";el('guessInput').disabled=true;el('submitButton').disabled=true;return}
  answer=choices[0];createChart(false);const daily=readJSON(`${DAILY_KEY_PREFIX}${currentDay.puzzle}`,null);if(daily)finishGame(daily.score,true);
}
document.addEventListener('DOMContentLoaded',()=>{
  el('puzzleNumber').textContent=`#${currentDay.puzzle}`;updateProfileUI();
  el('guessInput').addEventListener('input',event=>showSuggestions(event.target.value));
  el('guessInput').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();checkGuess()}});
  el('submitButton').addEventListener('click',checkGuess);el('usernameForm').addEventListener('submit',submitUsername);el('shareButton').addEventListener('click',shareResult);
  el('achievementsButton').addEventListener('click',()=>bootstrap.Modal.getOrCreateInstance(el('achievementsModal')).show());
  document.addEventListener('click',event=>{if(!event.target.closest('.position-relative'))hideSuggestions()});
  fetch('councils.json').then(response=>{if(!response.ok)throw new Error();return response.json()}).then(initGame).catch(()=>{el('clueText').textContent='Error loading council data.'});
});
