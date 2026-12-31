// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/71-architecture-diagrams.md
import test from 'node:test';
import { render, sourceRef } from './70-process-diagrams.test';

const components = ['UI','API & cache','Store'];
const first = { from:0, to:1, label:'requests' };
const spec = { sourceRef, components, relationships:[
  first, {from:1,to:2,label:'writes'}, {from:1,to:0,label:'sends "OK"'},
] };

test('71: component labels, reciprocal links and accessible text', () => {
  render(spec, {
    label:'Generated: Architecture',
    alt:'Components: UI, API & cache, Store. UI → API & cache: requests. API & cache → Store: writes. API & cache → UI: sends "OK".',
    nodes:{ n0:'UI', n1:'API & cache', n2:'Store' },
    edges:{ 'n0->n1':'requests', 'n1->n2':'writes', 'n1->n0':'sends "OK"' },
  });
});

test('71: invalid architecture inputs leave no artefacts', () => {
  for (const change of [{components:['UI','UI','Store']}, {components:['UI','API','<img>']},
    {components:Array.from({length:9},(_,i) => 'Box'+i)}, {relationships:[]},
    {relationships:Array.from({length:13},(_,i) => ({...first,label:'edge'+i}))},
    {steps:['A','B']}, {sourceRef:''}, {svg:'<svg/>'}]) render({...spec,...change});
  for (const change of [{to:3},{from:-1},{to:1.5},{from:1},{label:' '},{label:'x'.repeat(81)},
    {label:'<b>'},{dot:'digraph {}'}]) render({...spec, relationships:[{...first,...change}]});
});
// AUTOMETTA-CONTRACT-END
