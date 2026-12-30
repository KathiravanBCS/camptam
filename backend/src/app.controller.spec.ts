import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService, type HealthStatus } from './app.service';

describe('AppController', () => {
  let appController: AppController;
  const getHealth = jest.fn<Promise<HealthStatus>, []>();

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: AppService, useValue: { getHealth } }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns the health status', async () => {
    getHealth.mockResolvedValue({ status: 'ok', database: 'up' });

    await expect(appController.getHealth()).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
  });
});
