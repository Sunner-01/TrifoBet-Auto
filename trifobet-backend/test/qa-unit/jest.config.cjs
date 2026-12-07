module.exports = {
  rootDir: '../..',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/qa-unit/**/*.spec.ts'],
  transform: {
    '^.+\\.[tj]s$': [
      'ts-jest',
      {
        tsconfig: {
          ...require('../../tsconfig.json').compilerOptions,
          allowJs: true,
        },
      },
    ],
  },
  setupFilesAfterEnv: ['<rootDir>/test/qa-unit/setup.ts'],
  clearMocks: true,
  restoreMocks: true,
  coverageProvider: 'v8',
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/main.ts',
    '!src/**/*.module.ts',
    // Solo interfaces TypeScript: no genera lógica ejecutable en JavaScript.
    // Se mantiene dentro de la comprobación de tipos del proyecto.
    '!src/apuestas-deportivas/dto/apuesta-response.dto.ts',
  ],
  coverageDirectory: 'test/qa-unit/results/coverage',
  coverageReporters: ['text-summary', 'json-summary', 'html'],
  reporters: ['default'],
  verbose: true,
};
