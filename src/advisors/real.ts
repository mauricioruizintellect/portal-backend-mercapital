import { idPattern } from '../portfolio/portfolio';
import { id18 } from '../salesforce/real';
import { SalesforceTransport, unavailable } from '../salesforce/transport';
import { AdvisorOwnerSource, ownerEmail } from './advisor';

export class SalesforceAdvisorOwner extends AdvisorOwnerSource {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }
  async email(account: string): Promise<string | null> {
    if (!idPattern.test(account)) throw unavailable();
    const token = await this.api.authorize();
    const body = await this.api.apexGet(token, '/mercapital/v1/mi-asesor', { accountId: account });
    if (body.accountId !== id18(account)) throw unavailable();
    return ownerEmail(body.ownerEmail);
  }
}
