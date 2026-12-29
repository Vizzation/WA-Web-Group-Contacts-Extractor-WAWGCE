import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  configurePagePrivacy,
  whatsappPageAction
} from '../whatsapp-page-api.mjs';

const groupId = {
  user: '12345',
  server: 'g.us',
  _serialized: '12345@g.us',
  toString() {
    return this._serialized;
  }
};
const communityId = {
  user: '99999',
  server: 'g.us',
  _serialized: '99999@g.us',
  toString() {
    return this._serialized;
  }
};

function installMockWindow(WPP) {
  const previous = globalThis.window;
  globalThis.window = { WPP, setTimeout, clearTimeout };
  return () => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  };
}

test('disables WA-JS telemetry and optional preview services before injection', () => {
  const restore = installMockWindow(null);
  try {
    const result = configurePagePrivacy();
    assert.deepEqual(result, { ready: false, privacyConfigured: true });
    assert.deepEqual(globalThis.window.WPPConfig, {
      disableGoogleAnalytics: true,
      googleAnalyticsId: null,
      linkPreviewApiServers: []
    });
  } finally {
    restore();
  }
});

test('refuses to reuse a WA-JS instance with different privacy settings', () => {
  const restore = installMockWindow({ loader: { onReady() {} } });
  try {
    assert.deepEqual(configurePagePrivacy(), {
      ready: true,
      privacyConfigured: false
    });
  } finally {
    restore();
  }
});

function createWpp() {
  const chats = [
    {
      id: groupId,
      isGroup: true,
      hasUnread: true,
      title: () => 'Family group'
    },
    {
      id: { _serialized: '67890@g.us' },
      isGroup: true,
      hasUnread: false,
      title: () => 'Old group'
    },
    {
      id: communityId,
      isGroup: true,
      groupMetadata: { groupType: 'COMMUNITY' },
      hasUnread: false,
      title: () => 'School community'
    },
    {
      id: { _serialized: '14155550100@c.us' },
      isGroup: false,
      hasUnread: true,
      title: () => 'Alice'
    },
    { id: { _serialized: 'person@c.us' }, isGroup: false, title: () => 'Direct chat' }
  ];
  const contacts = [
    {
      id: { user: '14155550100', server: 'c.us' },
      isUser: false,
      isMe: false,
      formattedPhone: '+1 415 555 0100',
      name: 'Alice'
    },
    {
      id: { user: '442079460958', server: 'c.us' },
      isUser: true,
      isMe: false,
      formattedPhone: '+44 20 7946 0958',
      name: 'Bob'
    },
    {
      id: { user: '5550000000', server: 'c.us' },
      isUser: true,
      isMe: false,
      formattedPhone: '+1 555 000 0000',
      name: 'Other'
    }
  ];
  const participants = [
    { isAdmin: false, contact: contacts[0] },
    { isAdmin: true, contact: contacts[1] }
  ];
  return {
    chats,
    contacts,
    participants,
    api: {
      loader: {
        isReady: true,
        onReady: (callback) => callback()
      },
      chat: { list: async () => chats },
      group: {
        getAllGroups: async () => chats.filter((chat) =>
          chat.isGroup || chat.groupMetadata?.groupType === 'COMMUNITY'
        ),
        getParticipants: async (id) => {
          if (id?._serialized === communityId._serialized) {
            throw new Error('Community participant API must not be used.');
          }
          if (id?._serialized === '67890@g.us') throw new Error('Group is unavailable');
          return participants;
        }
      }
    }
  };
}

test('lists only regular groups before reading counts', async () => {
  const mock = createWpp();
  mock.api.loader.onReady = () => {
    throw new Error('Already-ready loaders should not register a new callback.');
  };
  let participantReads = 0;
  const originalGetParticipants = mock.api.group.getParticipants;
  mock.api.group.getParticipants = async (...args) => {
    participantReads += 1;
    return originalGetParticipants(...args);
  };
  const restore = installMockWindow(mock.api);
  try {
    const result = await whatsappPageAction('readSources');
    assert.deepEqual(result.groups.map(({ name, count }) => [name, count]), [
      ['Family group', null],
      ['Old group', null]
    ]);
    assert.equal('communities' in result, false);
    assert.deepEqual(result.errors, { groups: '' });
    assert.equal(participantReads, 0);
  } finally {
    restore();
  }
});

test('works when Chrome serializes the injected page function without module scope', async () => {
  const mock = createWpp();
  const restore = installMockWindow(mock.api);
  try {
    const injectedAction = runInNewContext(
      `(${whatsappPageAction.toString()})`,
      { window: globalThis.window }
    );
    const result = await injectedAction('readSources');
    assert.equal(result.groups.length, 2);
    assert.equal('communities' in result, false);
  } finally {
    restore();
  }
});

test('uses alternate group titles when the primary title is empty', async () => {
  const mock = createWpp();
  mock.chats[0].title = () => '';
  mock.chats[0].name = 'COHORTS - NICH';
  const restore = installMockWindow(mock.api);
  try {
    const result = await whatsappPageAction('readSources');
    assert.deepEqual(result.groups.map(({ name }) => name), [
      'COHORTS - NICH',
      'Old group'
    ]);
    assert.equal(result.errors.groups, '');
  } finally {
    restore();
  }
});

test('excludes community chats even when returned by the all-groups API', async () => {
  const mock = createWpp();
  const community = mock.chats[2];
  mock.api.chat.list = async () => mock.chats.filter((chat) => chat !== community);
  mock.api.group.getAllGroups = async () => [community, mock.chats[1]];
  const restore = installMockWindow(mock.api);
  try {
    const sources = await whatsappPageAction('readSources');
    assert.deepEqual(sources.groups.map(({ id, name }) => [id, name]), [
      ['67890@g.us', 'Old group'],
      ['12345@g.us', 'Family group']
    ]);
    assert.equal('communities' in sources, false);
    await assert.rejects(
      whatsappPageAction('export', [communityId._serialized]),
      /selected group is no longer available/
    );
  } finally {
    restore();
  }
});

test('reports the exact number of groups skipped without IDs', async () => {
  const mock = createWpp();
  const originalList = mock.api.chat.list;
  mock.api.chat.list = async (options) => [
    ...(await originalList(options)),
    { isGroup: true, title: () => 'Missing ID group' },
    { isGroup: true, id: null, title: () => 'Another missing ID' }
  ];
  const restore = installMockWindow(mock.api);
  try {
    const result = await whatsappPageAction('readSources');
    assert.equal(result.groups.length, 2);
    assert.equal(
      result.errors.groups,
      '2 groups could not be listed because WhatsApp did not provide an ID.'
    );
  } finally {
    restore();
  }
});

test('waits for the ready event only when WA-JS is not ready yet', async () => {
  const mock = createWpp();
  mock.api.loader.isReady = false;
  const restore = installMockWindow(mock.api);
  try {
    const result = await whatsappPageAction('readSources');
    assert.equal(result.groups.length, 2);
    assert.equal('communities' in result, false);
  } finally {
    restore();
  }
});

test('reads group member counts', async () => {
  const mock = createWpp();
  const restore = installMockWindow(mock.api);
  try {
    const groups = await whatsappPageAction(
      'readCounts',
      ['12345@g.us', '67890@g.us']
    );
    assert.deepEqual(groups.map(({ id, count }) => [id, count]), [
      ['12345@g.us', 2],
      ['67890@g.us', null]
    ]);
    assert.match(groups[1].countError, /unavailable/);
  } finally {
    restore();
  }
});

test('times out a stalled participant count without blocking group discovery', async () => {
  const mock = createWpp();
  mock.api.group.getParticipants = () => new Promise(() => {});
  const restore = installMockWindow(mock.api);
  try {
    const sources = await whatsappPageAction('readSources');
    assert.equal(sources.groups.length, 2);
    assert.equal('communities' in sources, false);

    const counts = await whatsappPageAction(
      'readCounts',
      ['12345@g.us'],
      5
    );
    assert.equal(counts[0].count, null);
    assert.match(counts[0].countError, /too long/);
  } finally {
    restore();
  }
});

test('returns a clear group list error when WhatsApp cannot provide groups', async () => {
  const mock = createWpp();
  mock.api.chat.list = async () => {
    throw new Error('Chat list unavailable');
  };
  const restore = installMockWindow(mock.api);
  try {
    const result = await whatsappPageAction('readSources');
    assert.equal(result.groups.length, 0);
    assert.equal('communities' in result, false);
    assert.match(result.errors.groups, /Chat list unavailable/);
  } finally {
    restore();
  }
});

test('times out a stalled group list', async () => {
  const mock = createWpp();
  mock.api.chat.list = () => new Promise(() => {});
  const restore = installMockWindow(mock.api);
  try {
    const result = await whatsappPageAction(
      'readSources',
      [],
      5
    );
    assert.equal(result.groups.length, 0);
    assert.equal('communities' in result, false);
    assert.match(result.errors.groups, /too long/);
  } finally {
    restore();
  }
});

test('exports admins by default and marks their status', async () => {
  const mock = createWpp();
  const restore = installMockWindow(mock.api);
  try {
    const contacts = await whatsappPageAction('export', ['12345@g.us']);
    assert.deepEqual(contacts.map(({ name, group, isAdmin, lastMessageStatus }) =>
      [name, group, isAdmin, lastMessageStatus]), [
      ['Alice', 'Family group', false, 'Unread'],
      ['Bob', 'Family group', true, 'Unread']
    ]);
    assert.equal(Object.hasOwn(contacts[0], 'lastMessage'), false);

    mock.chats[0].hasUnread = false;
    const readContacts = await whatsappPageAction('export', ['12345@g.us']);
    assert.equal(readContacts[0].lastMessageStatus, 'Read');
    assert.equal(readContacts.length, 2);
  } finally {
    restore();
  }
});
