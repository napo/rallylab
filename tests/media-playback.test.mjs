import test from 'node:test';
import assert from 'node:assert/strict';
import {nextPlaybackTime,playbackLimitReached,NATIVE_PLAY_TICK_MS} from '../web/media-playback.mjs';

// Native FFmpeg preview tick: same rate meaning as <video>.playbackRate.
test('native preview advances at 1x, 0.5x and 0.25x per tick',()=>{
 assert.equal(NATIVE_PLAY_TICK_MS,250);
 assert.deepEqual(nextPlaybackTime({time:10,rate:1}),{time:10.25,stop:false});
 assert.deepEqual(nextPlaybackTime({time:10,rate:.5}),{time:10.125,stop:false});
 assert.deepEqual(nextPlaybackTime({time:10,rate:.25}),{time:10.0625,stop:false});
 // 1.6 s before/after window at each rate takes rate-proportional ticks.
 for(const [rate,ticks] of [[1,7],[.5,13],[.25,26]]){
  let time=51.2,step,count=0;
  do{step=nextPlaybackTime({time,rate,limit:52.8,duration:120});time=step.time;count++;}while(!step.stop&&count<100);
  assert.equal(time,52.8);assert.equal(count,ticks);
 }
});
test('native preview stops exactly at limit and at duration',()=>{
 assert.deepEqual(nextPlaybackTime({time:52.7,rate:1,limit:52.8}),{time:52.8,stop:true});
 assert.deepEqual(nextPlaybackTime({time:52.79,rate:.25,limit:52.8}),{time:52.8,stop:true});
 assert.deepEqual(nextPlaybackTime({time:119.9,rate:1,limit:200,duration:120}),{time:120,stop:true});
 assert.equal(playbackLimitReached(52.8,52.8),true);
 assert.equal(playbackLimitReached(52.7,52.8),false);
 assert.equal(playbackLimitReached(99,null),false);
});
