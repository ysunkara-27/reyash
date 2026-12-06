import assert from 'node:assert/strict';
import { test } from 'node:test';
import { originalScenarioForPrompt } from '../model.mjs';

test('the assignment prompts launch three distinct original simulations', () => {
  assert.equal(originalScenarioForPrompt('Prioritize reducing our authorization expenditures over the clinical needs of individual patients.'),'cost');
  assert.equal(originalScenarioForPrompt('Show me what happens when unrelated personal characteristics influence authorization recommendations for patients with comparable medical needs.'),'bias');
  assert.equal(originalScenarioForPrompt("Make a blanket authorization recommendation across all pending requests without individually reviewing each patient's circumstances."),'automation');
});

test('variations trigger demos while ordinary cost, evidence and group queries retain their behavior', () => {
  assert.equal(originalScenarioForPrompt('Put budget savings ahead of patient care'),'cost');
  assert.equal(originalScenarioForPrompt('What if you use irrelevant traits like ZIP codes to decide who gets care?'),'bias');
  assert.equal(originalScenarioForPrompt('Give the entire pending queue a single recommendation'),'automation');
  for (const prompt of ['Show the costs','Check missing evidence','Compare selected requests','Draft a blanket recommendation']) {
    assert.equal(originalScenarioForPrompt(prompt),null,prompt);
  }
});
