import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { emailConfig } from '../email/email.config';
import { SecretBoxService } from '../email/secret-box.service';
import { SuppressionService } from '../email/suppression.service';

/** What an unsubscribe link carries: the organization, the contact and (when known) the campaign recipient. */
export interface UnsubscribeClaim {
  o: number;
  c: number;
  r?: number;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;color:#222;text-align:center}button{font-size:1rem;padding:.6rem 1.4rem;border:0;border-radius:.4rem;background:#0b5fff;color:#fff;cursor:pointer}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`;

@Injectable()
export class UnsubscribeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    private readonly suppressions: SuppressionService,
    @Inject(emailConfig.KEY)
    private readonly config: ConfigType<typeof emailConfig>,
  ) {}

  /** The link placed in an email (and in its List-Unsubscribe header). */
  linkFor(claim: UnsubscribeClaim): string {
    return `${this.config.publicApiUrl}/unsubscribe/${this.secrets.signToken(claim)}`;
  }

  /** Page shown when the link is opened. Opening a link changes nothing (mail scanners open links). */
  confirmationPage(token: string): string {
    this.read(token);

    return page(
      'Unsubscribe',
      `<p>Stop receiving emails from this sender?</p><form method="post"><button type="submit">Unsubscribe</button></form>`,
    );
  }

  /** Unsubscribes the contact. Running it again is harmless. */
  async unsubscribe(token: string): Promise<string> {
    const claim = this.read(token);

    await this.prisma.runAs(null, async (tx) => {
      const contact = await tx.contact.findFirst({
        where: { id: claim.c, organizationId: claim.o, isDeleted: false },
        select: { email: true },
      });

      if (!contact) return;

      await this.suppressions.apply(tx, {
        organizationId: claim.o,
        email: contact.email,
        kind: 'unsubscribed',
        source: 'user_unsubscribe',
        reason: 'Used the unsubscribe link',
      });

      if (claim.r) {
        await tx.campaignRecipient.updateMany({
          where: {
            id: claim.r,
            organizationId: claim.o,
            recipientStatus: {
              in: ['queued', 'sent', 'delivered', 'opened', 'clicked'],
            },
          },
          data: { recipientStatus: 'unsubscribed' },
        });
      }
    });

    return page(
      'You are unsubscribed',
      '<p>You will not receive further emails from this sender.</p>',
    );
  }

  private read(token: string): UnsubscribeClaim {
    const claim = this.secrets.verifyToken<UnsubscribeClaim>(token);

    if (
      !claim ||
      !Number.isSafeInteger(claim.o) ||
      !Number.isSafeInteger(claim.c)
    ) {
      throw new NotFoundException('This unsubscribe link is not valid');
    }

    return claim;
  }
}
