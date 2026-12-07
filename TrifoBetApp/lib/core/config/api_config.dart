class ApiConfig {
  // En OCI: --dart-define=API_BASE_URL=http://IP_PUBLICA/api
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3100',
  );

  static String get socketUrl => Uri.parse(baseUrl).origin;

  static const String juegosUrl = String.fromEnvironment(
    'GAMES_BASE_URL',
    defaultValue: 'https://trifo-bet-juegos.vercel.app',
  );
}
