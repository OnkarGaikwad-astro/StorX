import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:storx_flutter/storx_flutter.dart';
import 'package:test/test.dart';

void main() {
  group('StorXClient (Dart/Flutter)', () {
    test('rejects invalid url and empty api key', () {
      expect(
        () => StorXClient(url: 'not-a-url', key: 'pk_live_123'),
        throwsArgumentError,
      );
      expect(
        () => StorXClient(url: 'https://storx-api.vercel.app', key: '   '),
        throwsArgumentError,
      );
    });

    test('executes select query with filters, order, and range', () async {
      late Map<String, dynamic> capturedBody;
      late Map<String, String> capturedHeaders;

      final mockClient = MockClient((request) async {
        capturedHeaders = request.headers;
        capturedBody = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(
          jsonEncode({
            'data': {
              'records': [
                {'id': 'u1', 'name': 'Alex', 'age': 20}
              ],
              'total': 1,
            },
            'error': null,
          }),
          200,
        );
      });

      final storx = StorXClient(
        url: 'https://storx-api.vercel.app',
        key: 'pk_live_test_key',
        httpClient: mockClient,
      );

      final res = await storx
          .from('users')
          .select('id, name, age')
          .eq('age', 20)
          .like('name', 'Al%')
          .order('name', ascending: true)
          .range(0, 9)
          .execute();

      expect(res.isOk, isTrue);
      expect((res.data as List).length, equals(1));
      expect(res.count, equals(1));
      expect(capturedHeaders['x-api-key'], equals('pk_live_test_key'));
      expect(capturedBody['table'], equals('users'));
      expect(capturedBody['action'], equals('select'));
      expect(capturedBody['columns'], equals(['id', 'name', 'age']));
      expect(capturedBody['limit'], equals(10));
      expect(capturedBody['offset'], equals(0));
    });

    test('returns RECORD_NOT_FOUND when single() finds 0 rows', () async {
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'data': {'records': [], 'total': 0},
            'error': null,
          }),
          200,
        );
      });

      final storx = StorXClient(
        url: 'https://storx-api.vercel.app',
        key: 'pk_live_test_key',
        httpClient: mockClient,
      );

      final res =
          await storx.from('users').select().eq('id', 'missing').single().execute();

      expect(res.hasError, isTrue);
      expect(res.error!.code, equals('RECORD_NOT_FOUND'));
      expect(res.error!.status, equals(404));
    });

    test('builds public storage URL', () {
      final storx = StorXClient(
        url: 'https://storx-api.vercel.app',
        key: 'pk_live_test_key',
        projectId: 'proj_123',
      );
      final url = storx.storage.from('avatars').getPublicUrl('file_456');
      expect(
        url,
        equals(
          'https://storx-api.vercel.app/api/v1/storage/public/proj_123/avatars/file_456',
        ),
      );
    });
  });
}
