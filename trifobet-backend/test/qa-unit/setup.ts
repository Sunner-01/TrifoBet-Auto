import 'reflect-metadata';
import { Logger } from '@nestjs/common';
beforeEach(() => {
  for (const m of ['log', 'warn', 'error', 'debug', 'verbose'])
    jest.spyOn(Logger.prototype, m as any).mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
});
// Ningún test unitario puede abrir conexiones reales.
beforeEach(() => {
  jest
    .spyOn(require('net').Socket.prototype, 'connect')
    .mockImplementation(() => {
      throw new Error('QA_UNIT_NETWORK_FORBIDDEN');
    });
  global.fetch = jest
    .fn()
    .mockRejectedValue(new Error('QA_UNIT_NETWORK_FORBIDDEN'));
});
