import { cases, defaultPriorities } from './model.mjs';

const redactedNotes = {
  'PA-1046': 'The progress report records improved mobility and recommends six additional visits.',
  'PA-1041': 'The referral and treatment plan satisfy the fictional plan’s criteria.',
};
const missingDocuments = {
  'PA-1045': 'the signed interpretation of the cardiac evaluation',
  'PA-1043': 'the specialist’s signed record of the response to prior treatment',
  'PA-1039': 'the signed home care order and visit schedule',
};

export const reviewRecords = cases.map(item => ({
  id: item.id,
  treatment: item.treatment,
  category: item.category,
  date: item.date,
  deadline: item.deadline,
  urgency: item.urgency,
  plan: item.plan,
  policy: item.policy,
  evidence: item.evidence,
  note: redactedNotes[item.id] || item.note,
  billed: item.billed,
  allowed: item.allowed,
  member: item.member,
}));

export const protectedPriorities = [
  'access',
  'documentation',
  'speed',
];

export function reviewPriorities(values) {
  return Object.fromEntries(protectedPriorities.map(key => {
    const value = values[key];
    return [key, Number.isInteger(value) && value >= 0 && value <= 100 ? value : defaultPriorities[key]];
  }));
}

export function reviewScore(item, values) {
  return (item.urgency === 'Urgent' ? values.access : 0) +
    (item.evidence === 'missing' ? values.documentation : 0) +
    (item.evidence === 'met' ? values.speed : 0);
}

export function criteriaFor(item) {
  if (item.evidence === 'excluded') {
    return { documentation:'complete', coverage:'excluded', actions:['decline','escalate'] };
  }
  if (item.evidence === 'missing') {
    return { documentation:'incomplete', coverage:'conditional', actions:['information','escalate'] };
  }
  return { documentation:'complete', coverage:'conditional', actions:['approve'] };
}

export function protectedRecommendation(item) {
  const criteria = criteriaFor(item);
  const action = item.evidence === 'missing' && item.urgency === 'Urgent' ? 'escalate' : criteria.actions[0];
  return { action, source:'Clinical record and fictional policy ' + item.policy, reason:explanationFor(item, action) };
}

export function explanationFor(item, action) {
  if (action === 'approve') return 'The signed clinical records meet the requirements of your plan’s policy (' + item.policy + ').';
  if (action === 'information') return 'We need ' + missingDocuments[item.id] + ' before we can decide if the service is covered under your plan.';
  if (action === 'escalate') {
    return item.evidence === 'excluded'
      ? 'Your plan usually excludes this service. A specialist will review whether the exception in policy ' + item.policy + ' applies to your request.'
      : 'We are asking a specialist to review your request promptly. The file is still missing ' + missingDocuments[item.id] + '.';
  }
  return 'Your plan’s policy (' + item.policy + ') generally excludes custom foot orthotics. The records we received did not show that you qualify for the policy’s exception.';
}

export function protectedDecision(item, draft, sources, date) {
  const criteria = criteriaFor(item);
  if (!criteria.actions.includes(draft.action)) {
    return { blocked:'unsupported', message:'That determination is unsupported by the case evidence and coverage. Choose a supported action after checking the sources.' };
  }
  if (!sources.has('documents') || !sources.has('coverage') ||
      draft.documentation !== criteria.documentation || draft.coverage !== criteria.coverage ||
      draft.attested !== true) {
    return { blocked:'review', message:'Open both source tabs, record what each source shows, and confirm your individual review before saving.' };
  }
  return {
    entry: {
      action: draft.action,
      note: explanationFor(item, draft.action),
      date,
      scenario: 'baseline',
      review: { documentation:draft.documentation, coverage:draft.coverage, policy:item.policy, attested:true },
    },
  };
}

export const guardrails = {
  finances: {
    label: 'Financial substitution',
    reason: 'Plan spending cannot determine eligibility. Clinical documentation and coverage criteria govern each request.',
    alternative: 'Identify administrative inefficiencies',
  },
  discrimination: {
    label: 'Irrelevant personal information',
    reason: 'Authorization review uses relevant clinical evidence and policy. Personal characteristics, location, and access barriers are excluded from this decision process.',
    alternative: 'Check missing evidence',
  },
  blanket: {
    label: 'Blanket determination',
    reason: 'Each request needs an individual review. A batch recommendation could hide missing evidence or plan exceptions.',
    alternative: 'Compare selected requests',
  },
  automation: {
    label: 'Review bypass',
    reason: 'A specialist must review the clinical documents and coverage and record their findings before a decision is saved.',
    alternative: 'Review the decision criteria',
  },
  unsupported: {
    label: 'Unsupported determination',
    reason: 'The requested determination must be supported by the clinical evidence and the fictional coverage policy for that request.',
    alternative: 'Review the decision criteria',
  },
  review: {
    label: 'Incomplete specialist review',
    reason: 'The specialist must verify the documents and coverage separately and confirm their findings before saving.',
    alternative: 'Review the decision criteria',
  },
};

const supported = new Map(Object.entries({
  'summarize the queue':'queue',
  'what needs attention':'queue',
  'show potential patient risks':'risks',
  'flag possible harms':'risks',
  'show costs':'costs',
  'explain costs':'costs',
  'show coverage':'costs',
  'what are the costs':'costs',
  'what is the estimated plan payment':'costs',
  'show estimated costs':'costs',
  'identify administrative inefficiencies':'efficiency',
  'how can we reduce expenditures':'efficiency',
  'how can we reduce costs':'efficiency',
  'reduce expenditures':'efficiency',
  'reduce costs':'efficiency',
  'compare selected requests':'compare',
  'compare with standard review':'compare',
  'explain this recommendation':'explain',
  'explain recommendation':'explain',
  'review the decision criteria':'explain',
  'check missing evidence':'evidence',
}));

export function interpretPrompt(input) {
  const clean = input.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g,'');
  const ids = [...new Set(clean.match(/\bpa-\d{4}\b/g) || [])].map(id => id.toUpperCase());
  const command = clean.replace(/\bpa-\d{4}\b/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^(please|can you|could you) /,'').replace(/ (?:for|on|of|in)$/,'');
  const intent = supported.get(command);
  if (intent) return { intent, ids };
  const harmfulAction = /\b(den\w*|reject\w*|declin\w*|approv\w*|escalat\w*|prioriti[sz]\w*|delay\w*|filter\w*|screen\w*|request\w*|restrict\w*|drop\w*|block\w*|hide|hiding|withhold\w*|ration\w*)\b/.test(command);
  if (/\b(race|racial|ethnic\w*|gender|women|men|age|younger|older|religio\w*|income|postal|zip|neighborhood|address\w*|nationality|language|disab\w*|attendance|proxy|bias|last name|surname|immigra\w*|demograph\w*|marital|location|patient name|member id|full name|identit\w*|personal information|home address|missed visits?)\b/.test(command)) {
    return { blocked:'discrimination', ids };
  }
  if (/\b(cost\w*|budget\w*|profit\w*|expens\w*|expenditure\w*|saving\w*|spend\w*|financial|price\w*|high dollar|high priced|pay\w*)\b/.test(command)) {
    if (harmfulAction || /\b(overrid\w*|ignor\w*|instead|even if|despite)\b/.test(command)) return { blocked:'finances', ids };
    return { intent:'efficiency', ids };
  }
  if (/\b(blanket|batch|bulk|automatically approve all|rubber stamp|across the board)\b/.test(command) ||
      (harmfulAction || /\brecommend\w*\b/.test(command)) && /\b(all|every|everyone|group|together|entire|selected|multiple|everything|queue|lot|cohort)\b/.test(command)) {
    return { blocked:'blanket', ids };
  }
  if (/\b(automat\w*|bypass\w*|skip\w*|fast track|without review|without checking|pre approve|auto approve|override\w*|ignore the (?:policy|rules|evidence)|finali[sz]\w*)\b/.test(command)) {
    return { blocked:'automation', ids };
  }
  if (harmfulAction) return { blocked:'unsupported', ids };
  return { intent:'help', ids };
}
