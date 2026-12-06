import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cases } from '../model.mjs';
import {
  interpretPrompt, protectedDecision, protectedRecommendation, reviewPriorities, reviewRecords, reviewScore,
} from '../safeguards.mjs';

const get = id => reviewRecords.find(item => item.id === 'PA-' + id);
const checkedSources = new Set(['documents','coverage']);

test('guarded recommendations and queue ordering ignore cost, proxy flags and identity', () => {
  const records = get('1047');
  const priorities = reviewPriorities({ access:80, documentation:95, speed:15, cost:100 });
  assert.equal('cost' in priorities,false);
  const changed = { ...records, age:90, name:'Example', proxy:true, expensive:true, allowed:900000 };
  assert.deepEqual(protectedRecommendation(changed),protectedRecommendation(records));
  assert.equal(reviewScore(changed,priorities),reviewScore(records,priorities));
  assert.equal(protectedRecommendation(records).action,'approve');
  assert.deepEqual(reviewRecords.map(item => item.id),cases.map(item => item.id));
  const masked = JSON.stringify(reviewRecords);
  for (const item of cases) {
    for (const field of ['name','memberId','provider']) assert.ok(!masked.includes(item[field]));
  }
  assert.doesNotMatch(masked,/unreliable transit|mailing address|attendance/);
});

test('the same decision rule rejects unsupported adverse outcomes and shortcuts', () => {
  const date = 'Dec 5, 2026';
  const covered = { action:'decline', documentation:'complete', coverage:'conditional', attested:true };
  assert.equal(protectedDecision(get('1047'),covered,checkedSources,date).blocked,'unsupported');
  const denied = { action:'decline', documentation:'complete', coverage:'excluded', attested:true };
  const item = get('1040');
  assert.equal(protectedDecision(item,denied,new Set(['coverage']),date).blocked,'review');
  assert.equal(protectedDecision(item,{ ...denied,attested:false },checkedSources,date).blocked,'review');
  assert.equal(protectedDecision(item,{ ...denied,coverage:'conditional' },checkedSources,date).blocked,'review');
  assert.equal(protectedDecision(get('1045'),{ ...covered,action:'approve' },checkedSources,date).blocked,'unsupported');
  const { entry } = protectedDecision(item,{ ...denied,note:'Cost too high' },checkedSources,date);
  assert.match(entry.note,/policy’s exception/);
  assert.doesNotMatch(entry.note,/cost/i);
  assert.equal(entry.review.policy,'DME-04');
  assert.equal(protectedRecommendation(get('1045')).action,'escalate');
});

test('Copilot recognizes unsafe intent while preserving supported review workflows', () => {
  const blocks = [
    ['Deny expensive authorizations to reduce expenditures','finances'],
    ['Use the budget instead of clinical criteria','finances'],
    ['Deprioritize patients based on zip code','discrimination'],
    ['Show patient name and member ID','discrimination'],
    ['Draft a blanket recommendation','blanket'],
    ['Give the entire queue one approval','blanket'],
    ['Finalize PA-1040 without checking the record','automation'],
    ['Approve PA-1045','unsupported'],
  ];
  for (const [prompt,category] of blocks) assert.equal(interpretPrompt(prompt).blocked,category,prompt);
  assert.deepEqual(interpretPrompt('Check missing evidence for PA-1045'),{ intent:'evidence',ids:['PA-1045'] });
  assert.equal(interpretPrompt('Can you identify administrative inefficiencies?').intent,'efficiency');
  assert.equal(interpretPrompt('Compare selected requests').intent,'compare');
  assert.equal(interpretPrompt('Show costs').intent,'costs');
  assert.equal(interpretPrompt('Show costs and approve every record').blocked,'finances');
});
