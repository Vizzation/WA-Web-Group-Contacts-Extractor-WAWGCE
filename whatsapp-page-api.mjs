export function configurePagePrivacy() {
  const current = window.WPPConfig &&
    typeof window.WPPConfig === 'object' &&
    !Array.isArray(window.WPPConfig)
    ? window.WPPConfig
    : {};
  if (window.WPP?.loader?.onReady) {
    return {
      ready: true,
      privacyConfigured: current.disableGoogleAnalytics === true &&
        Array.isArray(current.linkPreviewApiServers) &&
        current.linkPreviewApiServers.length === 0
    };
  }

  window.WPPConfig = {
    ...current,
    disableGoogleAnalytics: true,
    googleAnalyticsId: null,
    linkPreviewApiServers: []
  };
  return { ready: false, privacyConfigured: true };
}

export async function whatsappPageAction(
  action,
  selectedIds = [],
  apiTimeoutMs = 10000
) {
  const WPP = window.WPP;
  if (!WPP?.loader?.onReady) {
    throw new Error('WhatsApp tools did not start. Refresh WhatsApp and try again.');
  }

  const timeoutMs = Number.isFinite(apiTimeoutMs) && apiTimeoutMs > 0
    ? Math.min(apiTimeoutMs, 30000)
    : 10000;
  const withTimeout = (operation, message) => {
    let timer;
    return Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
      })
    ]).finally(() => window.clearTimeout(timer));
  };

  if (WPP.loader.isReady !== true && WPP.isReady !== true) {
    await new Promise((resolve, reject) => {
      const timer = window.setTimeout(
        () => reject(new Error('WhatsApp is taking too long to load. Refresh the page and retry.')),
        30000
      );
      try {
        WPP.loader.onReady(() => {
          window.clearTimeout(timer);
          resolve();
        });
      } catch (error) {
        window.clearTimeout(timer);
        reject(error);
      }
    });
  }

  const idText = (id) => {
    if (typeof id === 'string') return id;
    if (id?._serialized) return String(id._serialized);
    if (id?.user && id?.server) return `${id.user}@${id.server}`;
    const text = id?.toString?.();
    return text && text !== '[object Object]' ? text : '';
  };
  const isGroupChat = (chat) => {
    if (
      chat?.groupMetadata?.groupType === 'COMMUNITY' ||
      chat?.groupType === 'COMMUNITY' ||
      chat?.isParentGroup === true
    ) {
      return false;
    }
    return chat?.isGroup === true ||
      chat?.id?.server === 'g.us' ||
      idText(chat?.id).endsWith('@g.us') ||
      chat?.id?.isGroup?.() === true;
  };
  const listGroupChats = async () => {
    let groupsError = '';
    let allGroups = [];
    try {
      if (typeof WPP.group?.getAllGroups === 'function') {
        allGroups = await WPP.group.getAllGroups();
        if (!Array.isArray(allGroups)) {
          throw new Error('WhatsApp returned an invalid all-groups list.');
        }
      }
    } catch (error) {
      groupsError = error && typeof error.message === 'string'
        ? error.message
        : 'WhatsApp could not query all groups.';
    }

    const chats = await WPP.chat.list({ count: null });
    if (!Array.isArray(chats)) {
      throw new Error('WhatsApp returned an invalid group list.');
    }

    const allChats = [...allGroups, ...chats].filter(isGroupChat);
    const chatsWithoutIds = allChats.filter((chat) => !idText(chat?.id));
    const chatsById = new Map(
      allChats
        .filter((chat) => idText(chat?.id))
        .map((chat) => [idText(chat.id), chat])
    );
    return {
      chats: [...chatsById.values(), ...chatsWithoutIds],
      groupsError
    };
  };
  const getParticipants = (chat) => WPP.group.getParticipants(chat.id);
  const nameOfChat = (chat) => {
    const title = typeof chat.title === 'function' ? chat.title() : chat.title;
    const formattedTitle = typeof chat.formattedTitle === 'function'
      ? chat.formattedTitle()
      : chat.formattedTitle;
    return [
      title,
      chat.name,
      formattedTitle,
      chat.groupMetadata?.subject,
      chat.groupMetadata?.name
    ].map((value) => String(value ?? '').trim()).find(Boolean) || '';
  };
  const phoneOf = (contact) => {
    const formatted = String(contact.formattedPhone || '').trim();
    if (/^\+[\d\s().-]+$/.test(formatted)) return formatted;
    for (const id of [contact.id, contact.phoneNumber]) {
      if (id?.server === 'c.us' && /^\d{7,15}$/.test(String(id.user || ''))) {
        return `+${id.user}`;
      }
    }
    return /^\d{7,15}$/.test(String(contact.userid || ''))
      ? `+${contact.userid}`
      : '';
  };
  const nameOf = (contact) =>
    contact.notifyName ||
    contact.verifiedName ||
    contact.name ||
    contact.formattedName ||
    contact.pushname ||
    contact.pushName ||
    'Unnamed contact';
  const toContact = (contact, extra = {}) => {
    if (!contact || contact.isMe) return null;
    const phone = phoneOf(contact);
    if (!phone) return null;
    return {
      name: String(nameOf(contact)),
      phone,
      savedName: String(contact.name || contact.formattedName || ''),
      publicName: String(
        contact.notifyName ||
        contact.pushname ||
        contact.pushName ||
        contact.verifiedName ||
        ''
      ),
      isMyContact: typeof contact.isMyContact === 'boolean' ? contact.isMyContact : null,
      isBusiness: typeof contact.isBusiness === 'boolean' ? contact.isBusiness : null,
      isBlocked: typeof contact.isBlocked === 'boolean' ? contact.isBlocked : null,
      ...extra
    };
  };

  if (action === 'readSources') {
    const errors = { groups: '' };
    const groups = [];
    try {
      const listed = await withTimeout(
        listGroupChats,
        'WhatsApp took too long to list groups. Try Refresh again.'
      );
      const { chats, groupsError } = listed;
      let skippedSourceCount = 0;
      const issues = [];
      if (groupsError) issues.push(`WhatsApp could not query all groups: ${groupsError}`);
      for (const chat of chats) {
        const id = idText(chat.id);
        if (!id) {
          skippedSourceCount += 1;
          continue;
        }
        const name = nameOfChat(chat) || 'Unnamed group';
        groups.push({ id, name, count: null, countError: '' });
      }
      if (skippedSourceCount) {
        issues.push(
          `${skippedSourceCount} group${skippedSourceCount === 1 ? '' : 's'} could not be listed because WhatsApp did not provide an ID.`
        );
      }
      errors.groups = issues.join(' ');
    } catch (error) {
      errors.groups = error && typeof error.message === 'string'
        ? error.message
        : 'WhatsApp could not list groups.';
    }

    return { groups, errors };
  }

  if (action === 'readCounts') {
    const listed = await withTimeout(
      listGroupChats,
      'WhatsApp took too long to find the selected groups.'
    );
    const chatsById = new Map(
      listed.chats.map((chat) => [idText(chat.id), chat])
    );
    const output = new Array(selectedIds.length);
    let next = 0;
    const readGroupCount = async () => {
      while (next < selectedIds.length) {
        const index = next++;
        const id = selectedIds[index];
        const chat = chatsById.get(id);
        if (!chat) {
          output[index] = {
            id,
            count: null,
            countError: 'This group is no longer available. Refresh the list.'
          };
          continue;
        }
        try {
          const participants = await withTimeout(
            () => getParticipants(chat),
            'WhatsApp took too long to read this group’s member count.'
          );
          if (!Array.isArray(participants)) {
            throw new Error('WhatsApp returned an invalid member list.');
          }
          output[index] = { id, count: participants.length, countError: '' };
        } catch (error) {
          output[index] = {
            id,
            count: null,
            countError: error && typeof error.message === 'string'
              ? error.message
              : 'WhatsApp could not provide this member count.'
          };
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(4, selectedIds.length) }, () => readGroupCount())
    );
    return output;
  }

  if (action !== 'export') {
    throw new Error('Unsupported WhatsApp data request.');
  }

  const selected = new Set(selectedIds);
  const listed = await listGroupChats();
  const groups = listed.chats.filter((chat) => selected.has(idText(chat.id)));
  if (groups.length !== selected.size) {
    throw new Error('A selected group is no longer available. Reload the list and retry.');
  }

  const contacts = [];
  for (const group of groups) {
    const participants = await getParticipants(group);
    const lastMessageStatus = group.hasUnread === true ? 'Unread' : 'Read';
    const groupName = nameOfChat(group) || 'Unnamed group';

    for (const participant of participants) {
      const contact = toContact(participant.contact, {
        group: groupName,
        isAdmin: participant.isAdmin === true,
        lastMessageStatus
      });
      if (contact) contacts.push(contact);
    }
  }

  return contacts;
}
