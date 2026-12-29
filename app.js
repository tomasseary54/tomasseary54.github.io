'use strict';

const APP_VERSION='0.9.24';
const START_DATE='2025-06-09';
const SHARE_URL='https://controldle.com';
const RESULTS_KEY='controldle2.results';
const LEGACY_HISTORY_KEY = 'controldle2.legacyHistory';
const UNLOCKS_KEY='controldle2.unlocks';
const DAILY_KEY_PREFIX='controldle2.daily.';
const SCORE_ENDPOINT='https://script.google.com/macros/s/AKfycbyRsgWrplcPex4jcZXh0zYqEuo2dfdfwicfafEX3m_ll27HfQv3HC0PGL0BpaOiBt-GRw/exec';
const londonDateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit'
});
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
let guessHistory = [];
let yesterdayRequest;
let activeSuggestion = -1;
let currentDay=getLondonDay();

function dailyKey() {
  return `${DAILY_KEY_PREFIX}${currentDay.puzzle}`;
}

function el(id){return document.getElementById(id)}
function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function writeJSON(key,value){localStorage.setItem(key,JSON.stringify(value))}
function normaliseName(name){return name.trim().replace(/\s+/g,' ').toLocaleLowerCase('en-GB')}
function getLondonDay(date=new Date()){
  const parts=londonDateFormat.formatToParts(date).reduce((acc,part)=>({...acc,[part.type]:part.value}),{});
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
function getPlayerUnlocks(name = getPlayerName(), store = getUnlockStore()) {
  const player = normaliseName(name);
  return Object.hasOwn(store, player) ? store[player] : {};
}

function calculateAchievementState(results) {
  const earned = {};
  const seenScores = new Set();
  let participationRun = 0, safeRun = 0, onesRun = 0;
  let bestParticipation = 0, bestSafe = 0, bestOnes = 0, bestNoc = 0;
  let leaderTotal = 0, bestLeaderAverage = null;
  const leaderPoints = score => score === 'X' ? 7 : Number(score);
  const award = (id, result) => { earned[id] ??= result.date; };

  results.forEach((result, index) => {
    const previous = results[index - 1];
    const consecutive = previous && result.puzzle === previous.puzzle + 1;
    const score = result.score;
    seenScores.add(String(score));
    participationRun = consecutive ? participationRun + 1 : 1;
    safeRun = score !== 'X' ? (consecutive ? safeRun + 1 : 1) : 0;
    onesRun = score === 1 ? (consecutive ? onesRun + 1 : 1) : 0;
    bestParticipation = Math.max(bestParticipation, participationRun);
    bestSafe = Math.max(bestSafe, safeRun);
    bestOnes = Math.max(bestOnes, onesRun);

    if (score === 1) award('first-past-post', result);
    if (onesRun >= 7) award('landslide', result);
    if (participationRun >= 35) award('long-campaign', result);
    if (safeRun >= 30) award('safe-seat', result);
    if (index + 1 >= 100) award('council-anorak', result);
    if (index + 1 >= 365) award('career-politician', result);
    if (score === 6) award('narrow-majority', result);
    if (score === 1 && consecutive && previous.score === 'X') award('political-comeback', result);
    if (seenScores.size === 7) award('swing-voter', result);
    if (score === 'X') award('local-government-reorganisation', result);

    const losses = results.slice(Math.max(0, index - 6), index + 1)
      .filter(item => item.puzzle >= result.puzzle - 6 && item.score === 'X').length;
    bestNoc = Math.max(bestNoc, losses);
    if (losses >= 4) award('no-overall-control', result);

    leaderTotal += leaderPoints(score);
    if (index >= 30) leaderTotal -= leaderPoints(results[index - 30].score);
    if (participationRun >= 30) {
      const average = leaderTotal / 30;
      bestLeaderAverage = Math.min(bestLeaderAverage ?? average, average);
      if (leaderTotal <= 60) award('council-leader', result);
    }
  });
  const capped = (value, target) => ({value: Math.min(value, target), target});
  const once = id => capped(Number(Boolean(earned[id])), 1);
  const progress = {
    'first-past-post': once('first-past-post'),
    landslide: capped(bestOnes, 7),
    'long-campaign': capped(bestParticipation, 35),
    'safe-seat': capped(bestSafe, 30),
    'council-anorak': capped(results.length, 100),
    'career-politician': capped(results.length, 365),
    'narrow-majority': once('narrow-majority'),
    'no-overall-control': capped(bestNoc, 4),
    'political-comeback': once('political-comeback'),
    'swing-voter': capped(seenScores.size, 7),
    'local-government-reorganisation': once('local-government-reorganisation'),
    'council-leader': {...capped(bestParticipation, 30), bestAverage: bestLeaderAverage}
  };
  return {earned, progress};
}

function syncPermanentUnlocks(name){
  const player=normaliseName(name);if(!player)return[];
  const store=getUnlockStore(),existing=getPlayerUnlocks(name,store),calculated=calculateAchievementState(getPlayerResults(name)).earned;
  const fresh=achievements.filter(item=>calculated[item.id]&&!existing[item.id]);
  writeJSON(UNLOCKS_KEY,{...store,[player]:{...calculated,...existing}});return fresh;
}
function saveResult(score,name){
  const cleanName=name.trim().replace(/\s+/g,' '),player=normaliseName(cleanName);if(!player)return{saved:false,fresh:[]};
  const results=readJSON(RESULTS_KEY,[]);
  if(results.some(item=>item.player===player&&item.puzzle===currentDay.puzzle))return{saved:false,fresh:syncPermanentUnlocks(cleanName)};
  results.push({player,displayName:cleanName,puzzle:currentDay.puzzle,date:currentDay.iso,score,completedAt:new Date().toISOString()});writeJSON(RESULTS_KEY,results);
  const fresh=syncPermanentUnlocks(cleanName);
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
  if (refreshDay()) return;
  const puzzle = currentDay.puzzle;
  const text = buildShareText();
  const fallback = el('shareText');
  fallback.hidden = true;
  el('shareMessage').textContent = '';
  if (navigator.share) {
    try {
      await navigator.share({text});
      return;
    } catch (error) {
      if (error.name === 'AbortError' || puzzle !== currentDay.puzzle) return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    if (puzzle === currentDay.puzzle) el('shareMessage').textContent = 'Result copied to your clipboard.';
  } catch {
    if (puzzle !== currentDay.puzzle) return;
    fallback.value = text;
    fallback.hidden = false;
    el('shareMessage').textContent = 'Copy the result below to share it.';
    fallback.select();
  }
}
function finishGame(score){
  finalScore=score;round=score==='X'?6:Number(score);gameFinished=true;el('guessInput').disabled=true;el('submitButton').disabled=true;hideSuggestions();el('finishPanel').hidden=false;
  if(score==='X')el('finishCopy').innerHTML=`<h2 class="h5 fw-bold mb-1">You've been unitarised!</h2><div class="fs-5 text-nowrap">${resultSquares(score)}</div><p class="small mb-1">Following a review of your performance, the Secretary of State has abolished your council.<br>Return tomorrow to contest a new shadow authority.</p>`;
  else el('finishCopy').innerHTML=`<h2 class="h5 fw-bold mb-1">Correct in ${score}/6</h2><div class="fs-5 text-nowrap">${resultSquares(score)}</div>`;
  const daily = readJSON(dailyKey(), {});
  const savedUnlocks = daily.unlocked ?? [];
  newlyUnlocked = achievements.filter(item => savedUnlocks.includes(item.id));
  writeJSON(dailyKey(), {
    ...daily,
    guesses: guessHistory,
    score,
    round,
    completedAt: daily.completedAt ?? new Date().toISOString()
  });
  const name=getPlayerName();
  const shouldRecord = Boolean(name) && !hasRecordedDailyResult();
  if(shouldRecord){
    recordFinishedResult(name);
  }else if(!name){
    bootstrap.Collapse.getOrCreateInstance(el('profileStats'),{toggle:false}).show();
  }
  renderNewAchievements(shouldRecord);
  updateAttempts();
  showYesterdaySummary();
  updateProfileUI();
}
function recordFinishedResult(name) {
  const outcome = saveResult(finalScore, name);
  const unlocks = getPlayerUnlocks(name);
  newlyUnlocked = outcome.fresh.filter(item => unlocks[item.id] === currentDay.iso);
  const daily = readJSON(dailyKey(), {});
  writeJSON(dailyKey(), {...daily, unlocked: newlyUnlocked.map(item => item.id)});
}
async function showYesterdaySummary() {
  yesterdayRequest?.abort();
  const request = new AbortController();
  yesterdayRequest = request;
  const puzzle = currentDay.puzzle - 1;
  try {
    const response = await fetch(`${SCORE_ENDPOINT}?summary=yesterday`, {signal: request.signal});
    if (!response.ok) return;
    const summary = await response.json();
    const {played, solved, median} = summary;
    if (request.signal.aborted || currentDay.puzzle - 1 !== puzzle || summary.puzzle !== puzzle) return;
    if (!Number.isInteger(played) || !Number.isInteger(solved) || solved < 0 || solved > played) return;
    if (solved && (!Number.isFinite(median) || median < 1 || median > 6)) return;

    const parts = [`${played} played`];
    if (played) parts.push(`${Math.round(100 * solved / played)}% solved`);
    if (solved) parts.push(`median ${median} guesses for solvers`);
    el('yesterdayTitle').textContent = `Yesterday’s results · #${puzzle}`;
    el('yesterdayStats').textContent = parts.join(' · ');
    el('yesterdaySummary').hidden = false;
  } catch {
    // The optional summary must not interrupt the daily result or sharing.
  }
}
function renderNewAchievements(animate) {
  el('newAchievements').innerHTML = newlyUnlocked.map(item =>
    `<div class="alert alert-warning small py-2 mt-2 mb-0${animate ? ' unlocked-banner' : ''}">${item.emoji} <strong>Achievement unlocked: ${item.name}</strong></div>`
  ).join('');
}
function hasRecordedDailyResult(){
  return readJSON(RESULTS_KEY,[]).some(result=>result.puzzle===currentDay.puzzle);
}
function submitUsername(event){
  event.preventDefault();
  const name=el('usernameInput').value.trim().replace(/\s+/g,' ');if(!name){el('usernameMessage').textContent='Please enter a player name.';return}
  refreshDay();
  localStorage.setItem('username',name);
  if(finalScore!==null&&!hasRecordedDailyResult()){recordFinishedResult(name);renderNewAchievements(true);el('usernameMessage').textContent='Name and result saved.'}
  else{syncPermanentUnlocks(name);el('usernameMessage').textContent='Name saved.'}
  updateProfileUI();
}
function getLegacyHistory() {
  const saved = readJSON(LEGACY_HISTORY_KEY, null);
  if (saved !== null) return saved;

  const original = readJSON('controldleScore', []);
  const dated = readJSON(RESULTS_KEY, []).map(result => String(result.score));
  const offset = original.length - dated.length;
  const matchesDatedTail = offset >= 0 && dated.every((score, index) => score === String(original[offset + index]));
  const legacy = matchesDatedTail ? original.slice(0, offset) : original;
  writeJSON(LEGACY_HISTORY_KEY, legacy);
  return legacy;
}
function calculateStreaks(results, puzzle) {
  let best = 0;
  let run = 0;
  let last = null;
  for (const result of results) {
    run = result.puzzle === last + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    last = result.puzzle;
  }
  const current = last === puzzle || last === puzzle - 1 ? run : 0;
  return {current, best};
}
function updateProfileUI(){
  const name=getPlayerName();el('controldleUsername').textContent=`Welcome back, ${name || 'Guest'} - v${APP_VERSION}`;el('usernameInput').value=name;
  const results=getPlayerResults(name),unlocks=getPlayerUnlocks(name),wins=results.filter(item=>item.score!=='X');
  const streaks = calculateStreaks(results, currentDay.puzzle);
  const average=wins.length?(wins.reduce((sum,item)=>sum+Number(item.score),0)/wins.length).toFixed(1):'-';
  const stats = [[results.length, 'Played'], [wins.length, 'Solved'], [average, 'Win average'],
    [streaks.current, 'Current streak'], [streaks.best, 'Best streak']];
  el('statsGrid').innerHTML = stats.map(([value, label]) =>
    `<div class="col"><strong class="d-block">${value}</strong><span class="text-muted">${label}</span></div>`
  ).join('');

  const counts = new Map([1, 2, 3, 4, 5, 6, 'X'].map(score => [String(score), 0]));
  for (const result of results) {
    const score = String(result.score);
    if (counts.has(score)) counts.set(score, counts.get(score) + 1);
  }
  el('scoreDistribution').hidden = !results.length;
  el('scoreDistributionList').innerHTML = [...counts].map(([score, count]) =>
    `<div><dt>${score}</dt><dd class="mb-0">${count}</dd></div>`
  ).join('');

  const legacy = getLegacyHistory();
  const history = el('controldleScoreHistory');
  history.hidden = !results.length && legacy.length > 0;
  history.textContent = results.length
    ? `Recent results: ${results.slice(-12).map(result => result.score).join(', ')}`
    : 'No saved results yet.';
  const legacyHistory = el('legacyScoreHistory');
  legacyHistory.hidden = !legacy.length;
  legacyHistory.textContent = legacy.length ? `Older scores on this browser: ${legacy.join(', ')}` : '';
  renderAchievements(results, unlocks);
}
function achievementProgressLabel(item, progress, unlocked = false) {
  const fraction = `${unlocked ? progress.target : progress.value}/${progress.target}`;
  if (item.id !== 'council-leader') return fraction;
  if (progress.bestAverage === null) return `${fraction} consecutive days`;
  return `30 consecutive days · Best average ${progress.bestAverage.toFixed(2)}`;
}
function renderAchievements(results, unlocks) {
  const {progress} = calculateAchievementState(results);
  const count = achievements.filter(item => unlocks[item.id]).length;
  el('headerAchievementCount').textContent=`${count}/12`;
  el('achievementCount').textContent=`${count}/12`;
  el('achievementProgress').style.width=`${count/12*100}%`;
  el('achievementMeter').setAttribute('aria-valuenow',count);
  el('achievementGrid').innerHTML='';
  el('achievementDetail').hidden=true;
  achievements.forEach(item=>{
    const unlocked = Boolean(unlocks[item.id]);
    const itemProgress = progress[item.id];
    const label = unlocked ? 'Unlocked' : achievementProgressLabel(item, itemProgress);
    const button=document.createElement('button');
    button.type='button';
    button.className=`btn btn-outline-secondary d-flex align-items-start gap-2 text-start achievement-card ${unlocked ? 'is-unlocked' : 'locked'}`;
    button.innerHTML=`
      <span class="achievement-icon fs-4" aria-hidden="true">${item.emoji}</span>
      <span>
        <strong class="d-block">${item.name}</strong>
        <span class="d-block small">${item.requirement}</span>
        <span class="d-block small mt-1">${label}</span>
      </span>`;
    button.addEventListener('click',()=>showAchievementDetail(item,unlocks[item.id],itemProgress));
    el('achievementGrid').appendChild(button);
  });
}
function showAchievementDetail(item,unlockDate,progress){
  el('achievementDetail').classList.toggle('is-unlocked', Boolean(unlockDate));
  el('achievementDetailTitle').textContent=item.name;
  const label = achievementProgressLabel(item, progress, Boolean(unlockDate));
  el('achievementDetailBody').innerHTML=`<p>${item.requirement}</p><p class="mb-0"><strong>Progress: ${label}</strong>${unlockDate ? ` · Unlocked ${formatDate(unlockDate)}` : ''}</p>`;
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
function revealClues() {
  if (round === 1) {
    const seats = parties
      .filter(party => Number(answer[party]) > 0)
      .map(party => `${party} ${Number(answer[party])}`);
    el('clueText').textContent = `Seats: ${seats.join(' · ')}`;
    createChart(true);
  }
  if (round === 2) el('typeText').textContent = `Type: ${answer.Type || ''}`;
  if (round === 3) el('spacingText').textContent = `Spacing: ${answer.Spacing || ''}`;
}
function updateAttempts() {
  const remaining = 6 - round;
  el('attemptsRemaining').textContent = answer && !gameFinished
    ? `${remaining} ${remaining === 1 ? 'guess' : 'guesses'} left`
    : '';
}
function renderGuess(guessed) {
  round += 1;
  revealClues();
  const name = escapeHTML(guessed.Council);
  if (guessed === answer) {
    appendResult(`✅ <strong>${name}</strong> - correct!`);
    return round;
  }
  const distance = haversineDistance(+guessed.Lat, +guessed.Long, +answer.Lat, +answer.Long).toFixed(0);
  const direction = getDirection(+guessed.Lat, +guessed.Long, +answer.Lat, +answer.Long);
  appendResult(`❌ <strong>${name}</strong> - ${distance} miles away ${direction}`);
  return round === 6 ? 'X' : null;
}
function checkGuess() {
  if (refreshDay() || gameFinished || !answer) return;
  hideSuggestions();
  const input = el('guessInput').value.trim().toLocaleLowerCase('en-GB');
  const guessed = input === answer.Council.toLocaleLowerCase('en-GB')
    ? answer
    : allCouncils.find(entry => entry.Council?.toLocaleLowerCase('en-GB') === input);
  const message = el('guessMessage');
  if (!guessed) {
    message.textContent = input ? 'Council not found. Pick a name from the suggestions.' : 'Please enter a council name.';
    return;
  }
  if (guessHistory.includes(guessed.Council)) {
    message.textContent = 'You’ve already guessed that council.';
    return;
  }
  message.textContent = '';
  guessHistory.push(guessed.Council);
  writeJSON(dailyKey(), {guesses: guessHistory});
  const score = renderGuess(guessed);
  el('guessInput').value = '';
  if (score !== null) finishGame(score);
  else updateAttempts();
}
function escapeHTML(value){const div=document.createElement('div');div.textContent=value;return div.innerHTML}
function showSuggestions(value) {
  hideSuggestions();
  const query = value.trim().toLocaleLowerCase('en-GB');
  if (!query) return;

  const names = new Set(allCouncils.map(item => item.Council).filter(Boolean));
  const matches = [...names].filter(name => name.toLocaleLowerCase('en-GB').includes(query)).slice(0, 20);
  if (!matches.length) return;

  const box = el('suggestionsBox');
  matches.forEach((name, index) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.tabIndex = -1;
    option.className = 'list-group-item list-group-item-action';
    option.id = `councilOption${index}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.textContent = name;
    option.addEventListener('click', () => selectSuggestion(option));
    box.appendChild(option);
  });
  box.style.display = 'block';
  el('guessInput').setAttribute('aria-expanded', 'true');
}
function selectSuggestion(option) {
  const input = el('guessInput');
  input.value = option.textContent;
  input.focus();
  hideSuggestions();
}
function hideSuggestions() {
  const input = el('guessInput');
  const box = el('suggestionsBox');
  activeSuggestion = -1;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  box.style.display = 'none';
  box.replaceChildren();
}
function handleGuessKey(event) {
  if (event.isComposing) return;
  const input = el('guessInput');
  const box = el('suggestionsBox');
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!box.children.length) showSuggestions(input.value);
    const options = Array.from(box.children);
    if (!options.length) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    activeSuggestion = activeSuggestion < 0
      ? (step === 1 ? 0 : options.length - 1)
      : (activeSuggestion + step + options.length) % options.length;
    options.forEach((option, index) => {
      const active = index === activeSuggestion;
      option.classList.toggle('active', active);
      option.setAttribute('aria-selected', String(active));
    });
    input.setAttribute('aria-activedescendant', options[activeSuggestion].id);
    options[activeSuggestion].scrollIntoView({block: 'nearest'});
  } else if (event.key === 'Escape' && box.children.length) {
    event.preventDefault();
    hideSuggestions();
  } else if (event.key === 'Tab') {
    hideSuggestions();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const option = box.children[activeSuggestion];
    if (option) selectSuggestion(option);
    else checkGuess();
  }
}
function initGame() {
  yesterdayRequest?.abort();
  if (chart) {
    chart.destroy();
    chart = null;
  }
  round = 0;
  guessHistory = [];
  gameFinished = false;
  finalScore = null;
  newlyUnlocked = [];
  el('puzzleNumber').textContent = `#${currentDay.puzzle}`;
  el('guessInput').value = '';
  for (const id of ['clueText', 'typeText', 'spacingText', 'guessMessage', 'result', 'shareMessage', 'newAchievements', 'usernameMessage']) {
    el(id).textContent = '';
  }
  for (const id of ['finishPanel', 'shareText', 'yesterdaySummary']) el(id).hidden = true;
  hideSuggestions();

  answer = allCouncils.find(entry => entry.Date === currentDay.dataDate);
  el('guessInput').disabled = !answer;
  el('submitButton').disabled = !answer;
  updateAttempts();
  updateProfileUI();
  if (!answer) {
    el('clueText').textContent = "Today's council has not been published yet.";
    return;
  }

  createChart();
  const daily = readJSON(dailyKey(), {});
  let score = null;
  for (const name of daily.guesses ?? []) {
    const guessed = name === answer.Council ? answer : allCouncils.find(entry => entry.Council === name);
    if (!guessed || guessHistory.includes(name)) continue;
    guessHistory.push(name);
    score = renderGuess(guessed);
    if (score !== null) break;
  }
  score = daily.score ?? score;
  if (score !== null) finishGame(score);
  else updateAttempts();
}
function refreshDay() {
  const today = getLondonDay();
  if (today.puzzle === currentDay.puzzle) return false;
  currentDay = today;
  el('puzzleNumber').textContent = `#${currentDay.puzzle}`;
  if (allCouncils.length) initGame();
  return true;
}
function setupHelpAndTitle() {
  const help = el('helpModal');
  const startTitle = () => el('siteTitle').classList.remove('title-intro-paused');
  help.addEventListener('hidden.bs.modal', () => {
    startTitle();
    writeJSON('controldle.helpSeen', true);
  });
  const showHelpOnEntry = !readJSON('controldle.helpSeen', false)
    && !getPlayerName()
    && !readJSON('controldleScore', []).length;
  if (showHelpOnEntry && typeof bootstrap !== 'undefined') {
    bootstrap.Modal.getOrCreateInstance(help).show();
  } else {
    startTitle();
  }
}
document.addEventListener('DOMContentLoaded',()=>{
  setupHelpAndTitle();
  el('puzzleNumber').textContent=`#${currentDay.puzzle}`;updateProfileUI();
  el('guessInput').addEventListener('input',event=>showSuggestions(event.target.value));
  el('guessInput').addEventListener('keydown', handleGuessKey);
  el('submitButton').addEventListener('click',checkGuess);el('usernameForm').addEventListener('submit',submitUsername);el('shareButton').addEventListener('click',shareResult);
  el('achievementsButton').addEventListener('click',()=>bootstrap.Modal.getOrCreateInstance(el('achievementsModal')).show());
  document.addEventListener('click',event=>{if(!event.target.closest('.position-relative'))hideSuggestions()});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDay(); });
  window.addEventListener('pageshow', refreshDay);
  window.addEventListener('focus', refreshDay);
  window.setInterval(() => { if (!document.hidden) refreshDay(); }, 1000);
  fetch('councils.json').then(response=>{if(!response.ok)throw new Error();return response.json()}).then(data => {
    allCouncils = data;
    currentDay = getLondonDay();
    initGame();
  }).catch(()=>{el('clueText').textContent='Error loading council data.'});
});
