(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PRTrigger = api;
})(typeof globalThis === 'object' ? globalThis : this, () => {
  'use strict';
  const own = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
  const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = v => typeof v === 'string' && v.length > 0 && v.length <= 300;
  const goodArray = v => Array.isArray(v) && v.length > 0 && v.length <= 100 && v.every(str);
  const result = (status, reason) => ({status, reason});
  const unknown = reason => result('unknown', reason);
  const missed = reason => result('missed', reason);
  const hit = reason => result('eligible', reason);
  const tokenRE = /^[a-zA-Z0-9._/@ \-]+$/;
  function validPattern(p) {
    if (!str(p) || p.startsWith('/') || p.endsWith('/') || p.includes('//')) return false;
    if (p === '**') return true;
    const prefix = p.endsWith('/**') ? p.slice(0,-3) : p;
    return !!prefix && !prefix.includes('**') && prefix.split('/').every(s => s && s !== '.' && s !== '..' && tokenRE.test(s.replace(/\*/g,'x')));
  }
  function match(p, s) {
    if (p === '**') return true;
    const pieces = p.split('/'), values = s.split('/');
    const tail = pieces[pieces.length-1] === '**';
    if (tail ? values.length < pieces.length : values.length !== pieces.length) return false;
    return pieces.slice(0, tail ? -1 : pieces.length).every((part, i) => {
      // Linear wildcard matcher: no regex backtracking with attacker data.
      if (!part.includes('*')) return part === values[i];
      const chunks = part.split('*');
      const v = values[i];
      if (!v.startsWith(chunks[0]) || !v.endsWith(chunks.at(-1)) || v.length < chunks[0].length + chunks.at(-1).length) return false;
      let at = chunks[0].length;
      const end = v.length - chunks.at(-1).length;
      for (const chunk of chunks.slice(1,-1)) {
        if (!chunk) continue;
        const found = v.indexOf(chunk, at);
        if (found < 0 || found + chunk.length > end) return false;
        at = found + chunk.length;
      }
      return true;
    });
  }
  function rules(filter, key, values, options={}) {
    const ignore = key+'-ignore', positive = own(filter,key), negative = own(filter,ignore);
    if (!positive && !negative) return hit('No '+key+' filter');
    if (positive && negative) return unknown('Both '+key+' and '+ignore+' are present');
    const patterns = filter[positive ? key : ignore];
    if (!goodArray(patterns)) return unknown('Invalid '+(positive?key:ignore)+' list');
    if (positive && !patterns.some(p=>!p.startsWith('!'))) return unknown(key+' needs at least one positive pattern');
    for (const pattern of patterns) {
      if (negative && pattern.startsWith('!')) return unknown('Negation is unsupported in '+ignore);
      if (!validPattern(pattern.startsWith('!') ? pattern.slice(1) : pattern)) return unknown('Unsupported '+key+' pattern: '+pattern);
    }
    if (!Array.isArray(values) || values.some(v=>!str(v) || !tokenRE.test(v) || v.startsWith('/') || v.endsWith('/') || v.includes('//') || v.split('/').some(s=>s==='.'||s==='..'))) return unknown('Unknown or unsupported '+key+' values');
    if (options.paths && !values.length) return missed('No changed paths were supplied (known empty diff)');
    const selected = values.filter(v=>{
      if (negative) return !patterns.some(p=>match(p,v));
      let included = false;
      for (const p of patterns) if (match(p.startsWith('!')?p.slice(1):p,v)) included = !p.startsWith('!');
      return included;
    });
    return selected.length ? hit(key+': '+selected.length+' of '+values.length+' matched; first: '+selected[0]) : missed(key+': no values passed '+(positive?key:ignore));
  }
  function evaluateWorkflow(workflow, scenario) {
    if (!plain(workflow) || !plain(workflow.events)) return unknown('Missing explicit workflow events map');
    if (!plain(scenario) || !['pull_request','merge_group'].includes(scenario.event)) return unknown('Unsupported candidate event');
    if (!own(workflow.events,scenario.event)) return missed('No '+scenario.event+' event declared');
    const filter = workflow.events[scenario.event];
    if (!plain(filter)) return unknown('Event filters must be an object; normalize YAML first');
    const keys = scenario.event==='pull_request' ? ['branches','branches-ignore','paths','paths-ignore','types'] : ['branches','branches-ignore','types'];
    const unsupported = Object.keys(filter).filter(k=>!keys.includes(k));
    if (unsupported.length) return unknown('Unsupported event filters: '+unsupported.join(', '));
    const defaultTypes = scenario.event==='pull_request' ? ['opened','synchronize','reopened'] : ['checks_requested'];
    const types = own(filter,'types') ? filter.types : defaultTypes;
    if (!goodArray(types) || types.some(t=>!/^\w+$/.test(t))) return unknown('Unsupported event activity types');
    if (!str(scenario.activity) || !/^\w+$/.test(scenario.activity)) return unknown('Missing or unsupported activity type');
    if (!types.includes(scenario.activity)) return missed('Activity '+scenario.activity+' is not included');
    if (scenario.event==='pull_request') {
      if (scenario.commitSkip===true) return missed('Scenario explicitly declares applicable commit skip directive');
      if (scenario.commitSkip!==false) return unknown('Whether an applicable commit skip directive exists is unknown');
    }
    if (!str(scenario.baseBranch)) return unknown('Base branch is missing');
    const branch = rules(filter,'branches',[scenario.baseBranch]);
    if (branch.status!=='eligible') return branch;
    let paths = hit('No path filter');
    if (own(filter,'paths')||own(filter,'paths-ignore')) {
      if (scenario.pathsComplete !== true || !Array.isArray(scenario.changedPaths) || scenario.changedPaths.length >= 300) return unknown('Path list may be incomplete or reach GitHub’s 300-file filter limit');
      paths = rules(filter,'paths',scenario.changedPaths,{paths:true});
      if (paths.status!=='eligible') return paths;
    }
    if (workflow.jobGate !== 'unconditional-static') return unknown('Event filters match, but job gate/mapping is not declared static and unconditional');
    return hit('Event/activity accepted · '+branch.reason+' · '+paths.reason+' · check emission still unverified');
  }
  function evaluate(config) {
    if (!plain(config) || config.schema!==1 || !Array.isArray(config.workflows)||!Array.isArray(config.checks)||!Array.isArray(config.scenarios)) throw new Error('Expected schema 1 with workflows, checks, scenarios arrays');
    for (const [list,key] of [[config.workflows,'id'],[config.checks,'name'],[config.scenarios,'name']]) {
      if (list.length<1||list.length>25||list.some(x=>!plain(x)||!str(x[key]))||new Set(list.map(x=>x[key])).size!==list.length) throw new Error('Each list needs 1–25 distinct named objects');
    }
    const workflows = new Map(config.workflows.map(w=>[w.id,w]));
    return config.scenarios.map(s=>({
      scenario:s.name, event:s.event, branch:s.baseBranch,
      checks:config.checks.map(c=>{
        if (!goodArray(c.workflows) || c.workflows.some(id=>!workflows.has(id))) return {name:c.name,...unknown('Check has missing or invalid declared workflow mapping'),providers:[]};
        const providers = c.workflows.map(id=>({id,...evaluateWorkflow(workflows.get(id),s)}));
        const eligible=providers.filter(p=>p.status==='eligible');
        if (eligible.length>1) return {name:c.name,...unknown('Multiple eligible declared providers; check-name collisions/emission unresolved'), providers};
        const summary = eligible.length ? (providers.some(p=>p.status==='unknown')?unknown('One eligible provider, another unknown; check-name collision unresolved'):hit('One declared provider is trigger-eligible; not a passing check')) : providers.some(p=>p.status==='unknown') ? unknown('No eligible provider; one or more unresolved') : missed('All declared providers miss trigger; required check may never be reported');
        return {name:c.name,...summary,providers};
      })
    }));
  }
  const demo = {
    schema:1,
    workflows:[
      {id:'.github/workflows/build.yml',jobGate:'unconditional-static',events:{pull_request:{branches:['main'],paths:['src/**','package.json','!src/generated/**']}}},
      {id:'.github/workflows/lint.yml',jobGate:'unconditional-static',events:{pull_request:{},merge_group:{}}},
      {id:'.github/workflows/review.yml',jobGate:'dynamic-or-unverified',events:{pull_request:{},merge_group:{}}}
    ],
    checks:[
      {name:'Build',workflows:['.github/workflows/build.yml']},
      {name:'Lint',workflows:['.github/workflows/lint.yml']},
      {name:'Review',workflows:['.github/workflows/review.yml']}
    ],
    scenarios:[
      {name:'Code PR → main',event:'pull_request',activity:'synchronize',baseBranch:'main',changedPaths:['src/app.js'],pathsComplete:true,commitSkip:false},
      {name:'Docs-only PR → main',event:'pull_request',activity:'opened',baseBranch:'main',changedPaths:['docs/guide.md'],pathsComplete:true,commitSkip:false},
      {name:'Code PR → release',event:'pull_request',activity:'opened',baseBranch:'release/v1',changedPaths:['src/app.js'],pathsComplete:true,commitSkip:false},
      {name:'Merge queue → main',event:'merge_group',activity:'checks_requested',baseBranch:'main',changedPaths:null,pathsComplete:false,commitSkip:null}
    ]
  };
  return {evaluate,evaluateWorkflow,validPattern,match,demo};
});
