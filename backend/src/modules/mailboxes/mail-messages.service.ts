import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { MailAuditService } from '../audit/mail-audit.service';
import type {
  AttachmentInfoDto,
  ListMessagesQueryDto,
  MailAddressDto,
  MailFolder,
  MessageDetailDto,
  MessagePageDto,
  MessageSummaryDto,
} from './dto/message-dtos';
import { GraphClient, GraphError, graphBaseUrl } from './graph-client';
import {
  MailboxAccessService,
  MailboxReauthRequiredError,
} from './mailbox-access.service';
import { MailboxesService } from './mailboxes.service';
import { sanitizeEmailHtml } from './mail-html';

interface GraphAddress {
  emailAddress?: { name?: string; address?: string };
}

interface GraphMessage {
  id: string;
  conversationId?: string;
  subject?: string;
  from?: GraphAddress;
  toRecipients?: GraphAddress[];
  ccRecipients?: GraphAddress[];
  receivedDateTime?: string;
  sentDateTime?: string;
  isRead?: boolean;
  isDraft?: boolean;
  hasAttachments?: boolean;
  importance?: string;
  bodyPreview?: string;
  body?: { contentType?: string; content?: string };
}

interface GraphAttachment {
  id: string;
  name?: string;
  contentType?: string;
  size?: number;
  isInline?: boolean;
}

interface GraphPage<T> {
  value: T[];
  '@odata.nextLink'?: string;
}

const summaryFields =
  'id,conversationId,subject,from,toRecipients,receivedDateTime,sentDateTime,isRead,isDraft,hasAttachments,importance,bodyPreview';
const messageIdPattern = /^[A-Za-z0-9_\-=+/]{1,500}$/;
const mailFolderPath: Record<MailFolder, string> = {
  inbox: 'inbox',
  sentitems: 'sentitems',
  drafts: 'drafts',
};

const toAddress = (value: GraphAddress): MailAddressDto => ({
  name: value.emailAddress?.name || null,
  email: value.emailAddress?.address ?? '',
});

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

@Injectable()
export class MailMessagesService {
  constructor(
    private readonly mailboxes: MailboxesService,
    private readonly access: MailboxAccessService,
    private readonly graph: GraphClient,
    private readonly audit: MailAuditService,
  ) {}

  async list(
    actor: AuthenticatedUser,
    mailboxId: number,
    query: ListMessagesQueryDto,
  ): Promise<MessagePageDto> {
    const access = await this.accessFor(actor, mailboxId);
    const folder = query.folder ?? 'inbox';
    const page = await this.call(access, mailboxId, () =>
      query.cursor
        ? this.graph.request<GraphPage<GraphMessage>>(access, {
            path: this.decodeCursor(query.cursor),
          })
        : this.graph.request<GraphPage<GraphMessage>>(access, {
            path: `/me/mailFolders/${mailFolderPath[folder]}/messages`,
            query: this.listQuery(query),
            // Microsoft requires this header for $search on messages.
            headers: query.q ? { consistencylevel: 'eventual' } : undefined,
          }),
    );

    return {
      items: page.value.map((message) => this.toSummary(message)),
      nextCursor: page['@odata.nextLink']
        ? Buffer.from(page['@odata.nextLink']).toString('base64url')
        : null,
    };
  }

  async get(
    actor: AuthenticatedUser,
    mailboxId: number,
    messageId: string,
  ): Promise<MessageDetailDto> {
    this.assertMessageId(messageId);
    const access = await this.accessFor(actor, mailboxId);
    const encoded = encodeURIComponent(messageId);
    const [message, attachments] = await this.call(access, mailboxId, () =>
      Promise.all([
        this.graph.request<GraphMessage>(access, {
          path: `/me/messages/${encoded}`,
          query: { $select: `${summaryFields},ccRecipients,body` },
        }),
        this.graph.request<GraphPage<GraphAttachment>>(access, {
          path: `/me/messages/${encoded}/attachments`,
          query: { $select: 'id,name,contentType,size,isInline' },
        }),
      ]),
    );
    const body = message.body ?? {};
    const isHtml = (body.contentType ?? '').toLowerCase() === 'html';
    const clean = isHtml
      ? sanitizeEmailHtml(body.content ?? '')
      : {
          html: `<pre>${escapeHtml(body.content ?? '')}</pre>`,
          remoteImagesBlocked: 0,
        };

    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: mailboxId,
      action: 'mail.message.opened',
      resourceType: 'message',
      status: 'success',
    });

    return {
      ...this.toSummary(message),
      cc: (message.ccRecipients ?? []).map(toAddress),
      bodyHtml: clean.html,
      remoteImagesBlocked: clean.remoteImagesBlocked,
      attachments: attachments.value.map((item): AttachmentInfoDto => ({
        id: item.id,
        name: item.name ?? 'attachment',
        contentType: item.contentType ?? 'application/octet-stream',
        size: item.size ?? 0,
        isInline: item.isInline === true,
      })),
    };
  }

  /** Every message of one conversation, oldest first. */
  async thread(
    actor: AuthenticatedUser,
    mailboxId: number,
    conversationId: string,
  ): Promise<MessageSummaryDto[]> {
    this.assertMessageId(conversationId);
    const access = await this.accessFor(actor, mailboxId);
    const page = await this.call(access, mailboxId, () =>
      this.graph.request<GraphPage<GraphMessage>>(access, {
        path: '/me/messages',
        query: {
          $filter: `conversationId eq '${conversationId.replace(/'/g, "''")}'`,
          $select: summaryFields,
          $top: 50,
        },
      }),
    );

    return page.value
      .map((message) => this.toSummary(message))
      .sort((a, b) =>
        (a.receivedAt ?? a.sentAt ?? '').localeCompare(
          b.receivedAt ?? b.sentAt ?? '',
        ),
      );
  }

  private listQuery(
    query: ListMessagesQueryDto,
  ): Record<string, string | number> {
    const base: Record<string, string | number> = {
      $select: summaryFields,
      $top: query.top ?? 25,
    };

    if (query.q) {
      // Quotes would end the search phrase early; Microsoft does not allow $orderby or $filter with $search.
      return { ...base, $search: `"${query.q.replace(/["\\]/g, ' ')}"` };
    }

    if (query.unread === 'true') return { ...base, $filter: 'isRead eq false' };

    return { ...base, $orderby: 'receivedDateTime desc' };
  }

  /** Only addresses we gave out ourselves, and only Microsoft Graph mail addresses, are ever followed. */
  private decodeCursor(cursor: string): string {
    const url = Buffer.from(cursor, 'base64url').toString('utf8');

    if (!url.startsWith(`${graphBaseUrl}/me/`)) {
      throw new BadRequestException('That page link is not valid');
    }

    return url;
  }

  private assertMessageId(id: string) {
    if (!messageIdPattern.test(id)) throw new BadRequestException('Invalid id');
  }

  private async accessFor(actor: AuthenticatedUser, mailboxId: number) {
    const mailbox = await this.mailboxes.getOwnMailbox(actor, mailboxId);

    if (mailbox.status !== 'connected') {
      throw new ConflictException({
        code: 'mailbox_reauth_required',
        message: 'This mailbox needs to be reconnected',
      });
    }

    return this.access.forMailbox(mailbox.organizationId, mailbox.id);
  }

  private async call<T>(
    _access: unknown,
    _mailboxId: number,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw this.mapError(error);
    }
  }

  private mapError(error: unknown): Error {
    if (error instanceof HttpException) return error;

    if (error instanceof MailboxReauthRequiredError) {
      return new ConflictException({
        code: 'mailbox_reauth_required',
        message: 'This mailbox needs to be reconnected',
      });
    }

    if (error instanceof GraphError) {
      if (error.status === 404)
        return new NotFoundException('Message not found');

      if (error.status === 403) {
        return new ForbiddenException(
          'Microsoft did not allow this. Reconnect the mailbox, or ask your administrator whether mail access is restricted.',
        );
      }

      if (error.status === 400)
        return new BadRequestException('Microsoft did not accept this request');

      if (error.status === 429) {
        return new ServiceUnavailableException(
          'Microsoft is asking us to slow down. Please try again in a moment.',
        );
      }
    }

    return new BadGatewayException(
      'Could not reach Microsoft. Please try again.',
    );
  }

  private toSummary(message: GraphMessage): MessageSummaryDto {
    return {
      id: message.id,
      conversationId: message.conversationId ?? '',
      subject: message.subject ?? '',
      from: message.from ? toAddress(message.from) : null,
      to: (message.toRecipients ?? []).map(toAddress),
      receivedAt: message.receivedDateTime ?? null,
      sentAt: message.sentDateTime ?? null,
      isRead: message.isRead ?? true,
      isDraft: message.isDraft ?? false,
      hasAttachments: message.hasAttachments ?? false,
      importance: message.importance ?? 'normal',
      preview: message.bodyPreview ?? '',
    };
  }
}
