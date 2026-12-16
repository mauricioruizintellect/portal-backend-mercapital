import { AdvisorOwnerSource } from './advisor';
export class MockAdvisorOwner extends AdvisorOwnerSource {
  async email(account: string): Promise<string | null> {
    return account === 'DEMO-A' ? 'asesor@example.test' : null;
  }
}
