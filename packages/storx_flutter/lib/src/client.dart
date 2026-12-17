import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;

import 'query_builder.dart';
import 'storage.dart';
import 'types.dart';

class StorXClient {
  final String baseUrl;
  final String apiKey;
  final String? projectId;
  final Map<String, String> defaultHeaders;
  final Duration timeout;
  final http.Client _httpClient;

  late final StorXStorageClient storage;

  StorXClient({
    required String url,
    required String key,
    this.projectId,
    Map<String, String>? headers,
    this.timeout = const Duration(seconds: 30),
    http.Client? httpClient,
  })  : baseUrl = url.trim().replaceAll(RegExp(r'/+$'), ''),
        apiKey = key.trim(),
        defaultHeaders = Map<String, String>.from(headers ?? const {}),
        _httpClient = httpClient ?? http.Client() {
    final parsed = Uri.tryParse(baseUrl);
    if (parsed == null ||
        !(parsed.scheme == 'http' || parsed.scheme == 'https') ||
        parsed.host.isEmpty) {
      throw ArgumentError.value(
        url,
        'url',
        'StorX url must be a valid http:// or https:// URL',
      );
    }
    if (apiKey.isEmpty) {
      throw ArgumentError.value(key, 'key', 'StorX API key is required');
    }
    storage = StorXStorageClient(this);
  }

  StorXQueryBuilder from(String table) => StorXQueryBuilder(this, table);

  Uri buildUri(String path) {
    final normalized = path.startsWith('/') ? path : '/$path';
    return Uri.parse('$baseUrl$normalized');
  }

  Map<String, String> buildHeaders([Map<String, String>? extra]) {
    return {
      ...defaultHeaders,
      if (extra != null) ...extra,
      'x-api-key': apiKey,
    };
  }

  Future<StorXResponse<T>> requestJson<T>(
    String path, {
    String method = 'GET',
    Object? body,
    Map<String, String>? headers,
    T Function(dynamic json)? decode,
  }) async {
    try {
      final uri = buildUri(path);
      final reqHeaders = buildHeaders({
        if (body != null) 'content-type': 'application/json',
        ...?headers,
      });
      final encodedBody = body != null ? jsonEncode(body) : null;

      http.Response response;
      switch (method.toUpperCase()) {
        case 'POST':
          response = await _httpClient
              .post(uri, headers: reqHeaders, body: encodedBody)
              .timeout(timeout);
          break;
        case 'DELETE':
          response = await _httpClient
              .delete(uri, headers: reqHeaders, body: encodedBody)
              .timeout(timeout);
          break;
        case 'PATCH':
          response = await _httpClient
              .patch(uri, headers: reqHeaders, body: encodedBody)
              .timeout(timeout);
          break;
        default:
          response = await _httpClient
              .get(uri, headers: reqHeaders)
              .timeout(timeout);
      }

      Map<String, dynamic>? payload;
      if (response.body.isNotEmpty) {
        final decoded = jsonDecode(response.body);
        if (decoded is Map<String, dynamic>) {
          payload = decoded;
        }
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        final apiErr = payload?['error'];
        if (apiErr is Map<String, dynamic>) {
          return StorXResponse<T>(
            error: StorXError.fromJson(apiErr, response.statusCode),
          );
        }
        return StorXResponse<T>(
          error: StorXError(
            message: 'HTTP ${response.statusCode}',
            code: _mapStatus(response.statusCode),
            status: response.statusCode,
          ),
        );
      }

      final rawData = payload != null && payload.containsKey('data')
          ? payload['data']
          : payload;
      final data = decode != null ? decode(rawData) : rawData as T;
      return StorXResponse<T>(data: data);
    } on TimeoutException {
      return StorXResponse<T>(
        error: const StorXError(
          message: 'Request timed out',
          code: 'REQUEST_TIMEOUT',
          status: 408,
        ),
      );
    } catch (err) {
      return StorXResponse<T>(
        error: StorXError(
          message: err.toString(),
          code: 'NETWORK_ERROR',
          status: 0,
        ),
      );
    }
  }

  Future<StorXResponse<List<int>>> requestBytes(String path) async {
    try {
      final response = await _httpClient
          .get(buildUri(path), headers: buildHeaders())
          .timeout(timeout);
      if (response.statusCode < 200 || response.statusCode >= 300) {
        return StorXResponse<List<int>>(
          error: StorXError(
            message: 'HTTP ${response.statusCode}',
            code: _mapStatus(response.statusCode),
            status: response.statusCode,
          ),
        );
      }
      return StorXResponse<List<int>>(data: response.bodyBytes);
    } on TimeoutException {
      return const StorXResponse<List<int>>(
        error: StorXError(
          message: 'Request timed out',
          code: 'REQUEST_TIMEOUT',
          status: 408,
        ),
      );
    } catch (err) {
      return StorXResponse<List<int>>(
        error: StorXError(
          message: err.toString(),
          code: 'NETWORK_ERROR',
          status: 0,
        ),
      );
    }
  }

  Future<http.StreamedResponse> sendMultipart(
      http.MultipartRequest request) async {
    request.headers.addAll(buildHeaders());
    return _httpClient.send(request).timeout(timeout);
  }

  void close() => _httpClient.close();

  String _mapStatus(int status) {
    if (status == 401) return 'UNAUTHORIZED';
    if (status == 403) return 'FORBIDDEN';
    if (status == 404) return 'NOT_FOUND';
    if (status == 409) return 'CONFLICT';
    if (status == 422 || status == 400) return 'VALIDATION_ERROR';
    if (status == 429) return 'RATE_LIMITED';
    if (status >= 500) return 'INTERNAL_ERROR';
    return 'REQUEST_FAILED';
  }
}
