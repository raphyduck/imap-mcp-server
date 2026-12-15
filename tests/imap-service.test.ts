import { describe, it, expect, beforeEach, vi } from 'vitest';
import { simpleParser } from 'mailparser';
import { ImapService } from '../src/services/imap-service.js';
import { ImapAccount } from '../src/types/index.js';

// Create a mock class for ImapFlow
class MockImapFlow {
  public connectMock = vi.fn().mockResolvedValue(undefined);
  public logoutMock = vi.fn().mockResolvedValue(undefined);
  public listMock = vi.fn().mockResolvedValue([]);
  public mailboxOpenMock = vi.fn().mockResolvedValue({});
  public getMailboxLockMock = vi.fn().mockResolvedValue({ release: vi.fn() });
  public searchMock = vi.fn().mockResolvedValue([]);
  public fetchMock = vi.fn();
  public fetchOneMock = vi.fn().mockResolvedValue(null);
  public messageFlagsAddMock = vi.fn().mockResolvedValue(undefined);
  public messageFlagsRemoveMock = vi.fn().mockResolvedValue(undefined);
  public messageDeleteMock = vi.fn().mockResolvedValue(undefined);
  public messageMoveMock = vi.fn().mockResolvedValue({ path: 'INBOX', destination: 'Archive', uidMap: new Map([[123, 456]]) });
  public mailboxCreateMock = vi.fn().mockResolvedValue({ path: 'NewFolder', created: true });
  public statusMock = vi.fn().mockResolvedValue({ messages: 10 });
  public downloadMock = vi.fn().mockResolvedValue({ meta: {}, content: null });
  public usable = true;
  public onMock = vi.fn();

  connect() { return this.connectMock(); }
  logout() { return this.logoutMock(); }
  list() { return this.listMock(); }
  mailboxOpen(name: string) { return this.mailboxOpenMock(name); }
  getMailboxLock(name: string) { return this.getMailboxLockMock(name); }
  search(query: any, opts: any) { return this.searchMock(query, opts); }
  fetch(uids: any, query: any, options?: any) { return this.fetchMock(uids, query, options); }
  fetchOne(uid: any, opts: any, options: any) { return this.fetchOneMock(uid, opts, options); }
  messageFlagsAdd(uid: any, flags: any, opts: any) { return this.messageFlagsAddMock(uid, flags, opts); }
  messageFlagsRemove(uid: any, flags: any, opts: any) { return this.messageFlagsRemoveMock(uid, flags, opts); }
  messageDelete(uid: any, opts: any) { return this.messageDeleteMock(uid, opts); }
  messageMove(uid: any, target: any, opts: any) { return this.messageMoveMock(uid, target, opts); }
  mailboxCreate(path: any) { return this.mailboxCreateMock(path); }
  status(name: string, opts: any) { return this.statusMock(name, opts); }
  download(uid: any, part: any, opts: any) { return this.downloadMock(uid, part, opts); }
  on(event: string, handler: any) { return this.onMock(event, handler); }
}

let mockInstance: MockImapFlow;

// Mock imapflow module
vi.mock('imapflow', () => {
  return {
    ImapFlow: class {
      constructor() {
        // Copy all properties from mockInstance
        Object.assign(this, mockInstance);
        // Bind methods
        this.connect = mockInstance.connect.bind(mockInstance);
        this.logout = mockInstance.logout.bind(mockInstance);
        this.list = mockInstance.list.bind(mockInstance);
        this.mailboxOpen = mockInstance.mailboxOpen.bind(mockInstance);
        this.getMailboxLock = mockInstance.getMailboxLock.bind(mockInstance);
        this.search = mockInstance.search.bind(mockInstance);
        this.fetch = mockInstance.fetch.bind(mockInstance);
        this.fetchOne = mockInstance.fetchOne.bind(mockInstance);
        this.messageFlagsAdd = mockInstance.messageFlagsAdd.bind(mockInstance);
        this.messageFlagsRemove = mockInstance.messageFlagsRemove.bind(mockInstance);
        this.messageDelete = mockInstance.messageDelete.bind(mockInstance);
        this.messageMove = mockInstance.messageMove.bind(mockInstance);
        this.mailboxCreate = mockInstance.mailboxCreate.bind(mockInstance);
        this.status = mockInstance.status.bind(mockInstance);
        this.download = mockInstance.download.bind(mockInstance);
        this.on = mockInstance.on.bind(mockInstance);
      }
    },
  };
});

// Helper to create a mock Headers Map
function createMockHeaders(entries: [string, any][]): Map<string, any> {
  return new Map(entries);
}

// Mock mailparser
vi.mock('mailparser', () => ({
  simpleParser: vi.fn().mockResolvedValue({
    date: new Date(),
    from: { text: 'sender@test.com' },
    to: [{ text: 'recipient@test.com' }],
    subject: 'Test Subject',
    messageId: '<test@message.id>',
    text: 'Plain text content',
    html: '<p>HTML content</p>',
    headers: new Map(),
    attachments: [],
  }),
}));

describe('ImapService', () => {
  let imapService: ImapService;
  let mockAccount: ImapAccount;

  beforeEach(() => {
    // Create fresh mock instance before each test
    mockInstance = new MockImapFlow();

    imapService = new ImapService();
    mockAccount = {
      id: 'test-account-id',
      name: 'Test Account',
      host: 'imap.test.com',
      port: 993,
      user: 'user@test.com',
      password: 'password123',
      tls: true,
    };
  });

  describe('connect', () => {
    it('should connect to IMAP server', async () => {
      await expect(imapService.connect(mockAccount)).resolves.toBeUndefined();
      expect(mockInstance.connectMock).toHaveBeenCalled();
    });

    it('should set up event handlers', async () => {
      await imapService.connect(mockAccount);
      expect(mockInstance.onMock).toHaveBeenCalledWith('error', expect.any(Function));
      expect(mockInstance.onMock).toHaveBeenCalledWith('close', expect.any(Function));
    });

    it('should not append IMAP enable hint for unrelated Gmail auth failures', async () => {
      mockAccount.host = 'imap.gmail.com';
      mockInstance.connectMock.mockRejectedValue(new Error('Authentication failed'));

      await expect(imapService.connect(mockAccount)).rejects.toThrow('Authentication failed');
      await expect(imapService.connect(mockAccount)).rejects.not.toThrow(/Enable IMAP|Forwarding and POP\/IMAP/);
    });
  });

  describe('disconnect', () => {
    it('should disconnect from IMAP server', async () => {
      await imapService.connect(mockAccount);
      await expect(imapService.disconnect(mockAccount.id)).resolves.toBeUndefined();
      expect(mockInstance.logoutMock).toHaveBeenCalled();
    });

    it('should handle disconnect when not connected', async () => {
      await expect(imapService.disconnect('non-existent')).resolves.toBeUndefined();
    });
  });

  describe('listFolders', () => {
    it('should list folders', async () => {
      mockInstance.listMock.mockResolvedValue([
        { path: 'INBOX', delimiter: '/', flags: ['\\HasNoChildren'] },
        { path: 'Sent', delimiter: '/', flags: ['\\Sent'] },
      ]);

      await imapService.connect(mockAccount);
      const folders = await imapService.listFolders(mockAccount.id);

      expect(folders).toHaveLength(2);
      expect(folders[0].name).toBe('INBOX');
      expect(folders[1].name).toBe('Sent');
    });
  });

  describe('testConnection', () => {
    it('should test connection successfully', async () => {
      mockInstance.listMock.mockResolvedValue([
        { path: 'INBOX' },
        { path: 'Sent' },
      ]);
      mockInstance.statusMock.mockResolvedValue({ messages: 42 });

      const result = await imapService.testConnection(mockAccount);

      expect(result.success).toBe(true);
      expect(result.folders).toContain('INBOX');
      expect(result.messageCount).toBe(42);
    });

    it('should return error on connection failure', async () => {
      mockInstance.connectMock.mockRejectedValue(new Error('Connection refused'));

      const result = await imapService.testConnection(mockAccount);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Connection refused');
    });

    it('should append provider-specific hint for explicit IMAP-disabled errors', async () => {
      mockAccount.host = 'imap.gmx.net';
      mockInstance.connectMock.mockRejectedValue(new Error('[ALERT] IMAP access disabled'));

      const result = await imapService.testConnection(mockAccount);

      expect(result.success).toBe(false);
      expect(result.error).toContain('[ALERT] IMAP access disabled');
      expect(result.error).toContain('Hint: GMX requires IMAP access to be manually enabled.');
      expect(result.error).toContain('Settings → Email → POP3 & IMAP → Enable IMAP access');
    });
  });

  describe('bulkDelete', () => {
    it('should move emails to Trash in chunks', async () => {
      await imapService.connect(mockAccount);

      const uids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const result = await imapService.bulkDelete(mockAccount.id, 'INBOX', uids, 5);

      expect(result.deleted).toBe(10);
      expect(result.failed).toBe(0);
      expect(mockInstance.messageMoveMock).toHaveBeenCalledTimes(2); // 2 chunks of 5
      expect(mockInstance.messageMoveMock).toHaveBeenCalledWith('1,2,3,4,5', 'Trash', { uid: true });
    });

    it('should permanently delete when already in Trash', async () => {
      await imapService.connect(mockAccount);

      const uids = [1, 2, 3];
      const result = await imapService.bulkDelete(mockAccount.id, 'Trash', uids, 5);

      expect(result.deleted).toBe(3);
      expect(mockInstance.messageDeleteMock).toHaveBeenCalledTimes(1);
    });

    it('should handle errors during bulk delete', async () => {
      mockInstance.messageMoveMock
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Move failed'));

      await imapService.connect(mockAccount);

      const uids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const result = await imapService.bulkDelete(mockAccount.id, 'INBOX', uids, 5);

      expect(result.deleted).toBe(5);
      expect(result.failed).toBe(5);
      expect(result.errors.length).toBe(1);
    });

    it('should call progress callback', async () => {
      await imapService.connect(mockAccount);

      const progressFn = vi.fn();
      const uids = [1, 2, 3, 4, 5, 6];
      await imapService.bulkDelete(mockAccount.id, 'INBOX', uids, 3, progressFn);

      expect(progressFn).toHaveBeenCalledTimes(2);
      expect(progressFn).toHaveBeenCalledWith(3, 6);
      expect(progressFn).toHaveBeenCalledWith(6, 6);
    });
  });

  describe('search criteria building', () => {
    it('should search with from criteria', async () => {
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({
          next: () => Promise.resolve({ done: true }),
        }),
      });

      await imapService.connect(mockAccount);
      await imapService.searchEmails(mockAccount.id, 'INBOX', { from: 'test@example.com' });

      expect(mockInstance.searchMock).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'test@example.com' }),
        expect.any(Object)
      );
    });

    it('should search all when no criteria', async () => {
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({
          next: () => Promise.resolve({ done: true }),
        }),
      });

      await imapService.connect(mockAccount);
      await imapService.searchEmails(mockAccount.id, 'INBOX', {});

      expect(mockInstance.searchMock).toHaveBeenCalledWith(
        expect.objectContaining({ all: true }),
        expect.any(Object)
      );
    });

    it('should fetch search results using UIDs', async () => {
      mockInstance.searchMock.mockResolvedValue([101, 105]);
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({
          next: () => Promise.resolve({ done: true }),
        }),
      });

      await imapService.connect(mockAccount);
      await imapService.searchEmails(mockAccount.id, 'INBOX', {});

      // Du plus recent au plus ancien : c'est l'ordre dans lequel une limite coupe.
      expect(mockInstance.fetchMock).toHaveBeenCalledWith(
        [105, 101],
        expect.objectContaining({ uid: true, envelope: true, flags: true, internalDate: true }),
        { uid: true }
      );
    });

    it('fetches only the newest `limit` envelopes but reports every UID found', async () => {
      mockInstance.searchMock.mockResolvedValue([101, 105, 103]);
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true }) }),
      });

      await imapService.connect(mockAccount);
      const result = await imapService.searchEmailsLimited(mockAccount.id, 'INBOX', {}, 2);

      expect(mockInstance.fetchMock).toHaveBeenCalledWith([105, 103], expect.anything(), { uid: true });
      expect(result.totalFound).toBe(3);
      expect(result.uids).toEqual([105, 103, 101]);
    });

    it('fetches the N highest UIDs and passes exactly that set to FETCH', async () => {
      mockInstance.searchMock.mockResolvedValue([10, 40, 20, 30, 50]);
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true }) }),
      });

      await imapService.connect(mockAccount);
      const result = await imapService.searchEmailsLimited(mockAccount.id, 'INBOX', {}, 3);

      expect(mockInstance.fetchMock.mock.calls[0][0]).toEqual([50, 40, 30]);
      expect(result.totalFound).toBe(5);
    });

    it('without a limit, every UID is fetched and totalFound is the SEARCH total', async () => {
      mockInstance.searchMock.mockResolvedValue([1, 2, 3, 4, 5]);
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true }) }),
      });

      await imapService.connect(mockAccount);
      const result = await imapService.searchEmailsLimited(mockAccount.id, 'INBOX', {});

      expect(mockInstance.fetchMock.mock.calls[0][0]).toEqual([5, 4, 3, 2, 1]);
      expect(result.uids).toHaveLength(5);
      expect(result.totalFound).toBe(5);
    });

    it.each([-1, Number.NaN, 2.5])('refuses an invalid limit %s before any connection or FETCH', async (bad) => {
      mockInstance.searchMock.mockResolvedValue([1, 2, 3]);

      await imapService.connect(mockAccount);
      mockInstance.searchMock.mockClear();
      await expect(
        imapService.searchEmailsLimited(mockAccount.id, 'INBOX', {}, bad),
      ).rejects.toThrow(/limit invalide/);
      expect(mockInstance.searchMock).not.toHaveBeenCalled();
      expect(mockInstance.fetchMock).not.toHaveBeenCalled();
    });

    it('a limit of zero fetches no envelope at all (UIDs only)', async () => {
      mockInstance.searchMock.mockResolvedValue([7, 8, 9]);

      await imapService.connect(mockAccount);
      const result = await imapService.searchEmailsLimited(mockAccount.id, 'INBOX', { seen: false }, 0);

      expect(mockInstance.fetchMock).not.toHaveBeenCalled();
      expect(result.uids).toEqual([9, 8, 7]);
      expect(result.messages).toEqual([]);
    });
  });

  describe('sessions (05/10/2026)', () => {
    it('two concurrent connects share one handshake', async () => {
      await Promise.all([imapService.connect(mockAccount), imapService.connect(mockAccount)]);
      expect(mockInstance.connectMock).toHaveBeenCalledTimes(1);
    });

    it('an idle connection is logged out by the reaper, a busy one is kept', async () => {
      await imapService.connect(mockAccount);
      const state = (imapService as any).connections.get(mockAccount.id);
      state.lastUsed = Date.now() - 2 * 600000;
      // Une commande en cours (idling === false) : on ne coupe pas.
      state.client.idling = false;
      expect(await imapService.reapIdle()).toEqual([]);
      state.client.idling = true;
      expect(await imapService.reapIdle()).toEqual([mockAccount.id]);
      expect(mockInstance.logoutMock).toHaveBeenCalledTimes(1);
      expect((imapService as any).connections.has(mockAccount.id)).toBe(false);
    });

    it('the folder list is cached between two writes', async () => {
      mockInstance.listMock.mockResolvedValue([{ path: 'INBOX', delimiter: '/', flags: new Set() }]);
      await imapService.connect(mockAccount);
      await imapService.listFolders(mockAccount.id);
      expect(await imapService.folderExists(mockAccount.id, 'INBOX')).toBe(true);
      expect(mockInstance.listMock).toHaveBeenCalledTimes(1);
      // Une creation de dossier invalide le cache.
      await imapService.createFolder(mockAccount.id, 'Archive');
      await imapService.listFolders(mockAccount.id);
      expect(mockInstance.listMock).toHaveBeenCalledTimes(2);
    });

    it('disconnectAll logs every connection out', async () => {
      await imapService.connect(mockAccount);
      await imapService.connect({ ...mockAccount, id: 'second' });
      await imapService.disconnectAll();
      expect(mockInstance.logoutMock).toHaveBeenCalledTimes(2);
      expect((imapService as any).connections.size).toBe(0);
    });
  });

  describe('getLatestEmails', () => {
    it('should fetch only the latest UIDs and sort by date', async () => {
      const messageDates = [
        new Date('2025-01-08T10:00:00Z'),
        new Date('2025-01-09T09:00:00Z'),
      ];

      mockInstance.searchMock.mockResolvedValue([1, 2, 3, 4]);
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => {
          let index = 0;
          return {
            next: () => {
              if (index >= messageDates.length) {
                return Promise.resolve({ done: true });
              }
              const msg = {
                uid: index === 0 ? 3 : 4,
                internalDate: messageDates[index],
                envelope: {
                  date: messageDates[index],
                  from: [{ name: 'Tester', address: 'tester@example.com' }],
                  to: [{ name: 'Recipient', address: 'recipient@example.com' }],
                  subject: `Test ${index}`,
                  messageId: `<test-${index}@example.com>`,
                },
                flags: new Set<string>(),
              };
              index += 1;
              return Promise.resolve({ value: msg, done: false });
            },
          };
        },
      });

      await imapService.connect(mockAccount);
      const result = await imapService.getLatestEmails(mockAccount.id, 'INBOX', 2);

      // Les N plus grands UID, du plus grand au plus petit (comme searchEmailsLimited).
      expect(mockInstance.fetchMock).toHaveBeenCalledWith(
        [4, 3],
        expect.objectContaining({ uid: true, envelope: true, flags: true, internalDate: true }),
        { uid: true }
      );
      expect(result).toHaveLength(2);
      expect(result[0].uid).toBe(4);
      expect(result[1].uid).toBe(3);
    });

    it.each([0, -1, Number.NaN, 2.5])('refuses an invalid count %s without any FETCH', async (bad) => {
      mockInstance.searchMock.mockResolvedValue([1, 2, 3]);

      await imapService.connect(mockAccount);
      mockInstance.searchMock.mockClear();
      await expect(imapService.getLatestEmails(mockAccount.id, 'INBOX', bad)).rejects.toThrow(/count invalide/);
      expect(mockInstance.searchMock).not.toHaveBeenCalled();
      expect(mockInstance.fetchMock).not.toHaveBeenCalled();
    });

    it('a count above the mailbox size returns every message', async () => {
      mockInstance.searchMock.mockResolvedValue([7, 8]);
      mockInstance.fetchMock.mockReturnValue({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true }) }),
      });

      await imapService.connect(mockAccount);
      await imapService.getLatestEmails(mockAccount.id, 'INBOX', 50);

      expect(mockInstance.fetchMock.mock.calls[0][0]).toEqual([8, 7]);
    });
  });

  describe('error handling', () => {
    it('should throw error when no connection exists', async () => {
      await expect(
        imapService.listFolders('non-existent-account')
      ).rejects.toThrow('No connection configured for account non-existent-account');
    });
  });

  describe('markAsRead', () => {
    it('should add Seen flag', async () => {
      await imapService.connect(mockAccount);
      await imapService.markAsRead(mockAccount.id, 'INBOX', 123);

      expect(mockInstance.messageFlagsAddMock).toHaveBeenCalledWith(
        123,
        ['\\Seen'],
        { uid: true }
      );
    });
  });

  describe('markAsUnread', () => {
    it('should remove Seen flag', async () => {
      await imapService.connect(mockAccount);
      await imapService.markAsUnread(mockAccount.id, 'INBOX', 123);

      expect(mockInstance.messageFlagsRemoveMock).toHaveBeenCalledWith(
        123,
        ['\\Seen'],
        { uid: true }
      );
    });
  });

  describe('deleteEmail', () => {
    it('should move email to Trash when not in Trash', async () => {
      await imapService.connect(mockAccount);
      await imapService.deleteEmail(mockAccount.id, 'INBOX', 123);

      expect(mockInstance.messageMoveMock).toHaveBeenCalledWith(
        123,
        'Trash',
        { uid: true }
      );
    });

    it('should permanently delete when already in Trash', async () => {
      await imapService.connect(mockAccount);
      await imapService.deleteEmail(mockAccount.id, 'Trash', 123);

      expect(mockInstance.messageDeleteMock).toHaveBeenCalledWith(
        123,
        { uid: true }
      );
    });
  });

  describe('moveEmail', () => {
    it('should move email to target folder and return result', async () => {
      await imapService.connect(mockAccount);
      const result = await imapService.moveEmail(mockAccount.id, 'INBOX', 123, 'Archive');

      expect(mockInstance.messageMoveMock).toHaveBeenCalledWith(
        123,
        'Archive',
        { uid: true }
      );
      expect(result).toEqual({
        path: 'INBOX',
        destination: 'Archive',
        uidMap: new Map([[123, 456]]),
      });
    });

    it('should throw when messageMove returns false', async () => {
      mockInstance.messageMoveMock.mockResolvedValueOnce(false);
      await imapService.connect(mockAccount);

      await expect(
        imapService.moveEmail(mockAccount.id, 'INBOX', 123, 'Archive')
      ).rejects.toThrow('Failed to move email UID 123 from INBOX to Archive');
    });

    it('should throw when messageMove returns undefined', async () => {
      mockInstance.messageMoveMock.mockResolvedValueOnce(undefined);
      await imapService.connect(mockAccount);

      await expect(
        imapService.moveEmail(mockAccount.id, 'INBOX', 123, 'Archive')
      ).rejects.toThrow('Failed to move email UID 123 from INBOX to Archive');
    });

    it('should release lock even when messageMove fails', async () => {
      const releaseMock = vi.fn();
      mockInstance.getMailboxLockMock.mockResolvedValueOnce({ release: releaseMock });
      mockInstance.messageMoveMock.mockResolvedValueOnce(false);
      await imapService.connect(mockAccount);

      await expect(
        imapService.moveEmail(mockAccount.id, 'INBOX', 123, 'Archive')
      ).rejects.toThrow();

      expect(releaseMock).toHaveBeenCalled();
    });

    it('should release lock when messageMove throws an exception', async () => {
      const releaseMock = vi.fn();
      mockInstance.getMailboxLockMock.mockResolvedValueOnce({ release: releaseMock });
      mockInstance.messageMoveMock.mockRejectedValueOnce(new Error('Connection lost'));
      await imapService.connect(mockAccount);

      await expect(
        imapService.moveEmail(mockAccount.id, 'INBOX', 123, 'Archive')
      ).rejects.toThrow('Connection lost');

      expect(releaseMock).toHaveBeenCalled();
    });

    it('should handle success without uidMap', async () => {
      mockInstance.messageMoveMock.mockResolvedValueOnce({
        path: 'INBOX',
        destination: 'Taxes',
      });
      await imapService.connect(mockAccount);
      const result = await imapService.moveEmail(mockAccount.id, 'INBOX', 123, 'Taxes');

      expect(result.path).toBe('INBOX');
      expect(result.destination).toBe('Taxes');
      expect(result.uidMap).toBeUndefined();
    });

    it('should auto-create destination when missing if requested', async () => {
      mockInstance.listMock.mockResolvedValue([{ path: 'INBOX', delimiter: '/', flags: [] }]);
      mockInstance.mailboxCreateMock.mockResolvedValueOnce({ path: 'Archive/2026', created: true });
      await imapService.connect(mockAccount);

      const result = await imapService.moveEmail(
        mockAccount.id, 'INBOX', 123, 'Archive/2026',
        { createDestinationIfMissing: true },
      );

      expect(mockInstance.mailboxCreateMock).toHaveBeenCalledWith('Archive/2026');
      expect(result.destinationCreated).toBe(true);
      expect(mockInstance.messageMoveMock).toHaveBeenCalled();
    });

    it('should not create destination when it already exists', async () => {
      mockInstance.listMock.mockResolvedValue([
        { path: 'INBOX', delimiter: '/', flags: [] },
        { path: 'Archive', delimiter: '/', flags: [] },
      ]);
      await imapService.connect(mockAccount);

      const result = await imapService.moveEmail(
        mockAccount.id, 'INBOX', 123, 'Archive',
        { createDestinationIfMissing: true },
      );

      expect(mockInstance.mailboxCreateMock).not.toHaveBeenCalled();
      expect(result.destinationCreated).toBeUndefined();
    });
  });

  describe('createFolder', () => {
    it('should create a new folder and return success', async () => {
      mockInstance.mailboxCreateMock.mockResolvedValueOnce({ path: 'Archive', created: true });
      await imapService.connect(mockAccount);

      const result = await imapService.createFolder(mockAccount.id, 'Archive');

      expect(mockInstance.mailboxCreateMock).toHaveBeenCalledWith('Archive');
      expect(result).toEqual({ path: 'Archive', created: true, alreadyExisted: false });
    });

    it('should mark already-existing folders as alreadyExisted', async () => {
      mockInstance.mailboxCreateMock.mockResolvedValueOnce({ path: 'INBOX', created: false });
      await imapService.connect(mockAccount);

      const result = await imapService.createFolder(mockAccount.id, 'INBOX');

      expect(result).toEqual({ path: 'INBOX', created: false, alreadyExisted: true });
    });

    it('should treat "already exists" errors as alreadyExisted, not failures', async () => {
      mockInstance.mailboxCreateMock.mockRejectedValueOnce(new Error('Mailbox already exists'));
      await imapService.connect(mockAccount);

      const result = await imapService.createFolder(mockAccount.id, 'INBOX');

      expect(result).toEqual({ path: 'INBOX', created: false, alreadyExisted: true });
    });

    it('should rethrow with context on real failures', async () => {
      mockInstance.mailboxCreateMock.mockRejectedValueOnce(new Error('Permission denied'));
      await imapService.connect(mockAccount);

      await expect(
        imapService.createFolder(mockAccount.id, 'Forbidden'),
      ).rejects.toThrow('Failed to create folder "Forbidden": Permission denied');
    });
  });

  describe('findThreadMessages', () => {
    it('should collect Message-IDs from source and search for replies in target', async () => {
      mockInstance.searchMock
        .mockResolvedValueOnce([10, 11])
        .mockResolvedValueOnce([100])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([101, 102])
        .mockResolvedValueOnce([102]);

      mockInstance.fetchMock.mockImplementation(async function* () {
        yield { uid: 10, envelope: { messageId: '<a@x>' } };
        yield { uid: 11, envelope: { messageId: '<b@x>' } };
      });

      await imapService.connect(mockAccount);
      const result = await imapService.findThreadMessages(
        mockAccount.id, 'Review', 'INBOX',
      );

      expect(result.messageIds).toEqual(['<a@x>', '<b@x>']);
      expect(result.uids).toEqual([100, 101, 102]);
    });

    it('should skip References search when disabled', async () => {
      mockInstance.searchMock
        .mockResolvedValueOnce([1])
        .mockResolvedValueOnce([200]);

      mockInstance.fetchMock.mockImplementation(async function* () {
        yield { uid: 1, envelope: { messageId: '<x@y>' } };
      });

      await imapService.connect(mockAccount);
      const result = await imapService.findThreadMessages(
        mockAccount.id, 'Review', 'INBOX', { searchReferences: false },
      );

      expect(mockInstance.searchMock).toHaveBeenCalledTimes(2);
      expect(result.uids).toEqual([200]);
    });

    it('should return empty result when source folder is empty', async () => {
      mockInstance.searchMock.mockResolvedValueOnce([]);

      await imapService.connect(mockAccount);
      const result = await imapService.findThreadMessages(
        mockAccount.id, 'EmptyFolder', 'INBOX',
      );

      expect(result.messageIds).toEqual([]);
      expect(result.uids).toEqual([]);
    });

    it('should tolerate per-message search errors', async () => {
      mockInstance.searchMock
        .mockResolvedValueOnce([1, 2])
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce([300])
        .mockResolvedValueOnce([301])
        .mockResolvedValueOnce([]);

      mockInstance.fetchMock.mockImplementation(async function* () {
        yield { uid: 1, envelope: { messageId: '<a@x>' } };
        yield { uid: 2, envelope: { messageId: '<b@x>' } };
      });

      await imapService.connect(mockAccount);
      const result = await imapService.findThreadMessages(
        mockAccount.id, 'Review', 'INBOX',
      );

      expect(result.uids).toEqual([300, 301]);
    });
  });

  describe('getEmailContent', () => {
    const mockedSimpleParser = vi.mocked(simpleParser);

    it('should return headers from parsed email', async () => {
      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email'),
        flags: new Set(['\\Seen']),
      });

      const headers = createMockHeaders([
        ['list-unsubscribe', '<https://example.com/unsub>, <mailto:unsub@example.com>'],
        ['list-unsubscribe-post', 'List-Unsubscribe=One-Click'],
        ['x-mailer', 'TestMailer 1.0'],
      ]);

      mockedSimpleParser.mockResolvedValue({
        date: new Date('2025-01-01'),
        from: { text: 'sender@test.com' },
        to: [{ text: 'recipient@test.com' }],
        subject: 'Newsletter',
        messageId: '<news@test.com>',
        text: 'Hello',
        html: '<p>Hello</p>',
        headers,
        attachments: [],
      } as any);

      await imapService.connect(mockAccount);
      const result = await imapService.getEmailContent(mockAccount.id, 'INBOX', 42);

      expect(result.headers).toBeDefined();
      expect(result.headers['list-unsubscribe']).toBe('<https://example.com/unsub>, <mailto:unsub@example.com>');
      expect(result.headers['list-unsubscribe-post']).toBe('List-Unsubscribe=One-Click');
      expect(result.headers['x-mailer']).toBe('TestMailer 1.0');
    });

    it('should handle structured header values with text property', async () => {
      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email'),
        flags: new Set(),
      });

      const headers = createMockHeaders([
        ['from', { text: 'Sender <sender@test.com>' }],
        ['subject', 'Test'],
      ]);

      mockedSimpleParser.mockResolvedValue({
        date: new Date(),
        from: { text: 'sender@test.com' },
        to: [{ text: 'recipient@test.com' }],
        subject: 'Test',
        messageId: '<test@id>',
        text: 'body',
        headers,
        attachments: [],
      } as any);

      await imapService.connect(mockAccount);
      const result = await imapService.getEmailContent(mockAccount.id, 'INBOX', 1);

      expect(result.headers['from']).toBe('Sender <sender@test.com>');
    });

    it('should return empty headers when parsed headers are absent', async () => {
      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email'),
        flags: new Set(),
      });

      mockedSimpleParser.mockResolvedValue({
        date: new Date(),
        from: { text: 'sender@test.com' },
        to: [{ text: 'recipient@test.com' }],
        subject: 'Test',
        messageId: '<test@id>',
        text: 'body',
        headers: undefined,
        attachments: [],
      } as any);

      await imapService.connect(mockAccount);
      const result = await imapService.getEmailContent(mockAccount.id, 'INBOX', 1);

      expect(result.headers).toEqual({});
    });

    it('should preserve existing fields unchanged', async () => {
      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email'),
        flags: new Set(['\\Seen']),
      });

      mockedSimpleParser.mockResolvedValue({
        date: new Date('2025-06-01'),
        from: { text: 'sender@test.com' },
        to: [{ text: 'recipient@test.com' }],
        subject: 'Backward compat',
        messageId: '<compat@test.com>',
        text: 'Plain text',
        html: '<b>HTML</b>',
        headers: new Map(),
        attachments: [],
      } as any);

      await imapService.connect(mockAccount);
      const result = await imapService.getEmailContent(mockAccount.id, 'INBOX', 5);

      expect(result.from).toBe('sender@test.com');
      expect(result.subject).toBe('Backward compat');
      expect(result.textContent).toBe('Plain text');
      expect(result.htmlContent).toBe('<b>HTML</b>');
      expect(result.uid).toBe(5);
    });
  });

  describe('getAttachmentContent', () => {
    const mockedSimpleParser = vi.mocked(simpleParser);

    beforeEach(() => {
      // Reset simpleParser to default mock for non-attachment tests
      mockedSimpleParser.mockResolvedValue({
        date: new Date(),
        from: { text: 'sender@test.com' },
        to: [{ text: 'recipient@test.com' }],
        subject: 'Test Subject',
        messageId: '<test@message.id>',
        text: 'Plain text content',
        html: '<p>HTML content</p>',
        headers: new Map(),
        attachments: [],
      } as any);
    });

    it('downloads one part from the BODYSTRUCTURE instead of the whole message', async () => {
      const { Readable } = await import('stream');
      mockInstance.fetchOneMock.mockImplementation((uid: number, query: any) =>
        Promise.resolve(query.bodyStructure
          ? { bodyStructure: { type: 'multipart/mixed', childNodes: [
              { part: '1', type: 'text/plain' },
              { part: '2', type: 'application/pdf', disposition: 'attachment',
                dispositionParameters: { filename: 'report.pdf' } },
            ] } }
          : { source: Buffer.from('should not be needed') }));
      mockInstance.downloadMock.mockResolvedValue({
        meta: { contentType: 'application/pdf', filename: 'report.pdf' },
        content: Readable.from([Buffer.from('%PDF-'), Buffer.from('1.4')]),
      });

      const parsesAvant = mockedSimpleParser.mock.calls.length;
      await imapService.connect(mockAccount);
      const result = await imapService.getAttachmentContent(mockAccount.id, 'INBOX', 42, 'report.pdf');

      expect(result.content.toString()).toBe('%PDF-1.4');
      expect(result.contentType).toBe('application/pdf');
      expect(mockInstance.downloadMock).toHaveBeenCalledWith(42, '2', { uid: true });
      expect(mockInstance.fetchOneMock).not.toHaveBeenCalledWith(42, { source: true }, { uid: true });
      expect(mockedSimpleParser.mock.calls.length).toBe(parsesAvant);
    });

    it('should download attachment by filename', async () => {
      const attachmentBuffer = Buffer.from('file content here');

      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email source'),
      });

      mockedSimpleParser.mockResolvedValue({
        attachments: [
          {
            filename: 'report.pdf',
            content: attachmentBuffer,
            contentType: 'application/pdf',
            contentId: undefined,
          },
        ],
      } as any);

      await imapService.connect(mockAccount);
      const result = await imapService.getAttachmentContent(
        mockAccount.id,
        'INBOX',
        42,
        'report.pdf'
      );

      expect(result.content).toBe(attachmentBuffer);
      expect(result.contentType).toBe('application/pdf');
      expect(result.filename).toBe('report.pdf');
      expect(mockInstance.fetchOneMock).toHaveBeenCalledWith(42, { source: true }, { uid: true });
    });

    it('should download attachment by contentId', async () => {
      const attachmentBuffer = Buffer.from('inline image data');

      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email source'),
      });

      mockedSimpleParser.mockResolvedValue({
        attachments: [
          {
            filename: 'image.png',
            content: attachmentBuffer,
            contentType: 'image/png',
            contentId: 'cid-12345',
          },
        ],
      } as any);

      await imapService.connect(mockAccount);
      const result = await imapService.getAttachmentContent(
        mockAccount.id,
        'INBOX',
        99,
        'cid-12345'
      );

      expect(result.content).toBe(attachmentBuffer);
      expect(result.contentType).toBe('image/png');
      expect(result.filename).toBe('image.png');
    });

    it('should throw error when email not found', async () => {
      mockInstance.fetchOneMock.mockResolvedValue(null);

      await imapService.connect(mockAccount);

      await expect(
        imapService.getAttachmentContent(mockAccount.id, 'INBOX', 999, 'file.txt')
      ).rejects.toThrow('Email with UID 999 not found');
    });

    it('should throw error when source is empty', async () => {
      mockInstance.fetchOneMock.mockResolvedValue({ source: null });

      await imapService.connect(mockAccount);

      await expect(
        imapService.getAttachmentContent(mockAccount.id, 'INBOX', 888, 'file.txt')
      ).rejects.toThrow('Email with UID 888 not found');
    });

    it('should throw error when attachment not found in email', async () => {
      mockInstance.fetchOneMock.mockResolvedValue({
        source: Buffer.from('fake raw email source'),
      });

      mockedSimpleParser.mockResolvedValue({
        attachments: [
          {
            filename: 'other-file.doc',
            content: Buffer.from('other content'),
            contentType: 'application/msword',
            contentId: undefined,
          },
        ],
      } as any);

      await imapService.connect(mockAccount);

      await expect(
        imapService.getAttachmentContent(mockAccount.id, 'INBOX', 42, 'missing-file.pdf')
      ).rejects.toThrow('Attachment "missing-file.pdf" not found in email UID 42');
    });
  });
});
