import { Injectable } from '@nestjs/common';
import type { Tx } from '../../prisma/prisma.service';

export type SuppressionKind =
  'unsubscribed' | 'hard_bounce' | 'invalid' | 'spam_complaint';

const contactStatusFor: Record<SuppressionKind, string> = {
  unsubscribed: 'unsubscribed',
  hard_bounce: 'bounced',
  invalid: 'bounced',
  spam_complaint: 'complained',
};

/**
 * Our own suppression rules, the source of truth for "may we email this address" (the provider's
 * blocklist is only a second line). Always called inside the caller's transaction.
 */
@Injectable()
export class SuppressionService {
  /** True when the address must not be emailed by anyone in this organization. */
  async isSuppressed(
    tx: Tx,
    organizationId: number,
    email: string,
  ): Promise<boolean> {
    const found = await tx.emailSuppression.findFirst({
      where: {
        organizationId,
        isDeleted: false,
        email: { equals: email, mode: 'insensitive' },
      },
      select: { id: true },
    });

    return found !== null;
  }

  /**
   * Suppresses the address and updates every matching contact. Repeating it changes nothing.
   * An unsubscribe also writes a "withdrawn" consent record (the history is append-only).
   */
  async apply(
    tx: Tx,
    input: {
      organizationId: number;
      email: string;
      kind: SuppressionKind;
      source: 'provider_webhook' | 'user_unsubscribe' | 'manual';
      reason?: string;
    },
  ): Promise<void> {
    const email = input.email.trim().toLowerCase();
    const org = input.organizationId;
    const existing = await tx.emailSuppression.findFirst({
      where: {
        organizationId: org,
        isDeleted: false,
        suppressionType: input.kind,
        email: { equals: email, mode: 'insensitive' },
      },
      select: { id: true },
    });

    if (!existing) {
      await tx.emailSuppression.create({
        data: {
          organizationId: org,
          email,
          suppressionType: input.kind,
          source: input.source,
          reason: input.reason,
        },
      });
    }

    const contacts = await tx.contact.findMany({
      where: {
        organizationId: org,
        isDeleted: false,
        email: { equals: email, mode: 'insensitive' },
      },
      select: { id: true, contactStatus: true },
    });

    for (const contact of contacts) {
      const status = contactStatusFor[input.kind];

      if (contact.contactStatus !== status) {
        await tx.contact.update({
          where: { id: contact.id },
          data: { contactStatus: status },
        });
      }

      const hasRow = await tx.contactSuppression.findFirst({
        where: {
          organizationId: org,
          contactId: contact.id,
          suppressionType: input.kind,
          isDeleted: false,
        },
        select: { id: true },
      });

      if (!hasRow) {
        await tx.contactSuppression.create({
          data: {
            organizationId: org,
            contactId: contact.id,
            suppressionType: input.kind,
            reason: input.reason,
          },
        });

        if (input.kind === 'unsubscribed') {
          await tx.contactConsent.create({
            data: {
              organizationId: org,
              contactId: contact.id,
              channel: 'email',
              consentStatus: 'withdrawn',
              consentSource:
                input.source === 'user_unsubscribe'
                  ? 'unsubscribe_link'
                  : 'provider_webhook',
            },
          });
        }
      }
    }
  }
}
