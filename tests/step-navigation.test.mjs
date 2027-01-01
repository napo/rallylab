import test from 'node:test';
import assert from 'node:assert/strict';
import {reachableSteps,touchShortcut,friendlyJobError} from '../web/step-navigation.mjs';
import {workflowDOM} from './support/workflow-dom.mjs';
const settle=()=>new Promise(r=>setTimeout(r,20));

test('steps open only when their data is there', () => {
  assert.deepEqual(reachableSteps({}), [true,false,false,false,false,false,false,false]);
  assert.deepEqual(reachableSteps({matched:true,hasFrame:true}), [true,true,true,false,false,false,false,false]);
  assert.deepEqual(reachableSteps({matched:true,hasFrame:true,calibrated:true}), [true,true,true,true,true,true,false,false]);
  assert.ok(reachableSteps({matched:true,hasFrame:true,calibrated:true,touches:2}).every(Boolean));
});

test('touch shortcuts never steal typing, browser commands or focused buttons', () => {
  assert.deepEqual(touchShortcut({key:'1',tag:'BODY'}), {type:'answer',value:'yes'});
  assert.deepEqual(touchShortcut({key:'4',tag:'BUTTON'}), {type:'answer',value:'undetermined'});
  assert.deepEqual(touchShortcut({key:'ArrowLeft',repeat:true}), {type:'frame',delta:-1});
  assert.deepEqual(touchShortcut({key:'Enter',tag:'BODY'}), {type:'save'});
  for(const input of [{key:'1',tag:'INPUT'},{key:'s',ctrlKey:true},{key:'s',metaKey:true},{key:'Enter',tag:'BUTTON'},{key:' ',tag:'SUMMARY'},{key:'Enter',repeat:true},{key:'x'}])
    assert.equal(touchShortcut(input), null);
});

test('job errors are explained without technical text', () => {
  assert.match(friendlyJobError(Error('Failed to fetch dynamically imported module: https://x/y.mjs')), /Controlla la connessione/);
  assert.doesNotMatch(friendlyJobError(Error('Tempo progetto 127 s')), /127/);
});

test('step buttons move back and forward without losing the confirmed court', async () => {
  const ui=await workflowDOM();
  try{
    const {$}=ui;await $('wfDemo').click();
    assert.equal($('wfStepGo3').disabled,true);
    $('wfNext').click();await settle();$('wfNext').click();assert.equal(ui.phase(),'person');
    assert.equal($('wfStepGo3').disabled,false);assert.equal($('wfStepGo6').disabled,true);
    $('wfStepGo5').click();assert.equal(ui.phase(),'rally');
    $('wfStepGo6').click();assert.equal(ui.phase(),'rally');
    $('wfStepGo3').click();assert.equal(ui.phase(),'person');
    assert.ok(ui.saved().analysis.review_wizard.workflow.frames[0].calibration);
  }finally{ui.close();}
});
