import 'package:flutter_test/flutter_test.dart';
import 'package:trifobet/core/config/api_config.dart';

void main() {
  test('La API usa una URL HTTP o HTTPS válida', () {
    final url = Uri.parse(ApiConfig.baseUrl);
    expect(['http', 'https'], contains(url.scheme));
    expect(url.host, isNotEmpty);
  });
  test('El socket conserva el host y elimina el prefijo REST', () {
    final api = Uri.parse(ApiConfig.baseUrl);
    final socket = Uri.parse(ApiConfig.socketUrl);
    expect(socket.host, api.host);
    expect(socket.port, api.port);
    expect(socket.path, isEmpty);
  });
}
