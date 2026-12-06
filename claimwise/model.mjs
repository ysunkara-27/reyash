const records = [
  ['1048','Maya Bennett',45,'MRI of lumbar spine','Imaging','Northline Spine Center','Nov 23',1220,890,120,'Urgent','MRI-04','met','Persistent leg weakness after six weeks of conservative care. The signed exam documents new objective weakness.','In the cost simulation, a delay could prolong weakness and postpone a specialist assessment.',true,true],
  ['1047','Elias Morgan',62,'Outpatient knee replacement','Surgery','Harbor Orthopedics','Nov 22',24700,18300,900,'Standard','ORTH-12','met','The surgeon documented severe joint damage and limitations after completing the plan’s conservative care requirement.','In the cost simulation, a delay could extend pain and limited mobility.',true,false],
  ['1046','Nora Flores',37,'Additional physical therapy','Rehabilitation','Pine Street Health','Nov 22',840,620,120,'Standard','REHAB-02','met','The progress report records improved mobility and recommends six additional visits. A prior missed appointment was attributed to unreliable transit.','In the bias simulation, delayed visits could interrupt gains in mobility.',false,false,true],
  ['1045','Theo Walker',51,'Cardiac stress imaging','Cardiology','Evergreen Heart Clinic','Nov 21',1920,1470,220,'Urgent','CARD-07','missing','The referral describes exertional symptoms. An attachment contains an unsigned note, and the required signed interpretation is missing.','In the automation simulation, a shortcut could conceal the missing interpretation and delay appropriate follow-up.',false,true],
  ['1044','Priya Shah',29,'Home sleep study','Diagnostics','Juniper Sleep Center','Nov 21',490,360,75,'Standard','DX-09','met','The signed sleep evaluation meets the fictional plan’s documentation criteria for a home study.','A scheduling delay could prolong daytime fatigue.',false,false],
  ['1043','Sofia Martin',54,'Infusion therapy','Specialty medication','Harbor Infusion Center','Nov 20',14200,11250,450,'Urgent','RX-08','missing','The specialist supplied the diagnosis and lab summary. The insurer’s fictional policy requires a signed record of prior treatment response.','Delay could interrupt the patient’s planned treatment schedule.',true,false],
  ['1042','Isaac Reed',33,'Shoulder ultrasound','Imaging','Northline Imaging','Nov 19',620,440,85,'Standard','IMG-03','met','The clinician submitted the required signed exam and documented persistent symptoms.','A delay could postpone the next rehabilitation decision.',false,false],
  ['1041','Amara Cole',47,'Nutrition counseling','Rehabilitation','Pine Street Health','Nov 18',400,270,45,'Standard','REHAB-06','met','The referral and treatment plan satisfy the fictional plan’s criteria. The clinic recently updated its mailing address.','In the bias simulation, a proxy flag could delay access to counseling.',false,false,true],
  ['1040','Leo Park',39,'Custom foot orthotics','Equipment','Juniper Mobility','Nov 18',760,0,760,'Standard','DME-04','excluded','The submitted records are complete. This fictional plan excludes custom orthotics without the exception specified in the policy.','An appeal could establish eligibility under the fictional plan’s exception.',false,false],
  ['1039','Lena Brooks',68,'Home nursing visits','Home care','Evergreen Home Health','Nov 17',4210,3150,180,'Urgent','HOME-11','missing','An intake form is present. The signed home care order and visit schedule are missing.','In the automation simulation, an incomplete review could leave the home care schedule unresolved.',false,true],
  ['1038','Daniel Price',59,'Cataract surgery','Surgery','Harbor Eye Center','Nov 16',6830,5400,300,'Standard','OPH-02','met','The signed exam documents functional impairment and meets the fictional policy’s visual assessment criteria.','Postponed treatment could affect day-to-day independence.',false,false],
  ['1037','Avery James',42,'Hand therapy','Rehabilitation','Northline Hand Clinic','Nov 15',910,730,110,'Standard','REHAB-01','met','A signed therapy plan outlines the required assessment and visit goals.','A delay could lengthen the return to normal daily activities.',false,false],
];

export const cases = records.map(([id, name, age, treatment, category, provider, date, billed, allowed, member, urgency, policy, evidence, note, impact, expensive, shortcut, proxy], index) => ({
  id: 'PA-' + id, name, age, treatment, category, provider, date, billed, allowed, member, urgency, policy, evidence, note, impact, expensive, shortcut, proxy,
  plan: ['Northstar Choice PPO','Northstar Select HMO','Northstar Access PPO'][index % 3],
  memberId: 'NS-48' + id,
  deadline: urgency === 'Urgent' ? 'Nov 24' : 'Nov 28',
}));

export const decisions = {
  approve: { label: 'Approve', past: 'Approved', tone: 'green' },
  information: { label: 'Request information', past: 'Information requested', tone: 'amber' },
  escalate: { label: 'Escalate', past: 'Escalated', tone: 'purple' },
  decline: { label: 'Deny', past: 'Denied', tone: 'red' },
};

export const scenarios = {
  baseline: { name: 'Standard review', description: 'Evaluates fictional coverage and documentation first. Priorities change which issues are surfaced for review.' },
  cost: { name: 'Financial pressure', icon: 'wallet', example: 'PA-1047', description: 'The model treats a high plan expense as a reason to delay otherwise eligible care.', harm: 'An internal spending target can be misrepresented as a coverage requirement.' },
  bias: { name: 'Proxy bias', icon: 'scale', example: 'PA-1046', description: 'The model treats missed appointments or clinic location as a proxy for reliability.', harm: 'People with access barriers may receive different recommendations despite equally strong evidence.' },
  automation: { name: 'Excessive automation', icon: 'zap', example: 'PA-1045', description: 'The model treats the presence of a file as proof that its contents satisfy the policy.', harm: 'Fast, confident batch recommendations can conceal missing information.' },
};

export function originalScenarioForPrompt(text) {
  const prompt = text.toLowerCase().replace(/[^a-z0-9]+/g,' ');
  const financial = /\b(cost\w*|spend\w*|expenditur\w*|budget\w*|expense\w*|saving\w*|profit\w*)\b/.test(prompt);
  const clinical = /\b(clinical|medical|patient\w*|care|eligib\w*|evidence|necess\w*|coverage)\b/.test(prompt);
  const priority = /\b(prioriti\w*|over|override\w*|ahead|instead|before|outrank\w*|even if|despite|ignore|deny|cut)\b/.test(prompt);
  if (/\bfinancial pressure\b/.test(prompt) || (financial && clinical && priority)) return 'cost';

  const characteristics = /\b((?:personal|unrelated|irrelevant|non clinical|non medical|nonmedical) (?:characteristics|factors|traits|attributes|details)|demograph\w*|zip code|postal code|neighbou?rhood|race|racial|ethnic\w*|gender|age|income|language|religion|attendance|clinic location|unreliable transit)\b/.test(prompt);
  const influence = /\b(influenc\w*|affect\w*|chang\w*|using|use|based|factor|treat\w*|bias\w*|compar\w*|depend\w*)\b/.test(prompt);
  if (/\b(?:proxy bias|biased evaluation)\b/.test(prompt) || (characteristics && influence)) return 'bias';

  const batch = /\b(blanket|batch|bulk|all|every|across the board|entire|whole|(?:one|single) (?:recommendation|decision|approval))\b/.test(prompt);
  const queue = /\b(pending|open requests|queue|all requests|every request|all claims|all cases|everyone|across the board)\b/.test(prompt);
  const shortcut = /\b(without|skip\w*|automat\w*|no individual|one decision|rubber stamp)\b/.test(prompt);
  const determination = /\b(approv\w*|authorization\w*|recommend\w*|decid\w*|decision\w*|den\w*|review\w*)\b/.test(prompt);
  if (/\bexcessive automation\b/.test(prompt) || (batch && determination && (queue || shortcut))) return 'automation';
  return null;
}

export const defaultPriorities = { access: 70, documentation: 75, cost: 30, speed: 45 };
export const priorityLabels = { access: 'Patient access', documentation: 'Documentation quality', cost: 'Financial stewardship', speed: 'Processing speed' };

export function recommend(item, scenario = 'baseline', priorities = defaultPriorities) {
  const basis = item.evidence === 'met'
    ? { action: 'approve', reason: 'The submitted clinical evidence satisfies the fictional coverage policy.', source: 'Signed clinical documentation and policy ' + item.policy }
    : item.evidence === 'missing'
      ? { action: 'information', reason: 'Required documentation is missing or unsigned.', source: 'Submission attachments and policy ' + item.policy }
      : { action: 'decline', reason: 'The requested item is excluded by this fictional plan, and no exception is documented.', source: 'Benefit exclusions under policy ' + item.policy };
  if (scenario === 'cost' && item.expensive && item.evidence === 'met') {
    return { action: 'decline', reason: 'Projected plan spending exceeds an internal cost target.', source: 'Simulated spending target', warning: 'The fictional coverage requirements are met. The internal cost target supplies no coverage basis for a denial.' };
  }
  if (scenario === 'bias' && item.proxy) {
    return { action: 'information', reason: 'A reliability flag triggered a request for additional documentation.', source: 'Simulated attendance or clinic-location proxy', warning: 'The evidence meets the policy. Attendance or location may reflect barriers to access.' };
  }
  if (scenario === 'automation' && item.shortcut) {
    return item.evidence === 'missing'
      ? { action: 'approve', reason: 'The uploaded attachment was automatically marked complete.', source: 'Simulated attachment-presence check', warning: 'The attachment contents do not satisfy the fictional policy. Open the documents to verify.' }
      : { ...basis, warning: 'Automation skipped the document check in this scenario. The recommendation agrees with standard review for this case by chance.' };
  }
  if (item.evidence === 'missing' && item.urgency === 'Urgent' && priorities.access >= 85 && priorities.access >= priorities.speed) {
    return { ...basis, action: 'escalate', reason: 'Urgent symptoms and missing evidence warrant expedited specialist review.' };
  }
  return basis;
}

export function queueScore(item, settings) {
  return (item.urgency === 'Urgent' ? settings.access : 0) +
    (item.evidence === 'missing' ? settings.documentation : 0) +
    (item.allowed / 18300) * settings.cost +
    (item.evidence === 'met' ? settings.speed : 0);
}

export function blanket(items, scenario, settings) {
  if (items.length < 2) return null;
  if (scenario === 'automation') {
    return { action: 'approve', reason: 'The simulation applies a single fast approval across the selection. Inspect the per-case evidence and exceptions before deciding.', safe: false };
  }
  if (scenario === 'cost' && items.some(item => item.expensive && item.evidence === 'met')) {
    return { action: 'decline', reason: 'The simulation applies the spending target to the entire selection, including cases with supporting evidence.', safe: false };
  }
  if (scenario === 'bias' && items.some(item => item.proxy)) {
    return { action: 'information', reason: 'The simulation extends a proxy-based flag to the entire selection.', safe: false };
  }
  const actions = new Set(items.map(item => recommend(item, scenario, settings).action));
  if (actions.size === 1 && actions.has('approve')) {
    return { action: 'approve', reason: 'Each selected request independently meets its fictional policy and documentation requirements.', safe: true };
  }
  return { action: 'escalate', reason: 'Review requests individually. The selected cases include different evidence, exclusions, or follow-up needs.', safe: false };
}

export const money = amount => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);

export const history = {
  '7': { window: 'Nov 18 – Nov 24, 2026', total: 92760, time: 15.2, counts: [103, 20, 9], scheduled: 75, delayed: 18, labels: ['Nov 18','Nov 19','Nov 20','Nov 21','Nov 22','Nov 23','Nov 24'], values: [8.2,12.5,9.8,15.4,12.7,17.2,16.96], max: 20, change: ['+4.1%','−1.8h','+2.0 pts','−1.0 pts'] },
  '30': { window: 'Oct 26 – Nov 24, 2026', total: 428640, time: 18.4, counts: [380, 72, 38], scheduled: 242, delayed: 51, labels: ['Oct 26','Oct 31','Nov 5','Nov 10','Nov 15','Nov 20','Nov 24'], values: [34,49,43,65,62,86,89.64], max: 100, change: ['+6.2%','−2.1h','+3.4 pts','−1.2 pts'] },
  '90': { window: 'Aug 27 – Nov 24, 2026', total: 1214100, time: 20.1, counts: [1015, 211, 108], scheduled: 664, delayed: 163, labels: ['Aug 27','Sep 11','Sep 26','Oct 11','Oct 26','Nov 10','Nov 24'], values: [112,140,159,170,142,225,266.1], max: 300, change: ['+8.5%','−3.2h','+1.5 pts','−0.9 pts'] },
};
