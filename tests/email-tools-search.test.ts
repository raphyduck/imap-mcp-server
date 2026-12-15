import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import { emailTools } from '../src/tools/email-tools.js';

// Capture le schema et le handler enregistres pour les outils testes.
const registered: Record<string, { schema: any; handler: Function }> = {};

const mockServer = {
  registerTool: vi.fn((name: string, config: any, handler: Function) => {
    registered[name] = { schema: config.inputSchema, handler };
  }),
};

const mockImapService = {
  searchEmailsLimited: vi.fn(),
  getLatestEmails: vi.fn(),
  bulkDelete: vi.fn(),
};

const mockAccountManager = { resolveAccountId: (id: string) => id };
const mockSmtpService = {};

// Valide un seul champ d'un schema d'outil comme le fait le SDK MCP.
const parseField = (tool: string, field: string, value: unknown) =>
  z.object(registered[tool].schema).safeParse({ [field]: value });

describe('recherche IMAP : bornes des outils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(registered)) delete registered[k];
    emailTools(
      mockServer as any,
      mockImapService as any,
      mockAccountManager as any,
      mockSmtpService as any,
    );
  });

  describe('imap_search_emails.limit', () => {
    it.each([-1, 2.5, 501, Number.NaN])('refuse %s', (bad) => {
      expect(parseField('imap_search_emails', 'limit', bad).success).toBe(false);
    });

    it('refuse une chaine non numerique (NaN)', () => {
      expect(parseField('imap_search_emails', 'limit', 'abc').success).toBe(false);
    });

    it.each([0, 500])('accepte %s', (ok) => {
      const r = parseField('imap_search_emails', 'limit', ok);
      expect(r.success).toBe(true);
      expect(r.data.limit).toBe(ok);
    });

    it('vaut 50 quand absent', () => {
      const r = z.object(registered['imap_search_emails'].schema).safeParse({});
      expect(r.success).toBe(true);
      expect(r.data.limit).toBe(50);
    });

    it('limit 0 : searchEmailsLimited reçoit 0, totalFound rendu, returned a 0', async () => {
      mockImapService.searchEmailsLimited.mockResolvedValueOnce({ messages: [], uids: [1, 2, 3], totalFound: 3 });

      const result = await registered['imap_search_emails'].handler({ accountId: 'acc1', folder: 'INBOX', limit: 0 });

      expect(mockImapService.searchEmailsLimited).toHaveBeenCalledWith('acc1', 'INBOX', {}, 0);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.totalFound).toBe(3);
      expect(parsed.returned).toBe(0);
    });
  });

  describe('imap_get_latest_emails.count', () => {
    it.each([0, -1, 501, 2.5, Number.NaN])('refuse %s', (bad) => {
      expect(parseField('imap_get_latest_emails', 'count', bad).success).toBe(false);
    });

    it.each([1, 500])('accepte %s', (ok) => {
      expect(parseField('imap_get_latest_emails', 'count', ok).success).toBe(true);
    });

    it('vaut 10 quand absent', () => {
      const r = z.object(registered['imap_get_latest_emails'].schema).safeParse({});
      expect(r.data.count).toBe(10);
    });
  });

  describe('imap_bulk_delete_by_search (suppression non bornee)', () => {
    const uids = Array.from({ length: 25 }, (_, i) => i + 1);
    const messages = uids.slice(0, 10).map((uid) => ({ uid, from: 'x', subject: 's', date: new Date(0) }));

    it('supprime les 25 UID trouves, sans limite', async () => {
      mockImapService.searchEmailsLimited.mockResolvedValueOnce({ messages, uids, totalFound: 25 });
      mockImapService.bulkDelete.mockResolvedValueOnce({ deleted: 25, failed: 0, errors: [] });

      const result = await registered['imap_bulk_delete_by_search'].handler({
        accountId: 'acc1', folder: 'INBOX', from: 'spam@example.com', dryRun: false,
      });

      expect(mockImapService.bulkDelete).toHaveBeenCalledWith('acc1', 'INBOX', uids, undefined);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.found).toBe(25);
    });

    it('dryRun : aucune suppression', async () => {
      mockImapService.searchEmailsLimited.mockResolvedValueOnce({ messages, uids, totalFound: 25 });

      await registered['imap_bulk_delete_by_search'].handler({
        accountId: 'acc1', folder: 'INBOX', from: 'spam@example.com', dryRun: true,
      });

      expect(mockImapService.bulkDelete).not.toHaveBeenCalled();
    });
  });
});
