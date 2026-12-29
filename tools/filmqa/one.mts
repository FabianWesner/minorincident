// The whole sweep in parts under five minutes each: one.mts prints the commands.
console.log(['heroine', 'resident', 'zombie', 'alpha'].flatMap(f => ['look,eyes,faces,body', 'actions', 'hits,cuts,pairs', 'checks', 'perf'].map(g => `node --import tsx tools/filmqa/sweep.mts --figure ${f} --only ${g}`)).join('\n'));
