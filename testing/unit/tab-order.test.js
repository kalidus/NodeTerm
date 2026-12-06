const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { appendTab, insertKeyAfterActive } = require('../../src/utils/tabOrder');

describe('insertKeyAfterActive', () => {
  it('inserts after the active non-home tab', () => {
    assert.deepEqual(
      insertKeyAfterActive(['a', 'b', 'c'], 'new', { key: 'b', type: 'terminal' }),
      ['a', 'b', 'new', 'c']
    );
  });

  it('inserts at start of order when active is locked home', () => {
    assert.deepEqual(
      insertKeyAfterActive(['a', 'b'], 'new', { key: 'home', type: 'home' }),
      ['new', 'a', 'b']
    );
  });

  it('inserts after home key when home is in order', () => {
    assert.deepEqual(
      insertKeyAfterActive(['home', 'a', 'b'], 'new', { key: 'home', type: 'home' }),
      ['home', 'new', 'a', 'b']
    );
  });

  it('appends when there is no active tab', () => {
    assert.deepEqual(insertKeyAfterActive(['a'], 'new', null), ['a', 'new']);
  });

  it('appends when active key is missing from order (non-home)', () => {
    assert.deepEqual(
      insertKeyAfterActive(['a'], 'new', { key: 'missing', type: 'terminal' }),
      ['a', 'new']
    );
  });

  it('dedupes existing key before inserting', () => {
    assert.deepEqual(
      insertKeyAfterActive(['new', 'a', 'b'], 'new', { key: 'a', type: 'terminal' }),
      ['a', 'new', 'b']
    );
  });
});

describe('appendTab', () => {
  it('appends a new tab', () => {
    assert.deepEqual(
      appendTab([{ key: 'a' }], { key: 'b' }),
      [{ key: 'a' }, { key: 'b' }]
    );
  });

  it('merges when key already exists', () => {
    assert.deepEqual(
      appendTab([{ key: 'a', label: 'Old' }], { key: 'a', label: 'New' }),
      [{ key: 'a', label: 'New' }]
    );
  });
});
