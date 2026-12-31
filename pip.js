// OPTIONAL PIP ADDON: deleting this file/link leaves the core player operational.
// All PiP transport and presentation handlers live in this file only.
(()=>{
 'use strict';
 const container=document.querySelector('main');
 if(!container || !window.__elpPipBridge)return;
 const pipMarkup = '<details class="pip-addon-shell" id="pipAddonShell"><summary>🪟 PiP補助機能（Safari・チャプター移動）</summary><section class="pip-trial" id="pipTrialPanel" aria-label="PiP補助機能">\n  <h2>🪟 PiP小窓再生（Safari・16:9・チャプター専用）</h2>\n  <p><strong>PDFを全画面で読みながら、PiPの小窓で音声操作を試せます。</strong> まずSafariの通常タブでMP3を読み込み、PiPを起動してから「ファイル」アプリなどでPDFを開きます。ホーム画面版ではPiPが動作しない場合があります。</p>\n  <div class="pip-pdf-guide"><strong>Safari用・16:9横長PiP</strong>\n    <p>小窓はiPhone上で2本指でつまむ／広げる操作で縮小・拡大できます。位置はドラッグ、左右端へのスワイプで一時的に隠せます。</p>\n    <p><strong>ホーム画面アプリではなく、Safariのアドレスバーがある通常タブ</strong>で開いてください。</p>\n  </div>\n  <p id="pipSafariNotice" role="status" aria-live="polite">起動環境を確認しています。</p>\n  <video class="pip-experiment-preview" id="pipTrialVideo" playsinline webkit-playsinline preload="metadata" src="pip-240m.mp4" controls aria-label="PiP小窓用動画"></video>\n  <div><button type="button" id="pipStart">SafariでPiP小窓を開始（16:9）</button><button type="button" id="pipStop">小窓を終了</button></div>\n  <p><strong>PDF閲覧：</strong>小窓が表示されたら、ホーム画面から「ファイル」やPDF閲覧アプリを開き、教材を全画面表示してください。PiPが消えたらSafariに戻ってください。</p>\n  <p>小窓内の操作ボタンはiOSが自動で隠します。タップして再表示してください。前後操作とシーク操作の反映はiOSの対応状況によって異なります。</p>\n  <div><button type="button" id="pipTrialPrev">◀ 前のチャプター</button><button type="button" id="pipTrialPlay">▶ / Ⅱ</button><button type="button" id="pipTrialNext">次のチャプター ▶</button></div>\n  <p id="pipTrialStatus" role="status">MP3を読み込んだ後、Safariから小窓表示を開始してください。</p><details class="settings-card" style="margin-top:10px;padding:10px"><summary>PiP操作ログ（Safariに戻って確認）</summary><p style="font-size:.86rem">PiPの前後10秒は再生中・停止中ともチャプター移動専用です。方向不明の通知は無視します。シークバーはMP3の位置と一致しない場合があります。外部リモコンの音源送りは従来の処理を維持します。チャプター記録は通常版の保存先を使用します。ログをコピーして解析できます。ログの「動画seeking」「MediaSession seekto」「操作受付」「音源切替開始」を確認してください。教材や個人情報は記録しません。画面内のログはこのページを閉じると消えます。</p><pre id="pipDiagnosticLog" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:250px;overflow:auto;font-size:.73rem;line-height:1.5"></pre><button id="pipDiagnosticCopy" type="button">操作ログをコピー</button> <button id="pipDiagnosticClear" type="button">ログを消去</button></details>\n  <p>PiPの±10秒ボタンは再生中・停止中とも前後チャプター移動として扱います。音源は切り替えません。外部リモコンの音源操作は従来の処理を維持します。シークバーは通常の時間移動を試みます。ただし正確に10秒ドラッグした場合は区別できません。動画の長さはMP3に近いものへ自動選択します（シークバーの末端は必ずしもMP3の末端と一致しません）。iOSが操作を提供しない場合は利用できません。PiPの操作によって音源を変更しません。</p>\n</section></details>';
 container.insertAdjacentHTML('beforeend',pipMarkup);
})();

(()=>{'use strict';
// PiP-specific controller. It does not change the main audio element, saved records,
// chapter analysis, or normal-mode Media Session controls until PiP actually opens.
const video=document.getElementById('pipTrialVideo');
const status=document.getElementById('pipTrialStatus');
const safariNotice=document.getElementById('pipSafariNotice');
const bridge=window.__elpPipBridge;
const startButton=document.getElementById('pipStart');
const stopButton=document.getElementById('pipStop');
const say=s=>{status.textContent=s};
const standalone=window.navigator.standalone===true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
const safariIOS=/iPad|iPhone|iPod/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
const supportsWebKit=typeof video.webkitSetPresentationMode==='function';
let pipActive=false, closing=false, internalSeek=false, internalSeekTimer=0, lastAudioPush=0, lastVideoPosition=0, syncingPlayback=false, generation=0;
let lastPipTransportCommand=0, lastPipTransportDirection=0;
let lastNativeSeekAt=0, latestNativeSeekTarget=NaN, pendingTrackChange=false;
let pendingTrackTimer=0, lastRewindAt=0, lastSeekStart=NaN;
let seekFromTimeline=NaN;
let rearmTimer=0,rearming=false;
let queuedTrackDirection=0, queuedUntil=0, lastNativeHandled=0;
let videoSyncAnchor=NaN, videoSyncAt=0, alignAfterLoadTimer=0, trackSwitchSerial=0;
let lastUserSeekAt=0, lastUserSeekDirection=0;
let piPSeekOrigin=NaN, piPSeekOriginAt=0, lastSeekWasTransport=false;
let lastObservedVideoTime=NaN, lastAudioSourceName='', pausedNavSettleUntil=0, lastUnclassifiedPausedSeekAt=0, ignoredPausedSeekCount=0;
// v16: detect a native PiP controller repeating the same stale seek after a
// paused MP3 source change. Recover at most once per track, only when stalled.
let pipStallSource='',pipStallSample=NaN,pipStallCount=0,pipStallLastAt=0;
let pipStallRepairedSource='',pipStallRepairTimer=0,pipStallRepairBusy=false;
let pipStallSerial=0;
// Keep PiP seekto targets independent from changing MP3 track timelines.
let previousSeektoTarget=NaN, previousSeektoAt=0;
let lastVideoSeekTarget=NaN;
// v21: a repeated seeking event at the exact same video time does not
// identify a direction. Never infer a forward press from previous inputs.
// In particular, this protects an actual Back press from being misrouted.
function resetFrozenForward(){} // compatibility for earlier lifecycle hooks
function pausedVideoDirection(videoDelta, observedDelta, anchorDelta){
 const step=n=>Number.isFinite(n)&&Math.abs(n)>=7.2&&Math.abs(n)<=12.8?Math.sign(n):0;
 // Use real movement of the video cursor ahead of a potentially stale anchor.
 const direct=step(videoDelta);
 if(direct)return direct;
 // v20 often reported videoDelta=0 and repeated the same seek target after
 // switching audio. This contains no verifiable direction: ignore safely.
 if(Number.isFinite(videoDelta)&&Math.abs(videoDelta)<0.5)return 0;
 // Fall back only when the independent readings agree.
 const obs=step(observedDelta),anch=step(anchorDelta);
 return obs&&anch&&obs===anch?obs:0;
}

// Several iOS paths send seekto for ±10s buttons instead of a video seeking event.
// Avoid converting long slider seeks, and never let identical callbacks double-navigate.
function nativeTenSecond(delta){return Number.isFinite(delta) && Math.abs(Math.abs(delta)-10)<2.25 ? Math.sign(delta):0}
function queueOrMove(direction,origin){
 const now=performance.now();
 if(now-lastNativeHandled<570 && direction===lastUserSeekDirection){trace('操作重複防止',origin);return}
 lastNativeHandled=now;lastUserSeekDirection=direction;
 if(!bridge?.ready()){
  // Preserve one native command while a selected MP3 is being loaded.
  if(pendingTrackChange){queuedTrackDirection=direction;queuedUntil=now+5500;trace('音源読込中の操作を予約',origin+' '+direction)}
  return;
 }
 moveExternal(direction);
 ignoredPausedSeekCount=0;trace('操作受付',origin+' '+direction);
}
function drainQueue(){
 if(!queuedTrackDirection)return;
 const d=queuedTrackDirection, until=queuedUntil;
 queuedTrackDirection=0;
 if(performance.now()<until && bridge?.ready()){
  trace('予約操作を実行',String(d));
  // Let the newly loaded source finish updating its own media state.
  setTimeout(()=>{if(pipActive && bridge?.ready() && !pendingTrackChange)moveExternal(d)},400);
 }
}
// iOS may stop reporting ±10s seeks after a paused source switch. Try a silent
// play/pause pulse of the PiP-only video, without touching the real audio.
// Do not pulse the video with play()/pause() while the real MP3 is paused.
// This previously risked leaving the iOS PiP transport in an inconsistent state.
function rearmPausedPip(){
 if(!pipActive||closing||!ready())return;
 // Alignment only. Never play a video solely to re-arm the remote controls.
 setTimeout(()=>{if(pipActive&&!closing&&ready())pushAudioPosition(true)},520);
}
function syncToCurrentAudio(reason){
 clearTimeout(alignAfterLoadTimer);
 const seq=trackSwitchSerial;
 alignAfterLoadTimer=setTimeout(()=>{
  if(!pipActive||closing||!ready()||pendingTrackChange||seq!==trackSwitchSerial)return;
  if(bridge.audio.paused){trace('停止中の再同期省略',reason);return;}
  if(video.seeking||internalSeek){syncToCurrentAudio(reason);return}
  trace('PiP位置再同期',reason);
  pushAudioPosition(true);
 },680);
}

function rebasePausedVideoForNewTrack(){
 if(!pipActive||closing||!ready()||!bridge.audio.paused)return;
 // v14 diagnosis: setting video.currentTime=90 after every MP3 source switch
 // sometimes overwrites the iOS PiP controller's actual seek cursor (e.g.
 // video seeks 0->12.1 after a 90s rebase). Preserve an already valid cursor.
 const now=performance.now();
 const pos=video.currentTime;
 const duration=Number.isFinite(video.duration)?video.duration:14400;
 const safe=Number.isFinite(pos)&&pos>=25&&pos<=duration-25;
 if(safe){
  lastVideoPosition=pos;
  lastObservedVideoTime=pos;
  videoSyncAnchor=pos;
  videoSyncAt=now;
  trace('停止中PiP時計を保持',fmt(pos)+' / MP3='+fmt(bridge.audio.currentTime));
  return;
 }
 // Only rebase near the video's beginning/end where ±10 controls are clipped.
 // This branch is experimental and does not change the real MP3 position.
 const target=Math.min(90,Math.max(35,duration-30));
 internalSeek=true;
 clearTimeout(internalSeekTimer);
 try{
  video.currentTime=target;
  lastVideoPosition=target;
  lastObservedVideoTime=target;
  videoSyncAnchor=target;
  videoSyncAt=now;
  previousSeektoTarget=NaN;
  trace('停止中PiP時計を端から復帰',fmt(pos)+'→'+fmt(target)+' / MP3='+fmt(bridge.audio.currentTime));
 }catch(e){trace('PiP時計復帰エラー',e.message||String(e))}
 internalSeekTimer=setTimeout(()=>{
  internalSeek=false;
  // Record whether iOS actually honored the seek; never pretend it succeeded.
  trace('PiP時計復帰の実測',fmt(video.currentTime)+' / 目標='+fmt(target));
 },600);
}

function observeStalledPausedSeek(rawVideoTime,now){
 if(!pipActive||closing||pendingTrackChange||!ready()||!bridge.audio.paused)return;
 const source=bridge.track?.()||'';
 // Do not conflate new track / native timeline changes with an old stall.
 if(source!==pipStallSource){pipStallSource=source;pipStallSample=NaN;pipStallCount=0;pipStallLastAt=0}
 const same=Number.isFinite(pipStallSample)&&Math.abs(rawVideoTime-pipStallSample)<0.4;
 const interval=now-pipStallLastAt;
 if(same&&interval>350&&interval<12000)pipStallCount++;
 else pipStallCount=1;
 pipStallSample=rawVideoTime;pipStallLastAt=now;
 if(pipStallCount!==2||pipStallRepairedSource===source||pipStallRepairBusy)return;
 // The previous code re-seeked on every source change; that broke healthy
 // controls. Recover only after TWO separate no-movement seek notifications.
 pipStallRepairedSource=source;
 pipStallRepairBusy=true;
 const serial=++pipStallSerial;
 trace('停止中PiP操作の停滞を検出',source+' 動画='+fmt(rawVideoTime)+' / 1回だけ時計再設定');
 clearTimeout(pipStallRepairTimer);
 pipStallRepairTimer=setTimeout(()=>{
  if(serial!==pipStallSerial||!pipActive||closing||pendingTrackChange||!ready()||!bridge.audio.paused){pipStallRepairBusy=false;return}
  const duration=Number.isFinite(video.duration)?video.duration:14400;
  // Native PiP ±10 transport needs room in both directions. Use a nearby
  // distinct target so Safari is forced to refresh the native clock.
  const old=video.currentTime;
  // A distinct real seek is needed to re-prime the native timeline, even when
  // the stale cursor is between 35 and 90 s. Never 'repair' to the same time.
  const candidates=[120,65,180,45].filter(t=>t<duration-25&&t>25);
  const target=candidates.sort((a,b)=>Math.abs(b-old)-Math.abs(a-old))[0];
  if(!Number.isFinite(target)){trace('PiP時計の復帰不可','十分な動画長なし');pipStallRepairBusy=false;return}
  internalSeek=true;
  clearTimeout(internalSeekTimer);
  try{
   video.currentTime=target;
   lastVideoPosition=target;lastObservedVideoTime=target;
   videoSyncAnchor=target;videoSyncAt=performance.now();
   previousSeektoTarget=NaN;
   trace('PiP時計を停滞時のみ復帰',fmt(old)+'→'+fmt(target));
  }catch(e){trace('PiP時計復帰エラー',String(e))}
  internalSeekTimer=setTimeout(()=>{
   internalSeek=false;pipStallRepairBusy=false;
   const measured=video.currentTime;
   lastVideoPosition=measured;lastObservedVideoTime=measured;
   videoSyncAnchor=measured;videoSyncAt=performance.now();
   trace('PiP時計復帰実測',fmt(measured));
  },650);
 },180);
}
function resetStallOnTrackChange(){
 ++pipStallSerial;
 clearTimeout(pipStallRepairTimer);
 pipStallRepairBusy=false;pipStallCount=0;pipStallSample=NaN;
 pipStallLastAt=0;
 // Preserve the previous track's repaired marker only for that source;
 // a source seen again later may be retried when truly stalled.
 pipStallRepairedSource='';pipStallSource=bridge.track?.()||'';
}

function finishTrackTransition(){
 clearTimeout(pendingTrackTimer);
 pendingTrackTimer=setTimeout(()=>{
  pendingTrackChange=false;
  if(pipActive&&ready()&&!bridge.audio.paused){
   syncToCurrentAudio('切替後の再同期');
  }
},1500);
}
const diagnostic=document.getElementById('pipDiagnosticLog');
const diagnosticRows=[];
function trace(what,detail=''){
 const line=new Date().toLocaleTimeString('ja-JP',{hour12:false})+' '+what+(detail?' '+detail:'');
 diagnosticRows.push(line);
 if(diagnosticRows.length>130)diagnosticRows.shift();
 if(diagnostic)diagnostic.textContent=diagnosticRows.join('\n');
}
function fmt(t){return Number.isFinite(t)?t.toFixed(1):'?'}
document.getElementById('pipDiagnosticClear')?.addEventListener('click',()=>{diagnosticRows.length=0;if(diagnostic)diagnostic.textContent=''})
document.getElementById('pipDiagnosticCopy')?.addEventListener('click',async()=>{
 const content=diagnosticRows.join('\n')||'PiPログなし';
 try{await navigator.clipboard.writeText(content);say('PiP操作ログをコピーしました')}catch(e){
  const ta=document.createElement('textarea');ta.value=content;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');say('PiP操作ログをコピーしました')}catch(x){say('コピーに失敗しました。ログを選択してコピーしてください')}ta.remove()
 }
});
const videoLengths=[5,15,30,60,120,240];
const PIP_HEADROOM=18; // Native rewind should be possible even when audio is at 0 sec.
function chooseVideo(){
 if(!ready()||isPip())return;
 const mins=(bridge.audio.duration+PIP_HEADROOM+2)/60;
 const size=videoLengths.find(v=>mins<=v-0.05)||240;
 const path='pip-'+size+'m.mp4';
 if(!video.src.endsWith('/'+path)){video.src=path;video.load()}
}
function isPip(){return document.pictureInPictureElement===video || video.webkitPresentationMode==='picture-in-picture'}
function showEnvironment(){
 if(standalone){safariNotice.textContent='⚠ ホーム画面アプリで起動中。Safariの通常タブで開いてください。';return}
 safariNotice.textContent=safariIOS?'✓ Safari通常タブです。MP3を選択してからPiPを開始してください。':'iPhone Safari通常タブでの利用を推奨します。';
}
showEnvironment();
function ready(){return !!bridge?.ready() && Number.isFinite(bridge.audio.duration) && bridge.audio.duration>0}
function videoTimeFromAudio(){return Math.max(0,Math.min((bridge.audio.currentTime||0)+PIP_HEADROOM,(Number.isFinite(video.duration)?video.duration:14400)-1))}
function positionState(){
 // Keep the native PiP video timeline stable across stopped MP3 track switches.
 if(pipActive)return; // PiP uses the video as its native timeline.
 if(!pipActive||!ready()||!('mediaSession' in navigator)||!navigator.mediaSession.setPositionState)return;
 try{navigator.mediaSession.setPositionState({duration:bridge.audio.duration,playbackRate:bridge.audio.playbackRate||1,position:Math.min(bridge.audio.currentTime||0,bridge.audio.duration)})}catch(e){}
}
function pushAudioPosition(force=false){
 if(!pipActive||closing||!ready()||video.seeking||internalSeek)return;
 // Do not programmatically seek a paused PiP video after changing MP3 source.
 // iOS may then fail to dispatch the next transport seek until play/pause toggles.
 if(bridge.audio.paused && !force)return;
 if(bridge.audio.paused && pausedNavSettleUntil>performance.now())return;
 const desired=videoTimeFromAudio();const now=performance.now();
 if(!force && (now-lastAudioPush<900 || Math.abs(video.currentTime-desired)<1.7))return;
 if(Math.abs(video.currentTime-desired)>0.75){
  internalSeek=true;
  try{video.currentTime=desired;lastVideoPosition=desired;videoSyncAnchor=desired;videoSyncAt=now}catch(e){}
  clearTimeout(internalSeekTimer);
  internalSeekTimer=setTimeout(()=>{internalSeek=false},450);
 }
 lastAudioPush=now;
 if(!internalSeek&&!video.seeking){videoSyncAnchor=desired;videoSyncAt=now}
 positionState();
}
function updatePlaybackFromAudio(){
 if(!pipActive||closing||!bridge?.ready()||syncingPlayback)return;
 // Use video only as the iOS PiP transport. The audio tag remains authoritative.
 const shouldPlay=!bridge.audio.paused;
 if(shouldPlay && video.paused){
  syncingPlayback=true;
  const promise=video.play();if(promise?.catch)promise.catch(()=>{});
  setTimeout(()=>{syncingPlayback=false},250);
 }else if(!shouldPlay&&!video.paused){
  syncingPlayback=true;video.pause();setTimeout(()=>{syncingPlayback=false},250);
 }
 positionState();
}
// PiP has only one responsibility: chapter transport, regardless of play/pause.
// It must never call the audio-source-switching bridge.external() handler.
// Native Bluetooth nexttrack/previoustrack remain mapped to the original
// player actions in registerPiPActions(), not this PiP-only function.
// v23: after a chapter jump with MP3 paused, re-prime the native PiP clock
// to the chapter's actual playback time. This never starts the MP3 or changes
// its source. In v22 the native PiP cursor could remain stuck after one jump.
let pausedChapterRearmTimer=0, pausedChapterRearmSerial=0;
function rearmPausedChapterClock(origin){
 const seq=++pausedChapterRearmSerial;
 clearTimeout(pausedChapterRearmTimer);
 pausedChapterRearmTimer=setTimeout(()=>{
  if(seq!==pausedChapterRearmSerial||!pipActive||closing||!ready()||!bridge.audio.paused)return;
  if(internalSeek||video.seeking){rearmPausedChapterClock(origin+' / シーク完了待ち');return}
  const duration=Number.isFinite(video.duration)?video.duration:14400;
  const target=Math.max(12,Math.min((bridge.audio.currentTime||0)+PIP_HEADROOM,duration-12));
  const old=video.currentTime;
  if(Math.abs(target-old)<0.6){
   lastVideoPosition=old;lastObservedVideoTime=old;
   videoSyncAnchor=old;videoSyncAt=performance.now();
   trace('停止中PiP位置を維持',origin+' '+fmt(old));
   return;
  }
  internalSeek=true;
  clearTimeout(internalSeekTimer);
  try{
   video.currentTime=target;
   lastVideoPosition=target;lastObservedVideoTime=target;
   videoSyncAnchor=target;videoSyncAt=performance.now();
   previousSeektoTarget=NaN;
   trace('停止中チャプター位置へPiP再設定',origin+' '+fmt(old)+'→'+fmt(target));
  }catch(e){trace('停止中PiP再設定エラー',String(e))}
  internalSeekTimer=setTimeout(()=>{
   internalSeek=false;
   const actual=video.currentTime;
   lastVideoPosition=actual;lastObservedVideoTime=actual;
   videoSyncAnchor=actual;videoSyncAt=performance.now();
   trace('停止中PiP再設定実測',fmt(actual)+' / 目標='+fmt(target));
  },500);
 },520);
}
function moveExternal(direction){
 if(!bridge?.ready())return;
 const now=performance.now();
 lastPipTransportCommand=now;
 lastPipTransportDirection=direction;
 const wasPaused=bridge.audio.paused;
 trace('PiPチャプター指示',(direction>0?'進む':'戻る')+' / '+(wasPaused?'停止':'再生'));
 if(direction<0){
  const result=bridge.pipBackward?.();
  trace('PiP戻る移動先',result?JSON.stringify(result):'取得不可');
 }else{
  bridge.pipResetPrevious?.();
  bridge.chapter?.(1);
 }
 // v23 trials restoring the PiP control clock after a paused chapter jump.
 // Do not touch source switching or native Bluetooth remote handlers.
 if(wasPaused){rearmPausedChapterClock('チャプター操作後')}
 else setTimeout(()=>{if(pipActive&&!closing&&ready()&&!bridge.audio.paused&&!video.seeking)pushAudioPosition(true)},650);
 trace('PiPチャプター受付','音源は変更しない');
}
function registerPiPActions(){
 if(!('mediaSession' in navigator))return;
 const actions={
  play:()=>{trace('MediaSession','play');if(bridge?.ready())bridge.play()},
  pause:()=>{trace('MediaSession','pause');if(bridge?.ready())bridge.pause()},
  nexttrack:()=>{trace('MediaSession','nexttrack / 外部リモコン従来動作');bridge?.external?.(1)},
  previoustrack:()=>{trace('MediaSession','previoustrack / 外部リモコン従来動作');bridge?.external?.(-1)},
  seekforward:()=>{trace('MediaSession','seekforward');moveExternal(1)},
  seekbackward:()=>{trace('MediaSession','seekbackward');moveExternal(-1)},
  seekto:(details)=>{
   trace('MediaSession','seekto '+fmt(details?.seekTime));
   if(!ready()||!Number.isFinite(details.seekTime))return;
   const now=performance.now();
   const audioDiff=details.seekTime-(bridge.audio.currentTime||0);
   const consecutiveDiff=Number.isFinite(previousSeektoTarget)?details.seekTime-previousSeektoTarget:NaN;
   // A native seekto can remain in the old video's time coordinates after
   // changing MP3 files. Relative movement can still be exactly +/-10 seconds.
   // The MP3 position resets on every paused track change: compare native
   // seekto targets with each other, not with the newly selected MP3 clock.
   const direction=bridge.audio.paused?nativeTenSecond(consecutiveDiff):
     (nativeTenSecond(consecutiveDiff)||nativeTenSecond(audioDiff));
   trace('seekto分析','音声差='+fmt(audioDiff)+' 前回差='+fmt(consecutiveDiff)+' 停止='+bridge.audio.paused);
   previousSeektoTarget=details.seekTime;previousSeektoAt=now;
   if(direction){
    trace('seektoをリモコン操作へ変換',String(direction));
    queueOrMove(direction,'MediaSession seekto');
    if(pipActive&&!bridge.audio.paused)setTimeout(()=>pushAudioPosition(true),380);
    return;
   }
   // Never make a stalled paused MP3 jump to an unrelated video timestamp.
   if(bridge.audio.paused){trace('停止中seektoを保留',fmt(details.seekTime));return}
   bridge.seek(details.seekTime);pushAudioPosition(true)
  }
 };
 for(const [action,fn] of Object.entries(actions)){try{navigator.mediaSession.setActionHandler(action,fn)}catch(e){}}
 positionState();
}
function pipChanged(){
 const active=isPip();
 if(active===pipActive)return;
 pipActive=active;
 startButton.textContent=active?'PiP表示中（16:9）':'SafariでPiP小窓を開始（16:9）';
 if(active){
  window.__elpPipActive=true;
  closing=false;generation++;
  resetFrozenForward();trace('PiP','表示開始');previousSeektoTarget=NaN;previousSeektoAt=0;registerPiPActions();pausedNavSettleUntil=0;pushAudioPosition(true);updatePlaybackFromAudio();
  say('PiP v23：停止中のチャプター移動後にPiP時計を再設定します。音源切替はプレーヤー本体または外部リモコンで行ってください。');
 }else{
  window.__elpPipActive=false;
  closing=true;generation++;
  ++pausedChapterRearmSerial;clearTimeout(pausedChapterRearmTimer);resetFrozenForward();trace('PiP','表示終了');clearTimeout(pipStallRepairTimer);pipStallRepairBusy=false;pipStallSerial++;clearTimeout(rearmTimer);clearTimeout(alignAfterLoadTimer);clearTimeout(pendingTrackTimer);pendingTrackChange=false;queuedTrackDirection=0;bridge?.restoreMediaActions?.();
  // Pausing PiP video must never pause the original MP3 on PiP exit.
  video.pause();
  say('PiPを終了しました。MP3本体の再生には影響しません。');
 }
}
video.addEventListener('webkitpresentationmodechanged',pipChanged);
video.addEventListener('enterpictureinpicture',pipChanged);
video.addEventListener('leavepictureinpicture',pipChanged);
video.addEventListener('play',()=>{
 if(!pipActive||closing||syncingPlayback||!bridge?.ready())return;
 if(bridge.audio.paused)bridge.play();
});
video.addEventListener('pause',()=>{
 if(!pipActive||closing||syncingPlayback||!bridge?.ready())return;
 if(!bridge.audio.paused)bridge.pause();
});
// Capture the native video timeline seek. Do not overwrite the seek target
// with a timeupdate snapshot: that was the reason v1 lost the seek command.
// v5: retain the proven v3 forward-step detection (target minus audio time)
// and add video-time fallback ONLY for the backward command. Using a wider
// heuristic for both directions regressed forward movement in v4.
video.addEventListener('seeking',()=>{
 if(!pipActive||closing||internalSeek)return;
 const now=performance.now();
 if(!ready()||pendingTrackChange){
  trace('動画seeking / 読込中',fmt(video.currentTime));
  return;
 }
 const rawVideoTime=video.currentTime;
 const videoTarget=Math.max(0,rawVideoTime-PIP_HEADROOM);
 const target=Math.min(videoTarget,bridge.audio.duration);
 const before=bridge.audio.currentTime||0;
 const delta=target-before;
 const videoDelta=rawVideoTime-lastVideoPosition;
 // A paused PiP video can be offset from the newly chosen MP3's timeline.
 // Its own 10-second jumps still reliably encode forward/backward input.
 const observedDelta=Number.isFinite(lastObservedVideoTime)?rawVideoTime-lastObservedVideoTime:NaN;
 // The video timeupdate event may already reflect the native seek target.
 // A programmatically synchronized position is a more stable reference.
 const anchorDelta=Number.isFinite(videoSyncAnchor)?rawVideoTime-videoSyncAnchor:NaN;
 // Keep v3/v5 forward test, which worked on an actual iPhone.
 const videoMoved=Number.isFinite(observedDelta)&&Math.abs(observedDelta)>=7.2&&Math.abs(observedDelta)<=12.8 ||
   Number.isFinite(anchorDelta)&&Math.abs(anchorDelta)>=7.2&&Math.abs(anchorDelta)<=12.8 ||
   Number.isFinite(videoDelta)&&Math.abs(videoDelta)>=7.2&&Math.abs(videoDelta)<=12.8;
 // Stopped MP3 changes always reset its playback position to zero. Its delta
 // cannot be evidence of a native ±10 PiP button. Require VIDEO motion.
 const forwardV3=!bridge.audio.paused&&delta>=8.4&&delta<=11.6;
 // The added video headroom lets rewind seek the full 10s at chapter start.
 const backwardAudio=!bridge.audio.paused&&delta<=-8.4&&delta>=-11.6;
 const backwardVideo=(videoDelta<=-7.2&&videoDelta>=-12.8)||(anchorDelta<=-7.2&&anchorDelta>=-12.8)||(observedDelta<=-7.2&&observedDelta>=-12.8);
 const forwardAnchor=(anchorDelta>=8.4&&anchorDelta<=11.6)||(observedDelta>=8.4&&observedDelta<=11.6);
 const direction=bridge.audio.paused?
   pausedVideoDirection(videoDelta,observedDelta,anchorDelta):
   (forwardV3||forwardAnchor)?1:(backwardAudio||backwardVideo)?-1:0;
 trace('動画seeking',fmt(before)+'→'+fmt(target)+' audioΔ='+fmt(delta)+' videoΔ='+fmt(videoDelta)+' observedΔ='+fmt(observedDelta)+' anchorΔ='+fmt(anchorDelta)+' 判定='+direction+' '+(bridge.audio.paused?'停止':'再生'));
 lastObservedVideoTime=rawVideoTime;
 if(direction){
  pipStallCount=0;pipStallSample=NaN;resetFrozenForward();
  const fromMediaAction=now-lastPipTransportCommand<850&&lastPipTransportDirection===direction;
  if(!fromMediaAction)queueOrMove(direction,'動画seeking');
  else trace('重複イベント','処理済み');
  // Reset video to the actual MP3 timeline. Prevent the reset from being
  // misread as another user seek.
  if(!bridge.audio.paused && !pendingTrackChange){
   // When actively playing, align video clock with the new chapter only after
   // the native seek has completed; never seek again from the seeking callback.
   setTimeout(()=>{if(pipActive&&!closing&&ready()&&!bridge.audio.paused&&!video.seeking)pushAudioPosition(true)},650);
  }else{
   trace('停止中：PiP動画を再シークせず維持','連続操作受付のため');
   lastVideoPosition=rawVideoTime;
   videoSyncAnchor=rawVideoTime;videoSyncAt=now;
  }
  lastNativeSeekAt=now;latestNativeSeekTarget=target;
  return;
 }
 // Long drags remain time seeks; +18s offset is stripped here.
 if(Math.abs(delta)>0.45){
  if(bridge.audio.paused){
   // Native seek events following a source switch can use stale video time
   // coordinates. Do not corrupt the new MP3 seek position on unknown events.
   if(now-lastUnclassifiedPausedSeekAt>2500)ignoredPausedSeekCount=0;
   lastUnclassifiedPausedSeekAt=now;ignoredPausedSeekCount++;
   if(ignoredPausedSeekCount===1 || ignoredPausedSeekCount%5===0){
    trace('停止中の不明シークは無視',fmt(rawVideoTime)+' / MP3='+fmt(before)+' / 動画='+fmt(video.currentTime)+' / 連続回数='+ignoredPausedSeekCount);
   }
   if(!videoMoved&&Math.abs(delta)>=8.4&&Math.abs(delta)<=11.6){trace('誤判定防止','動画が動いていないためチャプター移動しない')}
   lastVideoPosition=rawVideoTime;lastObservedVideoTime=rawVideoTime;
   if(Math.abs(videoDelta)<0.5&&Math.abs(observedDelta)<0.5){
    trace('停止中の方向不明','同位置の通知なのでチャプター移動しない');
   }
   return;
  }
  bridge.seek(target);lastVideoPosition=rawVideoTime;videoSyncAnchor=rawVideoTime;positionState();
  trace('シークバー','位置 '+fmt(target));
 }
 lastNativeSeekAt=now;latestNativeSeekTarget=target;
});
video.addEventListener('seeked',()=>{if(internalSeek){clearTimeout(internalSeekTimer);internalSeekTimer=setTimeout(()=>{internalSeek=false},350)}});
video.addEventListener('timeupdate',()=>{if(!pipActive||closing||internalSeek||video.seeking)return;lastVideoPosition=video.currentTime; if(!Number.isFinite(lastObservedVideoTime))lastObservedVideoTime=video.currentTime});
video.addEventListener('error',()=>say('PiP用動画を読み込めません。ZIP内のpip-○m.mp4をすべて配置してください。'));
video.addEventListener('loadedmetadata',()=>{if(!pipActive)say('PiP用動画を読み込みました。MP3を選択してPiPを開始してください。')});
for(const event of ['timeupdate','seeked','durationchange','loadedmetadata']){
 bridge?.audio.addEventListener(event,()=>{if(pipActive){if(event==='loadedmetadata'){trace('MP3','loadedmetadata '+fmt(bridge.audio.duration)+' / '+(bridge.track?.()||''));pendingTrackChange=false;clearTimeout(pendingTrackTimer);chooseVideo();if(!bridge.audio.paused)syncToCurrentAudio('MP3読込完了');else setTimeout(rebasePausedVideoForNewTrack,160);drainQueue();}if(!pendingTrackChange && !bridge.audio.paused)pushAudioPosition(event!=='timeupdate');if(event==='durationchange')positionState()}else if(event==='loadedmetadata'||event==='durationchange')chooseVideo()});
}
for(const event of ['play','pause','ended'])bridge?.audio.addEventListener(event,()=>{if(pipActive)trace('MP3',event);updatePlaybackFromAudio();if(event==='play'&&pipActive){++pausedChapterRearmSerial;clearTimeout(pausedChapterRearmTimer);resetFrozenForward();pausedNavSettleUntil=0;setTimeout(()=>pushAudioPosition(true),1100)}});
bridge?.audio.addEventListener('emptied',()=>{if(pipActive)trace('MP3','emptied / 読み込み開始')});
startButton.addEventListener('click',()=>{
 if(standalone){say('Safariの通常タブから開いてください。');return}
 if(!ready()){say('先にMP3を読み込み、再生時間が表示されたことを確認してください。');return}
 chooseVideo();
 if(isPip()){say('すでにPiP表示中です。');return}
 if(supportsWebKit&&typeof video.webkitSupportsPresentationMode==='function'&&!video.webkitSupportsPresentationMode('picture-in-picture')){
  say('このSafariではPiPを開始できません。Safariの動画コントロールも確認してください。');return;
 }
 closing=false;
 // Set initial timeline before entering PiP, without writing to the main MP3.
 try{video.currentTime=videoTimeFromAudio()}catch(e){}
 try{
  const p=video.play();if(p?.catch)p.catch(e=>say('動画再生に失敗: '+e.message));
  if(supportsWebKit)video.webkitSetPresentationMode('picture-in-picture');
  else if(typeof video.requestPictureInPicture==='function'){
   const q=video.requestPictureInPicture();if(q?.catch)q.catch(e=>say('PiP起動に失敗: '+e.message));
  }else say('PiP非対応です。Safariの通常タブでお試しください。');
 }catch(e){say('PiP起動エラー: '+e.message)}
});
stopButton.addEventListener('click',()=>{
 closing=true;
 try{
  if(video.webkitPresentationMode==='picture-in-picture'&&supportsWebKit)video.webkitSetPresentationMode('inline');
  else if(document.pictureInPictureElement===video&&document.exitPictureInPicture)document.exitPictureInPicture().catch(()=>{});
  pipChanged();
 }catch(e){say('PiP終了エラー: '+e.message)}
});
document.getElementById('pipTrialPrev').addEventListener('click',()=>{if(bridge?.ready())moveExternal(-1);else say('先にMP3を読み込んでください。')});
document.getElementById('pipTrialNext').addEventListener('click',()=>{if(bridge?.ready())moveExternal(1);else say('先にMP3を読み込んでください。')});
document.getElementById('pipTrialPlay').addEventListener('click',()=>{if(!bridge?.ready()){say('先にMP3を読み込んでください。');return}if(bridge.audio.paused)bridge.play();else bridge.pause()});
})();

