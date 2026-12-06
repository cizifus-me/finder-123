const D = require('../shared/data-utils.js');
const assert = require('assert');
// legacy migration: bad item in middle shifts indices
const legacy = { keywordDataArray: [{title:'A',listKeywords:['a']},{bad:1},{title:'C',listKeywords:['c'],conditionKeywords:[]}], groupData: {groups:[{id:'g1',name:'G',itemIndices:[2]}], ungroupedIndices:[0,1]} };
const m = D.migrateStorage(legacy);
assert.equal(m.keywordDataArray.length, 2);
const idC = m.keywordDataArray[1].id;
assert.deepEqual(m.groupData.groups[0].itemIds, [idC]);
assert.deepEqual(m.groupData.ungroupedIds, [m.keywordDataArray[0].id]);
assert.deepEqual(m.excludedSites, ['youtube.com']);
assert.equal(D.migrateStorage({schemaVersion:2}), null);
// hosts
assert(D.hostMatches('news.naver.com', ['naver.com']));
assert(D.hostMatches('www.naver.com', ['https://www.naver.com/x']));
assert(!D.hostMatches('evilnaver.com', ['naver.com']));
// conditions
assert(D.conditionMet(1,1,'auto')); assert(!D.conditionMet(1,3,'auto')); assert(D.conditionMet(2,3,'auto'));
assert(D.conditionMet(1,3,'any')); assert(!D.conditionMet(2,3,'all')); assert(D.conditionMet(3,3,'all'));
assert(D.conditionMet(2,3,'min',2)); assert(!D.conditionMet(1,3,'min',2)); assert(D.conditionMet(3,3,'min',9));
// notes
assert.deepEqual(D.parseNotes('한덕수 | 前 국무총리, 행정부\nbad line\n | x'), {'한덕수':'前 국무총리, 행정부'});
// merge
const t0 = Date.now() - 10000;
const base = {id:'i_1',title:'X',listKeywords:['x'],conditionKeywords:[],updatedAt:t0};
const a = {keywordDataArray:[{...base, title:'X-a', updatedAt:t0+100}, {id:'i_2',title:'Y',listKeywords:['y'],updatedAt:t0}], groupData:{groups:[],ungroupedIds:['i_1','i_2'],updatedAt:t0}, deletedItems:{}};
const b = {keywordDataArray:[{...base, title:'X-b', updatedAt:t0+200}, {id:'i_3',title:'Z',listKeywords:['z'],updatedAt:t0}], groupData:{groups:[{id:'g',name:'G',itemIds:['i_3']}],ungroupedIds:['i_1'],updatedAt:t0+50}, deletedItems:{i_2:t0+10}};
const r = D.mergeDatasets(a,b);
assert.deepEqual(r.keywordDataArray.map(i=>i.title), ['X-b','Z']);
assert.deepEqual(r.groupData.groups[0].itemIds, ['i_3']);
assert.equal(r.groupData.ungroupedIds.join(), 'i_1');
assert(r.deletedItems.i_2);
// untrusted import drops id/source/isDefault
const {item} = D.normalizeItem({id:'i_x',title:'T',listKeywords:['k'],isDefault:true,source:{url:'https://a'},keywordNotes:{k:'n',zz:'drop'},matchMode:'word',sites:'naver.com, https://www.daum.net/x'});
assert(item.id !== 'i_x' && !item.isDefault && !item.source);
assert.deepEqual(item.keywordNotes, {k:'n'}); assert.equal(item.matchMode,'word'); assert.deepEqual(item.sites,['naver.com','daum.net']);
console.log('data-utils OK');
