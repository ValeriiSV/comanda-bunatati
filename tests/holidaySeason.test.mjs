import test from 'node:test';
import assert from 'node:assert/strict';
import { holidaySeasonAt } from '../src/lib/holidaySeason.ts';

test('holiday season begins on 15 December at midnight in Chișinău',()=>{
 assert.equal(holidaySeasonAt(new Date('2026-12-14T21:59:59Z')),null);
 assert.deepEqual(holidaySeasonAt(new Date('2026-12-14T22:00:00Z')),{year:2027,id:'2027'});
 assert.deepEqual(holidaySeasonAt(new Date('2026-12-27T12:00:00Z')),{year:2027,id:'2027'});
});
test('new-year greeting continues to 14 January inclusive; ends automatically',()=>{
 assert.equal(holidaySeasonAt(new Date('2026-12-31T22:00:00Z')).year,2027);
 assert.equal(holidaySeasonAt(new Date('2027-01-14T21:59:59Z')).year,2027);
 assert.equal(holidaySeasonAt(new Date('2027-01-14T22:00:00Z')),null);
 assert.equal(holidaySeasonAt(new Date('2027-07-01T00:00:00Z')),null);
});
test('invalid dates do not trigger decorations',()=>assert.equal(holidaySeasonAt(new Date('invalid')),null));
